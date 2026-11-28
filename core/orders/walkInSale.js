// Quick Sale: a walk-in sale with no customer account, paid in full the
// moment it's made. Same pricing (retail tier) and stock rules as a customer
// order; no debt and no Payment record - the daily closing counts walk-in
// sales as cash collected.
import mongoose from "mongoose";
import Order from "@/core/orders/models/Orders";
import Product from "@/core/products/models/Products";
import { logActivity } from "@/core/audit/activityLog";
import { auditView, snapshotChanges, diffOrderLines, orderLabel } from "@/core/audit/audit";
import { priceOrderItems, PricingError } from "@/core/orders/orderPricing";
import { hasPermission } from "@/core/platform/permissions";
import { ServiceError } from "@/core/shared/serviceError";

// input: { products: [{ productId, quantity, price?, discount?, isCustom?, name? }], taxRate?, notes?, customerName? }
export async function createWalkInSale({ input, user }) {
  const { products, taxRate, notes, customerName } = input || {};
  if (!Array.isArray(products) || !products.length) {
    throw new ServiceError(400, { message: "Add at least one product" });
  }

  // A line without a price gets the product's retail price (the till only
  // sends a price when someone allowed to override it changed it).
  const ids = products.filter((p) => !p.isCustom && (p.price === undefined || p.price === null || p.price === "") && mongoose.isValidObjectId(p.productId)).map((p) => p.productId);
  const retail = new Map((await Product.find({ _id: { $in: ids } }).select("price").lean()).map((p) => [String(p._id), p.price]));
  const lines = products.map((p) => (retail.has(String(p.productId)) && (p.price === undefined || p.price === null || p.price === "") ? { ...p, price: retail.get(String(p.productId)) } : p));

  let priced;
  try {
    priced = await priceOrderItems(lines, taxRate, {
      canOverridePricing: hasPermission(user, "canOverrideOrderPricing"),
      priceTier: 1, // walk-in customers pay the retail price
    });
  } catch (err) {
    if (err instanceof PricingError) throw new ServiceError(err.status, { message: err.message });
    throw err;
  }

  for (let i = 0; i < priced.enrichedProducts.length; i++) {
    const item = priced.enrichedProducts[i];
    if (item.isCustom) continue;
    const product = priced.productLookups[i];
    if (product.quantity < item.quantity) {
      throw new ServiceError(400, {
        message: `Insufficient stock for "${product.name}". Available: ${product.quantity}, requested: ${item.quantity}`,
      });
    }
  }

  const order = await Order.create({
    customer: null,
    walkIn: true,
    walkInPaidAt: new Date(),
    customerNameText: typeof customerName === "string" ? customerName.trim().slice(0, 80) : "",
    products: priced.enrichedProducts,
    total: priced.total,
    discountTotal: priced.discountTotal,
    taxRate: priced.taxRate,
    taxAmount: priced.taxAmount,
    notes: typeof notes === "string" ? notes.trim().slice(0, 1000) : "",
    status: "paid",
    amountpaid: priced.total,
    remainingBalance: 0,
    profit: priced.profit,
  });

  const updates = priced.enrichedProducts
    .filter((item) => !item.isCustom)
    .map((item) => ({ updateOne: { filter: { _id: item.productId }, update: { $inc: { quantity: -item.quantity, nbOfOrders: item.quantity } } } }));
  if (updates.length) await Product.bulkWrite(updates);

  await logActivity({
    admin: user,
    action: "order.walkIn",
    entityType: "Order",
    entityId: order._id,
    entityLabel: orderLabel(order),
    summary: `Quick sale (walk-in, paid) worth $${priced.total.toFixed(2)}`,
    changes: [...snapshotChanges("Order", await auditView("Order", order), "create"), ...diffOrderLines([], order.products)],
  });

  return order;
}
