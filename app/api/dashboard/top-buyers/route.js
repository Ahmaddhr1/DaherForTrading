import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { returnsForReports } from "@/core/reports/returnProfit";
import Order from "@/core/orders/models/Orders";

// Top customers by what they bought in a date range: total ordered (sum of
// order totals) and the real profit those orders made (sum of Order.profit,
// captured at sale time - same figure as the Real Profit chart). Drafts
// never count; they aren't sales yet.
//
// Query: startDate/endDate (ISO instants, optional), limit (default 10),
// sortBy "purchased" (default) | "profit".
export async function GET(req) {
  try {
    await connectToDB();

    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get("limit")) || 10, 50);
    const sortBy = searchParams.get("sortBy") === "profit" ? "profit" : "purchased";
    const startDateParam = searchParams.get("startDate");
    const endDateParam = searchParams.get("endDate");

    const match = { status: { $ne: "draft" }, customer: { $ne: null } };
    if (startDateParam || endDateParam) {
      match.createdAt = {};
      if (startDateParam) match.createdAt.$gte = new Date(startDateParam);
      if (endDateParam) match.createdAt.$lte = new Date(endDateParam);
    }

    const rows = await Order.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$customer",
          purchased: { $sum: { $ifNull: ["$total", 0] } },
          profit: { $sum: { $ifNull: ["$profit", 0] } },
          ordersCount: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: "customers",
          localField: "_id",
          foreignField: "_id",
          as: "customer",
        },
      },
      { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },
    ]);

    // Less what each of them returned in the same period.
    const back = new Map();
    for (const r of await returnsForReports(match.createdAt ? { createdAt: match.createdAt, customer: { $ne: null } } : { customer: { $ne: null } })) {
      const c = r.customer;
      const b = back.get(c) || { refund: 0, profitLost: 0 };
      back.set(c, { refund: b.refund + r.refund, profitLost: b.profitLost + r.profitLost });
    }
    for (const row of rows) {
      const b = back.get(String(row._id));
      if (b) {
        row.purchased -= b.refund;
        row.profit -= b.profitLost;
      }
    }
    rows.sort((a, b) => b[sortBy] - a[sortBy]);

    const topBuyers = rows.slice(0, limit).map((row) => ({
      customerId: row._id,
      name: row.customer?.fullName || "(deleted customer)",
      phoneNumber: row.customer?.phoneNumber ?? null,
      purchased: Math.round(row.purchased * 100) / 100,
      profit: Math.round(row.profit * 100) / 100,
      ordersCount: row.ordersCount,
    }));

    return NextResponse.json({ success: true, sortBy, topBuyers });
  } catch (error) {
    console.error("Error fetching top buyers:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch top customers" }, { status: 500 });
  }
}
