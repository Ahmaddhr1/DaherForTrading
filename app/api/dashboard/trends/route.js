import { NET_TOTAL } from "@/core/suppliers/purchaseBalance";
import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import Order from "@/core/orders/models/Orders";
import Purchase from "@/core/suppliers/models/Purchase";
import { returnsForReports } from "@/core/reports/returnProfit";
import { timeZoneFrom, periodKey } from "@/core/shared/timezone";

const DATE_FORMATS = {
  day: "%Y-%m-%d",
  month: "%Y-%m",
  year: "%Y",
};

export async function GET(req) {
  try {
    await connectToDB();

    const { searchParams } = new URL(req.url);
    const granularity = ["day", "month", "year"].includes(searchParams.get("granularity"))
      ? searchParams.get("granularity")
      : "month";
    const limit = Math.min(parseInt(searchParams.get("limit")) || 12, 60);

    const dateFormat = DATE_FORMATS[granularity];
    const timezone = timeZoneFrom(searchParams);

    // Optional custom range (ISO instants resolved in the browser). When
    // present it replaces the "last N periods" window.
    const dateMatch = {};
    if (searchParams.get("startDate")) dateMatch.$gte = new Date(searchParams.get("startDate"));
    if (searchParams.get("endDate")) dateMatch.$lte = new Date(searchParams.get("endDate"));
    const hasDateFilter = Object.keys(dateMatch).length > 0;
    const dateClause = hasDateFilter ? { createdAt: dateMatch } : {};

    const [salesAgg, purchasesAgg, returns] = await Promise.all([
      Order.aggregate([
        { $match: { status: { $ne: "draft" }, ...dateClause } },
        {
          $group: {
            _id: { $dateToString: { format: dateFormat, date: "$createdAt", timezone } },
            salesTotal: { $sum: "$total" },
            realProfit: { $sum: { $ifNull: ["$profit", 0] } },
            ordersCount: { $sum: 1 },
          },
        },
      ]),
      Purchase.aggregate([
        { $match: dateClause },
        {
          $group: {
            _id: { $dateToString: { format: dateFormat, date: "$createdAt", timezone } },
            purchasesTotal: { $sum: NET_TOTAL },
          },
        },
      ]),
      // Refunds lower sales in the period they were given.
      returnsForReports(dateClause),
    ]);

    const map = new Map();
    salesAgg.forEach((s) => {
      map.set(s._id, {
        period: s._id,
        salesTotal: s.salesTotal,
        ordersCount: s.ordersCount,
        realProfit: s.realProfit,
        purchasesTotal: 0,
      });
    });
    purchasesAgg.forEach((p) => {
      const existing = map.get(p._id) || {
        period: p._id,
        salesTotal: 0,
        ordersCount: 0,
        realProfit: 0,
        purchasesTotal: 0,
      };
      existing.purchasesTotal = p.purchasesTotal;
      map.set(p._id, existing);
    });

    returns.forEach((r) => {
      const period = periodKey(r.createdAt, granularity, timezone);
      const existing = map.get(period) || { period, salesTotal: 0, ordersCount: 0, realProfit: 0, purchasesTotal: 0 };
      existing.refundsTotal = (existing.refundsTotal || 0) + r.refund;
      existing.realProfit -= r.profitLost;
      map.set(period, existing);
    });

    const merged = Array.from(map.values())
      .sort((a, b) => (a.period > b.period ? 1 : -1))
      .map((item) => ({
        ...item,
        // Sales are net of refunds, same as the Total Sales card.
        salesTotal: item.salesTotal - (item.refundsTotal || 0),
        profit: item.salesTotal - (item.refundsTotal || 0) - item.purchasesTotal,
      }));

    const trends = hasDateFilter ? merged : merged.slice(-limit);

    return NextResponse.json({ success: true, granularity, trends });
  } catch (error) {
    console.error("Error fetching dashboard trends:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch trends" },
      { status: 500 }
    );
  }
}
