import { connectToDB } from "@/core/platform/connectDb";
import Customer from "@/core/customers/models/Customers";
import Order from "@/core/orders/models/Orders";
import { NextResponse } from "next/server";
import { orderNumberSearchTerm } from "@/core/orders/orderNumber";

const SORT_MAP = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  totalDesc: { total: -1 },
  totalAsc: { total: 1 },
};

// List all orders across all customers, paginated & filterable.
export async function GET(req) {
  await connectToDB();
  try {
    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page")) || 1;
    const limit = parseInt(searchParams.get("limit")) || 10;
    const status = searchParams.get("status"); // pending | partiallyPaid | paid
    const search = searchParams.get("search")?.trim() || "";
    const startDateParam = searchParams.get("startDate");
    const endDateParam = searchParams.get("endDate");
    const sort = searchParams.get("sort") || "newest";
    // Optional delivery filter: any | none | preparing | out_for_delivery | delivered | failed
    const delivery = searchParams.get("delivery");
    const skip = (page - 1) * limit;

    const query = {};

    if (status && ["draft", "pending", "partiallyPaid", "paid"].includes(status)) {
      query.status = status;
    } else {
      // No explicit status requested (the "All Orders" view) - a draft
      // isn't a real order yet (no stock/debt impact, no customer
      // required), so it's excluded here same as from the totals below.
      // Drafts have their own dedicated page/view
      // (app/dashboard/drafts) that explicitly requests status=draft.
      query.status = { $ne: "draft" };
    }
    if (delivery === "none") query.deliveryStatus = null;
    else if (delivery === "any") query.deliveryStatus = { $ne: null };
    else if (["preparing", "out_for_delivery", "delivered", "failed"].includes(delivery)) query.deliveryStatus = delivery;

    if (search) {
      const searchPattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const matchingCustomers = await Customer.find({
        fullName: { $regex: searchPattern },
      }).select("_id");
      // Also match a draft's hand-typed name (customerNameText) - it has no
      // linked customer yet, so the customer-id match above alone would
      // never find it.
      query.$or = [
        { customer: { $in: matchingCustomers.map((c) => c._id) } },
        { customerNameText: { $regex: searchPattern } },
      ];
      // Order number search: the number shown everywhere is the last 6
      // characters of the order id, so a hex term (with or without "#")
      // also matches orders whose id contains it.
      const numberTerm = orderNumberSearchTerm(search);
      if (numberTerm) {
        query.$or.push({
          $expr: { $regexMatch: { input: { $toString: "$_id" }, regex: numberTerm, options: "i" } },
        });
      }
    }

    if (startDateParam || endDateParam) {
      // The client resolves these to precise instants (see
      // core/shared/dateUtils.js localDayStartISO/localDayEndISO) before sending
      // them, so they're parsed directly here rather than re-derived
      // from a bare calendar date.
      query.createdAt = {};
      if (startDateParam) {
        query.createdAt.$gte = new Date(startDateParam);
      }
      if (endDateParam) {
        query.createdAt.$lte = new Date(endDateParam);
      }
    }

    const total = await Order.countDocuments(query);
    const orders = await Order.find(query)
      .populate({ path: "customer", select: "fullName" })
      .sort(SORT_MAP[sort] || SORT_MAP.newest)
      .skip(skip)
      .limit(limit);

    const statusCounts = await Order.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);
    const counts = { draft: 0, pending: 0, partiallyPaid: 0, paid: 0 };
    statusCounts.forEach((s) => {
      if (counts[s._id] !== undefined) counts[s._id] = s.count;
    });

    // Sum of order value and real profit across every order matching the
    // current filters (not just the current page). query.status already
    // excludes drafts unless the status filter is explicitly "draft", in
    // which case that's exactly what's being viewed.
    const [totalsResult] = await Order.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalAmount: { $sum: "$total" },
          totalProfit: { $sum: { $ifNull: ["$profit", 0] } },
          // Actual cash collected within the current filters: the full
          // total for fully paid orders, plus just the amount paid so far
          // for partially paid ones (not their full total, since the rest
          // is still owed).
          collectedAmount: {
            $sum: {
              $cond: [
                { $eq: ["$status", "paid"] },
                { $ifNull: ["$amountpaid", "$total"] },
                {
                  $cond: [
                    { $eq: ["$status", "partiallyPaid"] },
                    { $ifNull: ["$amountpaid", 0] },
                    0,
                  ],
                },
              ],
            },
          },
        },
      },
    ]);
    const totals = {
      totalAmount: totalsResult?.totalAmount || 0,
      totalProfit: totalsResult?.totalProfit || 0,
      collectedAmount: totalsResult?.collectedAmount || 0,
    };

    return NextResponse.json(
      {
        orders,
        total,
        page,
        totalPages: Math.ceil(total / limit),
        counts,
        totals,
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching orders", error: error.message },
      { status: 500 }
    );
  }
}
