import { connectToDB } from "@/core/platform/connectDb";
import Order from "@/core/orders/models/Orders";
import { NextResponse } from "next/server";
import { getUserFromCookie } from "@/core/platform/auth";
import { requirePermission } from "@/core/platform/permissions";
import { logActivity } from "@/core/audit/activityLog";
import { auditView, diffViews, describeChanges } from "@/core/audit/audit";
import { DELIVERY_VALUES, parseDeliveryDate } from "@/core/orders/delivery";

// Set / change / clear an order's optional delivery: status and delivery
// person. Needs canManageDeliveries (owners always pass). Doesn't touch
// stock, totals or the payment status.
// PATCH /api/orders/[id]/delivery { deliveryStatus: ""|preparing|..., deliveryPerson,
//   deliveryDate: "yyyy-mm-dd"|"", deliverySlot, deliveryAddress }
export async function PATCH(req, { params }) {
  await connectToDB();
  const admin = await getUserFromCookie();
  const forbidden = await requirePermission(admin, "canManageDeliveries");
  if (forbidden) return forbidden;
  try {
    const { id } = await params;
    const { deliveryStatus, deliveryPerson, deliveryDate, deliverySlot, deliveryAddress } = await req.json();
    const date = parseDeliveryDate(deliveryDate);
    if (date === "invalid") return NextResponse.json({ message: "Invalid delivery date" }, { status: 400 });
    if (deliveryStatus !== undefined && deliveryStatus !== "" && deliveryStatus !== null && !DELIVERY_VALUES.includes(deliveryStatus)) {
      return NextResponse.json({ message: "Invalid delivery status" }, { status: 400 });
    }
    const order = await Order.findById(id);
    if (!order) return NextResponse.json({ message: "Order not found" }, { status: 404 });
    // A draft (e.g. an online order being confirmed) can already be
    // scheduled, but it only goes out once it's finalized.
    if (order.status === "draft" && ["out_for_delivery", "delivered", "failed"].includes(deliveryStatus)) {
      return NextResponse.json({ message: "Finalize the order before it goes out for delivery" }, { status: 400 });
    }

    const before = await auditView("Order", order);
    if (deliveryStatus !== undefined) {
      const next = deliveryStatus || null;
      if (next !== order.deliveryStatus) {
        order.deliveryStatus = next;
        order.deliveredAt = next === "delivered" ? new Date() : null;
      }
    }
    if (deliveryPerson !== undefined) {
      order.deliveryPerson = String(deliveryPerson || "").trim().slice(0, 60);
    }
    if (date !== undefined) order.deliveryDate = date;
    if (deliverySlot !== undefined) order.deliverySlot = String(deliverySlot || "").trim().slice(0, 40);
    if (deliveryAddress !== undefined) order.deliveryAddress = String(deliveryAddress || "").trim().slice(0, 300);
    // Scheduling a delivery puts the order in the delivery flow.
    if (date && !order.deliveryStatus && deliveryStatus === undefined) order.deliveryStatus = "preparing";
    await order.save();

    const changes = diffViews("Order", before, await auditView("Order", order));
    if (changes.length) {
      await logActivity({
        admin,
        action: "order.delivery",
        entityType: "Order",
        entityId: order._id,
        entityLabel: `order #${String(order._id).slice(-6)}`,
        changes,
        summary: `Updated delivery: ${describeChanges(changes)}`,
      });
    }
    return NextResponse.json(
      {
        deliveryStatus: order.deliveryStatus,
        deliveryPerson: order.deliveryPerson,
        deliveredAt: order.deliveredAt,
        deliveryDate: order.deliveryDate,
        deliverySlot: order.deliverySlot,
        deliveryAddress: order.deliveryAddress,
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json({ message: "Error updating delivery", error: error.message }, { status: 500 });
  }
}
