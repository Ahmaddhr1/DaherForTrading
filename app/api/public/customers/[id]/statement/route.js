import { creditOn, withCredit } from "@/core/orders/orderBalance";
import { connectToDB } from "@/core/platform/connectDb";
import Customer from "@/core/customers/models/Customers";
import Order from "@/core/orders/models/Orders";
import { NextResponse } from "next/server";

// Public, unauthenticated, read-only statement for sharing (e.g. via a
// WhatsApp link). Exposes only what's needed to read the statement - no
// phone number, no way to list or enumerate anything beyond this customer's
// own orders.
export async function GET(req, { params }) {
  await connectToDB();
  try {
    const { id } = await params;

    const customer = await Customer.findById(id).select("fullName");
    if (!customer) {
      return NextResponse.json({ message: "Customer not found" }, { status: 404 });
    }

    const found = await Order.find({ customer: customer._id, status: { $ne: "draft" } })
      .select("total amountpaid remainingBalance status createdAt")
      .sort({ createdAt: -1 })
      .lean();
    // A credit they have counts as paid on the order it will be used for.
    const credits = await creditOn(customer._id);
    const orders = found.map((o) => {
      const { creditUsed, remainingBalance } = withCredit(o, credits);
      return { ...o, amountpaid: (o.amountpaid || 0) + creditUsed, remainingBalance };
    });

    const totals = orders.reduce(
      (acc, order) => ({
        totalAmount: acc.totalAmount + order.total,
        totalPaid: acc.totalPaid + (order.amountpaid || 0),
        totalRemaining: acc.totalRemaining + (order.remainingBalance ?? order.total),
      }),
      { totalAmount: 0, totalPaid: 0, totalRemaining: 0 }
    );

    return NextResponse.json(
      {
        fullName: customer.fullName,
        orders: orders.map((o) => ({
          _id: o._id,
          total: o.total,
          amountpaid: o.amountpaid || 0,
          remainingBalance: o.remainingBalance ?? o.total,
          status: o.status,
          createdAt: o.createdAt,
        })),
        totals,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json({ message: "Statement not found" }, { status: 404 });
  }
}
