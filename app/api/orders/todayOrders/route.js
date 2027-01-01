import { connectToDB } from "@/core/platform/connectDb";
import Order from "@/core/orders/models/Orders";
import { NextResponse } from "next/server";

export async function GET(req) {
  try {
    await connectToDB();

    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page")) || 1;
    const limit = parseInt(searchParams.get("limit")) || 10;
    const skip = (page - 1) * limit;

    const now = new Date();
    const startParam = searchParams.get("startDate");
    const startOfToday = startParam ? new Date(startParam) : new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfTomorrow = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);

    const query = {
      status: { $ne: "draft" },
      createdAt: {
        $gte: startOfToday,
        $lt: startOfTomorrow,
      },
    };

    const total = await Order.countDocuments(query);
    const todayOrders = await Order.find(query)
      .populate({
        path: "customer",
        select: "fullName",
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const [totalsResult] = await Order.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalAmount: { $sum: "$total" },
          totalProfit: { $sum: { $ifNull: ["$profit", 0] } },
        },
      },
    ]);
    const totals = {
      totalAmount: totalsResult?.totalAmount || 0,
      totalProfit: totalsResult?.totalProfit || 0,
    };

    return NextResponse.json(
      {
        todayOrders,
        total,
        page,
        totalPages: Math.ceil(total / limit),
        totals,
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json({ error: error.message || "Something went wrong." }, { status: 500 });
  }
}
