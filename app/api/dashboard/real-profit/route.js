import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { returnsForReports } from "@/core/reports/returnProfit";
import { timeZoneFrom, periodKey } from "@/core/shared/timezone";
import Order from "@/core/orders/models/Orders";

const DATE_FORMATS = {
  day: "%Y-%m-%d",
  month: "%Y-%m",
  year: "%Y",
};

// Real profit = sum of Order.profit, which is qty*(sellingPrice-initialCost)
// captured at sale time for every product in the order - the actual margin
// made, as opposed to the dashboard's cash-flow "profit" (sales minus
// restocking spend) shown elsewhere.
export async function GET(req) {
  try {
    await connectToDB();

    const { searchParams } = new URL(req.url);
    const granularity = ["day", "month", "year"].includes(searchParams.get("granularity"))
      ? searchParams.get("granularity")
      : "month";
    const startDateParam = searchParams.get("startDate");
    const endDateParam = searchParams.get("endDate");
    const dateFormat = DATE_FORMATS[granularity];
    const timezone = timeZoneFrom(searchParams);

    const dateMatch = {};
    if (startDateParam) dateMatch.$gte = new Date(startDateParam);
    if (endDateParam) dateMatch.$lte = new Date(endDateParam);
    const hasDateFilter = Object.keys(dateMatch).length > 0;

    const agg = await Order.aggregate([
      { $match: { status: { $ne: "draft" }, ...(hasDateFilter ? { createdAt: dateMatch } : {}) } },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: "$createdAt", timezone } },
          realProfit: { $sum: { $ifNull: ["$profit", 0] } },
          ordersCount: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    // Less the profit on items that came back, on the day they did.
    const byPeriod = new Map(agg.map((row) => [row._id, { period: row._id, realProfit: row.realProfit, ordersCount: row.ordersCount }]));
    for (const r of await returnsForReports(hasDateFilter ? { createdAt: dateMatch } : {})) {
      const period = periodKey(r.createdAt, granularity, timezone);
      if (!byPeriod.has(period)) byPeriod.set(period, { period, realProfit: 0, ordersCount: 0 });
      byPeriod.get(period).realProfit -= r.profitLost;
    }
    let trends = [...byPeriod.values()].sort((a, b) => (a.period > b.period ? 1 : -1));

    if (!hasDateFilter) {
      const limit = Math.min(parseInt(searchParams.get("limit")) || 12, 60);
      trends = trends.slice(-limit);
    }

    return NextResponse.json({ success: true, granularity, trends });
  } catch (error) {
    console.error("Error fetching real profit trends:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch real profit trends" },
      { status: 500 }
    );
  }
}
