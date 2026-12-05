import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { resolveDateRange } from "@/core/shared/dashboardRange";
import Order from "@/core/orders/models/Orders";
import Product from "@/core/products/models/Products";

export async function GET(req) {
  try {
    await connectToDB();

    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get("limit")) || 10, 50);
    const sort = searchParams.get("sort") || "orders"; // "orders" or "profit"
    const category = searchParams.get("category");

    const query = category ? { category } : {};

    // With a date range, rank from the orders placed in that range instead
    // of the product's lifetime counters.
    const rangeParam = searchParams.get("range") || "all";
    if (rangeParam !== "all") {
      const { start, end } = resolveDateRange(rangeParam, searchParams.get("startDate"), searchParams.get("endDate"));
      const createdAt = { $gte: start, $lte: end };
      const rows = await Order.aggregate([
        { $match: { status: { $ne: "draft" }, createdAt } },
        { $unwind: "$products" },
        { $match: { "products.productId": { $ne: null } } },
        {
          $group: {
            _id: "$products.productId",
            name: { $first: "$products.name" },
            nbOfOrders: { $sum: 1 },
            units: { $sum: "$products.quantity" },
            revenue: {
              $sum: {
                $subtract: [
                  { $multiply: ["$products.price", "$products.quantity"] },
                  { $ifNull: ["$products.discount", 0] },
                ],
              },
            },
            cost: {
              $sum: { $multiply: [{ $ifNull: ["$products.costAtSale", 0] }, "$products.quantity"] },
            },
          },
        },
        { $addFields: { totalProfit: { $subtract: ["$revenue", "$cost"] } } },
        { $sort: sort === "profit" ? { totalProfit: -1 } : { nbOfOrders: -1 } },
        { $limit: limit },
      ]);
      const prods = await Product.find({ _id: { $in: rows.map((r) => r._id) } }).select("img price category");
      const byId = new Map(prods.map((x) => [String(x._id), x]));
      const filtered = rows
        .map((r) => ({ ...r, prod: byId.get(String(r._id)) }))
        .filter((r) => !category || String(r.prod?.category) === String(category))
        .map((r) => ({
          _id: r._id,
          name: r.name,
          nbOfOrders: r.nbOfOrders,
          price: r.prod?.price ?? 0,
          img: r.prod?.img || [],
          totalProfit: r.totalProfit,
        }));
      return NextResponse.json({ success: true, topProducts: filtered });
    }

    let topProducts;
    if (sort === "profit") {
      topProducts = await Product.aggregate([
        { $match: query },
        {
          $addFields: {
            totalProfit: {
              $multiply: [
                { $subtract: ["$price", "$initialPrice"] },
                "$nbOfOrders",
              ],
            },
          },
        },
        { $sort: { totalProfit: -1 } },
        { $limit: limit },
        {
          $project: {
            name: 1,
            nbOfOrders: 1,
            price: 1,
            initialPrice: 1,
            img: 1,
            quantity: 1,
            totalProfit: 1,
          },
        },
      ]);
    } else {
      topProducts = await Product.find(query)
        .sort({ nbOfOrders: -1 })
        .limit(limit)
        .select("name nbOfOrders price initialPrice img quantity");
    }

    return NextResponse.json(
      {
        success: true,
        topProducts,
      },
      {
        status: 200,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching top products:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch top products" },
      {
        status: 500,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET",
        },
      }
    );
  }
}
