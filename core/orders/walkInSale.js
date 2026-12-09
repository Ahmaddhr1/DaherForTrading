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
import { STOCK_EPS } from "@/core/products/pieces";
import { roundStock, hasPieceLines } from "@/core/orders/pieceLines";
import AppSettings from "@/core/settings/models/AppSettings";
import { counterDiscountLimit } from "@/core/orders/discountLimit";

// input: { products: [{ productId, quantity, price?, discount?, isCustom?, name? }], taxRate?, notes?, customerName?, discount? }
// `discount` is an amount taken off the whole sale - what the customer
// negotiated at the counter. It's spread over the lines (so revenue, profit
// and the receipt all show the lower amount) and the sale is still paid in
// full at the reduced total: nothing is left owing.
export async function createWalkInSale({ input, user }) {
  const { products, taxRate, notes, customerName } = input || {};
  const saleDiscount = Math.max(0, Number(input?.discount) || 0);
  if (!Array.isArray(products) || !products.length) {
    throw new ServiceError(400, { message: "Add at least one product" });
  }

  // A line without a price gets the product's retail price (the till only
  // sends a price when someone allowed to override it changed it).
  const ids = products.filter((p) => !p.isCustom && (p.price === undefined || p.price === null || p.price === "") && mongoose.isValidObjectId(p.productId)).map((p) => p.productId);
  const retail = new Map((await Product.find({ _id: { $in: ids } }).select("price").lean()).map((p) => [String(p._id), p.price]));
  const lines = products.map((p) => (retail.has(String(p.productId)) && (p.price === undefined || p.price === null || p.price === "") ? { ...p, price: retail.get(String(p.productId)) } : p));

  const pricing = { canOverridePricing: hasPermission(user, "canOverrideOrderPricing"), priceTier: 1 }; // walk-in customers pay the retail price
  let priced;
  try {
    priced = await priceOrderItems(lines, taxRate, pricing);
    if (saleDiscount > 0) {
      await checkDiscountLimit(user, saleDiscount, priced.subtotal - priced.discountTotal);
      priced = await priceOrderItems(spreadDiscount(lines, priced, saleDiscount), taxRate, pricing);
    }
  } catch (err) {
    if (err instanceof PricingError) throw new ServiceError(err.status, { message: err.message });
    throw err;
  }

  for (let i = 0; i < priced.enrichedProducts.length; i++) {
    const item = priced.enrichedProducts[i];
    if (item.isCustom) continue;
    const product = priced.productLookups[i];
    if (product.quantity + STOCK_EPS < item.quantity) {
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
  if (hasPieceLines(priced.enrichedProducts)) await roundStock(priced.enrichedProducts.map((i) => i.productId));

  await logActivity({
    admin: user,
    action: "order.walkIn",
    entityType: "Order",
    entityId: order._id,
    entityLabel: orderLabel(order),
    summary: saleDiscount > 0
      ? `Quick sale (walk-in, paid) worth $${priced.total.toFixed(2)} after a $${priced.discountTotal.toFixed(2)} discount`
      : `Quick sale (walk-in, paid) worth $${priced.total.toFixed(2)}`,
    changes: [...snapshotChanges("Order", await auditView("Order", order), "create"), ...diffOrderLines([], order.products)],
  });

  return order;
}

// Splits a whole-sale discount over the lines in proportion to each line's
// amount (in cents; the last line takes the rounding), never more than a line
// is worth. A line keeps any discount it already had.
export function spreadDiscount(lines, priced, amount) {
  const amounts = priced.enrichedProducts.map((l) => Math.max(0, l.price * l.quantity - l.discount));
  const sum = amounts.reduce((a, b) => a + b, 0);
  const total = Math.round(Math.min(amount, sum) * 100);
  let left = total;
  return lines.map((line, i) => {
    const room = Math.round(amounts[i] * 100);
    let cut = i === lines.length - 1 ? left : Math.round((total * amounts[i]) / (sum || 1));
    cut = Math.max(0, Math.min(cut, room, left));
    left -= cut;
    return { ...line, discount: (Number(line.discount) || 0) + cut / 100 };
  });
}

// The owner is never limited.
async function checkDiscountLimit(user, discount, saleAmount) {
  if (user?.role === "owner") return;
  const settings = await AppSettings.findOne({ key: "app" }).lean();
  const max = counterDiscountLimit(settings, saleAmount);
  if (discount > max + 0.005) {
    throw new ServiceError(403, { message: max > 0 ? `The most you can take off this sale is $${max.toFixed(2)}` : "You can't give discounts at the counter" });
  }
}
