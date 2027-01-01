import { NET_TOTAL, NET_QUANTITY } from "@/core/suppliers/purchaseBalance";
import { connectToDB } from "@/core/platform/connectDb";
import Company from "@/core/suppliers/models/Company";
import Purchase from "@/core/suppliers/models/Purchase";
import { NextResponse } from "next/server";
import { getUserFromCookie } from "@/core/platform/auth";
import { logActivity } from "@/core/audit/activityLog";
import { auditView, diffViews, snapshotChanges, extraChange, describeChanges } from "@/core/audit/audit";
import { requirePermission } from "@/core/platform/permissions";

export async function POST(req) {
  await connectToDB();
  const forbidden = await requirePermission(await getUserFromCookie(), "canCreateCompanies");
  if (forbidden) return forbidden;

  try {
    const { name, phoneNumber, address } = await req.json();

    if (!name) {
      return NextResponse.json({ error: "Company name is required" }, { status: 400 });
    }

    const existing = await Company.findOne({ name });
    if (existing) {
      return NextResponse.json({ error: "Company already exists" }, { status: 400 });
    }

    const company = await new Company({ name, phoneNumber, address });
    await company.save();

    await logActivity({
      admin: await getUserFromCookie(),
      action: "company.create",
      entityType: "Company",
      entityId: company._id,
      entityLabel: company.name,
      summary: `Created supplier "${company.name}"`,
      changes: snapshotChanges("Company", company.toObject(), "create"),
    });

    return NextResponse.json(
      { message: "Company created successfully", company },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Error creating company", error: error.message },
      { status: 500 }
    );
  }
}

export async function GET(req) {
  await connectToDB();

  const { searchParams } = new URL(req.url);
  const page = parseInt(searchParams.get("page")) || 1;
  const limit = parseInt(searchParams.get("limit")) || 20;
  const search = searchParams.get("search")?.toLowerCase() || "";
  const debtFilter = searchParams.get("debtFilter"); // "hasDebt" or "noDebt"
  const sort = searchParams.get("sort") || "newest";
  const startDateParam = searchParams.get("startDate");
  const endDateParam = searchParams.get("endDate");

  const all = searchParams.get("all") === "true";
  const skip = (page - 1) * limit;

  const SORT_MAP = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    debtDesc: { debt: -1 },
    debtAsc: { debt: 1 },
    nameAsc: { name: 1 },
    nameDesc: { name: -1 },
  };

  try {
    let query = {};

    if (search) {
      query.name = { $regex: new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") };
    }

    if (debtFilter === "hasDebt") {
      query.debt = { $gt: 0 };
    } else if (debtFilter === "noDebt") {
      query.debt = { $lte: 0 };
    }

    // Some callers (e.g. the default-supplier dropdown) need the full
    // unpaginated list rather than a page of results.
    if (all) {
      const companies = await Company.find(query).sort({ name: 1 });
      return NextResponse.json(companies, { status: 200 });
    }

    const total = await Company.countDocuments(query);
    const companies = await Company.find(query)
      .sort(SORT_MAP[sort] || SORT_MAP.newest)
      .skip(skip)
      .limit(limit);

    // Debt is a live running balance, so it's summed across every company
    // matching the current search/debt filter regardless of date. Spending
    // and expected profit are purchase-based, so they're scoped to the date
    // range instead (and to every company, independent of the search box).
    const dateMatch = {};
    if (startDateParam) dateMatch.$gte = new Date(startDateParam);
    if (endDateParam) dateMatch.$lte = new Date(endDateParam);
    const hasDateFilter = Object.keys(dateMatch).length > 0;

    const [debtAgg, purchaseAgg] = await Promise.all([
      Company.aggregate([
        { $match: query },
        { $group: { _id: null, totalDebt: { $sum: { $max: [0, "$debt"] } } } },
      ]),
      Purchase.aggregate([
        ...(hasDateFilter ? [{ $match: { createdAt: dateMatch } }] : []),
        {
          $lookup: {
            from: "products",
            localField: "product",
            foreignField: "_id",
            as: "productInfo",
          },
        },
        { $unwind: { path: "$productInfo", preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: null,
            totalSpent: { $sum: NET_TOTAL },
            // Expected revenue if the purchased stock sells at each
            // product's CURRENT price - an approximation, since prices can
            // change between purchase and sale.
            expectedRevenue: {
              $sum: { $multiply: [NET_QUANTITY, { $ifNull: ["$productInfo.price", 0] }] },
            },
          },
        },
      ]),
    ]);

    const totalDebt = debtAgg[0]?.totalDebt || 0;
    const totalSpent = purchaseAgg[0]?.totalSpent || 0;
    const expectedRevenue = purchaseAgg[0]?.expectedRevenue || 0;

    return NextResponse.json(
      {
        companies,
        total,
        page,
        totalPages: Math.ceil(total / limit),
        summary: {
          totalDebt,
          totalSpent,
          expectedProfit: expectedRevenue - totalSpent,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Failed to fetch companies", error: error.message },
      { status: 500 }
    );
  }
}
