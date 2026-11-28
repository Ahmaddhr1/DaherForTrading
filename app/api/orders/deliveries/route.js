import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import Order from "@/core/orders/models/Orders";
import "@/core/customers/models/Customers";

// GET ?from=yyyy-mm-dd&to=yyyy-mm-dd: scheduled deliveries in that range
// (plus any overdue ones not delivered yet), soonest first.
export async function GET(req) {
  await connectToDB();
  try {
    const sp = req.nextUrl?.searchParams;
    const from = sp?.get("from") ? new Date(sp.get("from")) : new Date(new Date().toDateString());
    const to = sp?.get("to") ? new Date(sp.get("to")) : new Date(from.getTime() + 14 * 864e5);
    to.setHours(23, 59, 59, 999);
    const open = { deliveryStatus: { $nin: ["delivered", "failed"] } };
    const orders = await Order.find({
      status: { $ne: "draft" },
      deliveryDate: { $ne: null },
      $or: [{ deliveryDate: { $gte: from, $lte: to } }, { deliveryDate: { $lt: from }, ...open }],
    })
      .sort({ deliveryDate: 1, createdAt: 1 })
      .limit(300)
      .populate("customer", "fullName phoneNumber")
      .select("customer customerNameText deliveryDate deliverySlot deliveryAddress deliveryPerson deliveryStatus total products.name products.quantity createdAt")
      .lean();
    return NextResponse.json({ from, to, orders });
  } catch (error) {
    return NextResponse.json({ message: "Error loading deliveries", error: error.message }, { status: 500 });
  }
}
