import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { resolveDateRange } from "@/core/shared/dashboardRange";
import { returnsForReports } from "@/core/reports/returnProfit";
import Order from "@/core/orders/models/Orders";
import Product from "@/core/products/models/Products";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET",
};

// Top products ranked from the real order lines (units sold, price charged,
// discount, cost at the time of sale), so the profit shown here matches every
// other profit figure in the app. Query: limit, sort ("orders" | "profit"),
// category, and range (today|week|month|year|all|custom) + startDate/endDate.
export async function GET(req) {
  try {
    await connectToDB();

    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get("limit")) || 10, 50);
    const sort = searchParams.get("sort") === "profit" ? "profit" : "orders";
    const category = searchParams.get("category");
    const range = searchParams.get("range") || "all";

    const orderMatch = { status: { $ne: "draft" } };
    if (range !== "all") {
      const { start, end } = resolveDateRange(range, searchParams.get("startDate"), searchParams.get("endDate"));
      orderMatch.createdAt = { $gte: start, $lte: end };
    }

    const lineMatch = { "products.productId": { $ne: null } };
    if (category) {
      const ids = await Product.find({ category }).distinct("_id");
      lineMatch["products.productId"] = { $in: ids };
    }

    const rows = await Order.aggregate([
      { $match: orderMatch },
      { $unwind: "$products" },
      { $match: lineMatch },
      {
        $group: {
          _id: "$products.productId",
          name: { $first: "$products.name" },
          nbOfOrders: { $sum: 1 },
          revenue: {
            $sum: {
              $subtract: [
                { $multiply: ["$products.price", "$products.quantity"] },
                { $ifNull: ["$products.discount", 0] },
              ],
            },
          },
          knownCost: {
            $sum: {
              $cond: [
                { $ne: [{ $ifNull: ["$products.costAtSale", null] }, null] },
                { $multiply: ["$products.costAtSale", "$products.quantity"] },
                0,
              ],
            },
          },
          // Lines from before cost snapshots existed: priced at today's cost below.
          unitsWithoutCost: {
            $sum: { $cond: [{ $ne: [{ $ifNull: ["$products.costAtSale", null] }, null] }, 0, "$products.quantity"] },
          },
        },
      },
    ]);

    const prods = await Product.find({ _id: { $in: rows.map((r) => r._id) } }).select("name img price initialPrice quantity");
    const byId = new Map(prods.map((p) => [String(p._id), p]));

    // Take off what came back (counted on the day of the return).
    const lost = new Map();
    for (const r of await returnsForReports(orderMatch.createdAt ? { createdAt: orderMatch.createdAt } : {}))
      for (const i of r.items) if (i.productId) lost.set(i.key, (lost.get(i.key) || 0) + i.net - i.cost);

    const topProducts = rows
      .map((r) => {
        const p = byId.get(String(r._id));
        const cost = r.knownCost + r.unitsWithoutCost * (p?.initialPrice || 0);
        return {
          _id: r._id,
          name: p?.name || r.name,
          nbOfOrders: r.nbOfOrders,
          price: p?.price ?? 0,
          initialPrice: p?.initialPrice ?? 0,
          img: p?.img || [],
          quantity: p?.quantity ?? 0,
          totalProfit: Math.round((r.revenue - cost - (lost.get(String(r._id)) || 0)) * 100) / 100,
        };
      })
      .sort((a, b) => (sort === "profit" ? b.totalProfit - a.totalProfit : b.nbOfOrders - a.nbOfOrders))
      .slice(0, limit);

    return NextResponse.json({ success: true, topProducts }, { status: 200, headers: CORS });
  } catch (error) {
    console.error("Error fetching top products:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch top products" }, { status: 500, headers: CORS });
  }
}
