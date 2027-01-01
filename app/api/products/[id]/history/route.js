import { NET_TOTAL, NET_QUANTITY } from "@/core/suppliers/purchaseBalance";
import { connectToDB } from "@/core/platform/connectDb";
import { returnsForReports } from "@/core/reports/returnProfit";
import Order from "@/core/orders/models/Orders";
import Purchase from "@/core/suppliers/models/Purchase";
import Product from "@/core/products/models/Products";
import { NextResponse } from "next/server";

// Sales vs purchases history for one product, optionally filtered by date.
// Sales profit uses the product's CURRENT initialPrice as the cost basis -
// orders only snapshot the selling price at sale time, not the cost, so
// this is an approximation whenever the cost has changed since a given sale.
export async function GET(req, { params }) {
  await connectToDB();
  try {
    const { id } = params;
    const { searchParams } = new URL(req.url);
    const startDateParam = searchParams.get("startDate");
    const endDateParam = searchParams.get("endDate");
    const limit = Math.min(parseInt(searchParams.get("limit")) || 20, 100);

    const product = await Product.findById(id).select("name price initialPrice");
    if (!product) {
      return NextResponse.json({ message: "Product not found" }, { status: 404 });
    }

    const dateMatch = {};
    if (startDateParam) dateMatch.$gte = new Date(startDateParam);
    if (endDateParam) dateMatch.$lte = new Date(endDateParam);
    const hasDateFilter = Object.keys(dateMatch).length > 0;

    const [salesResult] = await Order.aggregate([
      { $unwind: "$products" },
      {
        $match: {
          "products.productId": product._id,
          status: { $ne: "draft" },
          ...(hasDateFilter ? { createdAt: dateMatch } : {}),
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          entries: [
            { $limit: limit },
            {
              $project: {
                _id: 0,
                orderId: "$_id",
                quantity: "$products.quantity",
                price: "$products.price",
                createdAt: 1,
              },
            },
          ],
          totals: [
            {
              $group: {
                _id: null,
                totalQuantity: { $sum: "$products.quantity" },
                totalRevenue: { $sum: { $subtract: [{ $multiply: ["$products.quantity", "$products.price"] }, { $ifNull: ["$products.discount", 0] }] } },
                totalCost: { $sum: { $multiply: ["$products.quantity", { $ifNull: ["$products.costAtSale", product.initialPrice || 0] }] } },
              },
            },
          ],
        },
      },
    ]);

    const [purchasesResult] = await Purchase.aggregate([
      {
        $match: {
          product: product._id,
          cancelled: { $ne: true },
          ...(hasDateFilter ? { createdAt: dateMatch } : {}),
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          entries: [
            { $limit: limit },
            {
              $project: {
                _id: 1,
                quantity: NET_QUANTITY,
                unitPrice: 1,
                total: NET_TOTAL,
                createdAt: 1,
              },
            },
          ],
          totals: [
            {
              $group: {
                _id: null,
                totalQuantity: { $sum: NET_QUANTITY },
                totalCost: { $sum: NET_TOTAL },
              },
            },
          ],
        },
      },
    ]);

    const salesTotals = salesResult?.totals?.[0] || { totalQuantity: 0, totalRevenue: 0, totalCost: 0 };
    // Less what customers returned in the same period.
    for (const r of await returnsForReports({ "items.productId": product._id, ...(hasDateFilter ? { createdAt: dateMatch } : {}) }))
      for (const i of r.items) {
        if (String(i.productId) !== String(product._id)) continue;
        salesTotals.totalQuantity -= i.quantity;
        salesTotals.totalRevenue -= i.net;
        salesTotals.totalCost -= i.cost;
      }
    const purchaseTotals = purchasesResult?.totals?.[0] || { totalQuantity: 0, totalCost: 0 };

    return NextResponse.json({
      product: {
        _id: product._id,
        name: product.name,
        price: product.price,
        initialPrice: product.initialPrice,
      },
      sales: {
        entries: salesResult?.entries || [],
        totalQuantity: salesTotals.totalQuantity,
        totalRevenue: salesTotals.totalRevenue,
        totalProfit: salesTotals.totalRevenue - salesTotals.totalCost,
      },
      purchases: {
        entries: purchasesResult?.entries || [],
        totalQuantity: purchaseTotals.totalQuantity,
        totalCost: purchaseTotals.totalCost,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching product history", error: error.message },
      { status: 500 }
    );
  }
}
