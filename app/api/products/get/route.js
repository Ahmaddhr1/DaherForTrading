import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDB } from "@/core/platform/connectDb";
import Product from "@/core/products/models/Products";
import { withHeld } from "@/core/orders/heldStock";


export async function GET(req) {
  await connectToDB();

  const { searchParams } = new URL(req.url);
  const page = parseInt(searchParams.get("page")) || 1;
  const limit = parseInt(searchParams.get("limit")) || 20;
  const search = searchParams.get("search")?.toLowerCase() || "";
  // Comma-separated category ids - the Products page lets several
  // categories be checked at once, so this matches ANY of them.
  const category = searchParams.get("category") || "";
  // Clothing department (Women, Men...) and brand - add-on fields kept in
  // Product.extra (see modules/apparel, modules/catalog).
  const department = searchParams.get("department") || "";
  const brand = searchParams.get("brand") || "";

  const skip = (page - 1) * limit;

  try {
    const query = {};
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      query.$or = [{ name: { $regex: rx } }, { barcode: search.trim() }];
    }
    if (department) query["extra.apparel.department"] = department;
    if (brand) query["extra.catalog.brand"] = brand;
    if (category) {
      const categoryIds = category.split(",").filter(Boolean);
      if (categoryIds.length > 0) query.category = { $in: categoryIds };
    }

    const matchForAggregate = query.category
      ? { ...query, category: { $in: query.category.$in.filter((id) => mongoose.isValidObjectId(id)).map((id) => new mongoose.Types.ObjectId(id)) } }
      : query;

    // The count, the page and the stock totals are independent - run them
    // together instead of one after another (3 round trips -> 1).
    const [total, products, summaryAgg] = await Promise.all([
      Product.countDocuments(query),
      Product.find(query)
        .populate({ path: "category", select: "name" })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      // Stock value across ALL products matching the search (not just the
      // current page), so the summary cards reflect the whole inventory.
      Product.aggregate([
        // aggregate() does not cast ids the way find() does
        { $match: matchForAggregate },
        {
          $group: {
            _id: null,
            stockValueCost: { $sum: { $multiply: ["$quantity", "$initialPrice"] } },
            stockValueSelling: { $sum: { $multiply: ["$quantity", "$price"] } },
            totalUnits: { $sum: "$quantity" },
            // $ifNull covers products saved before the lowStockThreshold field
            // existed (or created via a raw insert), which is why we don't
            // rely on the schema default here - Mongoose defaults only apply
            // on hydration, not inside an aggregation pipeline.
            lowStockCount: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gt: ["$quantity", 0] },
                      { $lte: ["$quantity", { $ifNull: ["$lowStockThreshold", 5] }] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            outOfStockCount: {
              $sum: { $cond: [{ $eq: ["$quantity", 0] }, 1, 0] },
            },
          },
        },

      ]),
    ]);
    const summaryRow = summaryAgg[0] || {
      stockValueCost: 0,
      stockValueSelling: 0,
      totalUnits: 0,
      lowStockCount: 0,
      outOfStockCount: 0,
    };
    const summary = {
      stockValueCost: summaryRow.stockValueCost,
      stockValueSelling: summaryRow.stockValueSelling,
      potentialProfit: summaryRow.stockValueSelling - summaryRow.stockValueCost,
      totalUnits: summaryRow.totalUnits,
      lowStockCount: summaryRow.lowStockCount,
      outOfStockCount: summaryRow.outOfStockCount,
    };

    return NextResponse.json(
      {
        products: await withHeld(products),
        total,
        page,
        totalPages: Math.ceil(total / limit),
        summary,
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching products", error: error.message },
      { status: 500 }
    );
  }
}