import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import Customer from "@/core/customers/models/Customers";

export async function GET() {
  try {
    await connectToDB();

    // Aggregate total debt from all customers
    const totalDebtResult = await Customer.aggregate([
      {
        $group: {
          _id: null,
          totalDebt: { $sum: { $max: [0, "$debt"] } },
        },
      },
    ]);

    const totalDebt = totalDebtResult[0]?.totalDebt || 0;

    return NextResponse.json({
      success: true,
      totalDebt,
    });
  } catch (error) {
    console.error("Error fetching total debts:", error);
    return NextResponse.json(
      { success: false, message: "Failed to calculate debts" },
      { status: 500 }
    );
  }
}
