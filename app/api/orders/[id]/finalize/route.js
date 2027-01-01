import { connectToDB } from "@/core/platform/connectDb";
import Customer from "@/core/customers/models/Customers";
import AppSettings from "@/core/settings/models/AppSettings";
import { digitsOf, localNumber } from "@/core/shared/phone";
import Order from "@/core/orders/models/Orders";
import Product from "@/core/products/models/Products";
import { NextResponse } from "next/server";
import { getUserFromCookie } from "@/core/platform/auth";
import { requirePermission } from "@/core/platform/permissions";
import { roundStock, hasPieceLines } from "@/core/orders/pieceLines";
import { CHANGED } from "@/core/orders/orderBalance";
import { logActivity } from "@/core/audit/activityLog";
import { auditView, diffViews, snapshotChanges, diffOrderLines, extraChange, describeChanges, orderLabel } from "@/core/audit/audit";

// Converts a draft into a real pending order: validates stock against the
// draft's saved line items (stock was never reserved while it was a draft),
// deducts it, and only then counts the order toward the customer's debt.
// Body (optional): { asWalkIn: true } - for a draft with no customer (e.g. an
// online order paid on delivery): finalize it as a paid walk-in sale instead
// of linking a customer. It then counts as cash on the day it's finalized.
// Or { customerFromContact: true } - for an online order: use the name and
// phone the buyer typed, linking the customer with that phone if there is
// one, or creating them, then finalize as usual.
export async function PUT(req, { params }) {
  await connectToDB();
  const forbidden = await requirePermission(await getUserFromCookie(), "canFinalizeOrders");
  if (forbidden) return forbidden;

  try {
    const { id } = await params;

    const order = await Order.findById(id);
    if (!order) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    if (order.status !== "draft") {
      return NextResponse.json(
        { message: "Only drafts can be finalized" },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const asWalkIn = !order.customer && body?.asWalkIn === true;
    const fromContact = !order.customer && !asWalkIn && body?.customerFromContact === true;
    if (!order.customer && !asWalkIn && !fromContact) {
      return NextResponse.json(
        { message: "Link a customer before finalizing this draft." },
        { status: 400 }
      );
    }

    const productUpdates = [];
    for (const item of order.products) {
      // A custom line never touched inventory, so there's nothing to check
      // or deduct for it.
      if (item.isCustom) continue;
      const product = await Product.findById(item.productId);
      if (!product) {
        return NextResponse.json(
          { message: `Product "${item.name}" no longer exists.` },
          { status: 404 }
        );
      }
      productUpdates.push({
        updateOne: {
          filter: { _id: product._id },
          update: { $inc: { quantity: -item.quantity, nbOfOrders: item.quantity } },
        },
      });
    }

    let createdCustomer = null;
    if (fromContact) {
      const name = String(order.customerNameText || "").trim();
      const settings = await AppSettings.findOne({ key: "app" }).select("phoneCountryCode").lean();
      const cc = settings?.phoneCountryCode || "961";
      const local = localNumber(order.contactPhone, cc);
      if (!name || local.length < 6) {
        return NextResponse.json({ message: "This order has no name and phone to create a customer from - link one instead." }, { status: 400 });
      }
      const candidates = [...new Set([local, digitsOf(order.contactPhone), `${cc}${local}`].filter((d) => d && d.length <= 15).map(Number))];
      let customer = await Customer.findOne({ phoneNumber: { $in: candidates } });
      if (!customer) {
        customer = await Customer.create({ fullName: name, phoneNumber: Number(local) });
        createdCustomer = customer;
      }
      order.customer = customer._id;
      await Customer.findByIdAndUpdate(customer._id, { $addToSet: { orders: order._id } });
    }

    // First one wins: a double tap must not take the stock or add the debt twice.
    const firstTap = await Order.updateOne({ _id: order._id, status: "draft" }, { $set: { status: "pending" } });
    if (!firstTap.modifiedCount) return NextResponse.json({ message: CHANGED }, { status: 409 });

    if (productUpdates.length) {
      await Product.bulkWrite(productUpdates);
      if (hasPieceLines(order.products)) await roundStock(order.products.map((i) => i.productId));
    }

    const beforeView = await auditView("Order", order);
    if (asWalkIn) {
      order.status = "paid";
      order.walkIn = true;
      order.walkInPaidAt = new Date();
      order.amountpaid = order.total;
      order.remainingBalance = 0;
      await order.save();
      await logActivity({
        admin: await getUserFromCookie(),
        action: "order.walkIn",
        entityType: "Order",
        entityId: order._id,
        entityLabel: orderLabel(order),
        summary: `Finalized draft ${orderLabel(order)} as a paid walk-in sale worth $${order.total.toFixed(2)}`,
        changes: diffViews("Order", beforeView, await auditView("Order", order)),
      });
      return NextResponse.json({ message: "Order finalized as a paid walk-in sale", order }, { status: 200 });
    }
    const debtBefore = (await Customer.findById(order.customer).select("debt").lean())?.debt ?? 0;

    order.status = "pending";
    order.remainingBalance = order.total;
    await order.save();

    await Customer.findByIdAndUpdate(order.customer, {
      $inc: { debt: order.total },
    });

    if (createdCustomer) {
      await logActivity({
        admin: await getUserFromCookie(),
        action: "customer.create",
        entityType: "Customer",
        entityId: createdCustomer._id,
        entityLabel: createdCustomer.fullName,
        summary: `Created customer "${createdCustomer.fullName}" from online order ${orderLabel(order)}`,
      });
    }
    await logActivity({
      admin: await getUserFromCookie(),
      action: "order.finalize",
      entityType: "Order",
      entityId: order._id,
      entityLabel: orderLabel(order),
      summary: `Finalized draft ${orderLabel(order)} into an order worth $${order.total.toFixed(2)}`,
      changes: [
        ...diffViews("Order", beforeView, await auditView("Order", order)),
        extraChange("customer.debt", "Customer debt", debtBefore, debtBefore + order.total, "money"),
      ],
    });

    return NextResponse.json(
      { message: "Order finalized successfully", order },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Error finalizing order", error: error.message },
      { status: 500 }
    );
  }
}
