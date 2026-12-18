// Creating a customer order: pricing, stock check, stock deduction, customer
// debt and the audit entry. The API route only handles login/permissions/HTTP.
import Customer from "@/core/customers/models/Customers";
import Order from "@/core/orders/models/Orders";
import Product from "@/core/products/models/Products";
import { logActivity } from "@/core/audit/activityLog";
import { auditView, snapshotChanges, diffOrderLines, extraChange, orderLabel } from "@/core/audit/audit";
import { priceOrderItems, PricingError } from "@/core/orders/orderPricing";
import { hasPermission } from "@/core/platform/permissions";
import { ServiceError } from "@/core/shared/serviceError";
import { roundStock, hasPieceLines } from "@/core/orders/pieceLines";

// input: { products, taxRate, asDraft, notes }  -> the created order
export async function createCustomerOrder({ customerId, input, user }) {
  const { products, taxRate, asDraft, notes } = input;

  if (!products?.length) {
    throw new ServiceError(400, { message: "No products provided" });
  }

  // A draft saved offline is sent with a device-made id; if it already
  // arrived (a retry), hand back the order that exists instead of a second one.
  const clientId = typeof input.clientId === "string" ? input.clientId.trim().slice(0, 64) : "";
  if (clientId) {
    const existing = await Order.findOne({ clientId });
    if (existing) return existing;
  }

  const customer = await Customer.findById(customerId);
  if (!customer) {
    throw new ServiceError(404, { message: "Customer not found" });
  }

  // An employee's submitted price is only trusted with canOverrideOrderPricing
  // - see priceOrderItems.
  let priced;
  try {
    priced = await priceOrderItems(products, taxRate, {
      canOverridePricing: hasPermission(user, "canOverrideOrderPricing"),
      priceTier: customer.priceTier || 1,
    });
  } catch (err) {
    if (err instanceof PricingError) throw new ServiceError(err.status, { message: err.message });
    throw err;
  }

  let newOrder;
  try {
    newOrder = await Order.create({
    customer: customerId,
    ...(clientId ? { clientId } : {}),
    products: priced.enrichedProducts,
    total: priced.total,
    discountTotal: priced.discountTotal,
    taxRate: priced.taxRate,
    taxAmount: priced.taxAmount,
    notes: typeof notes === "string" ? notes.trim().slice(0, 1000) : "",
    status: asDraft ? "draft" : "pending",
    remainingBalance: asDraft ? undefined : priced.total,
    profit: priced.profit,
    });
  } catch (err) {
    // Two syncs of the same offline draft raced - keep the first one.
    if (err?.code === 11000 && clientId) {
      const existing = await Order.findOne({ clientId });
      if (existing) return existing;
    }
    throw err;
  }

  // A draft never reserves stock or counts toward debt until finalized.
  // Custom lines are excluded - there's no stock to deduct for them.
  if (!asDraft) {
    const productUpdates = priced.enrichedProducts
      .filter((item) => !item.isCustom)
      .map((item) => ({
        updateOne: {
          filter: { _id: item.productId },
          update: { $inc: { quantity: -item.quantity, nbOfOrders: item.quantity } },
        },
      }));
    if (productUpdates.length) {
      await Product.bulkWrite(productUpdates);
      if (hasPieceLines(priced.enrichedProducts)) await roundStock(priced.enrichedProducts.map((i) => i.productId));
    }
  }

  await Customer.findByIdAndUpdate(customerId, {
    $push: { orders: newOrder._id },
    ...(asDraft ? {} : { $inc: { debt: newOrder.total } }),
  });

  await logActivity({
    admin: user,
    action: "order.create",
    entityType: "Order",
    entityId: newOrder._id,
    entityLabel: orderLabel(newOrder),
    summary: asDraft
      ? `Saved a draft order worth $${priced.total.toFixed(2)} for ${customer.fullName}`
      : `Created an order worth $${priced.total.toFixed(2)} for ${customer.fullName}`,
    changes: [
      ...snapshotChanges("Order", await auditView("Order", newOrder), "create"),
      ...diffOrderLines([], newOrder.products),
      asDraft
        ? null
        : extraChange("customer.debt", "Customer debt", customer.debt, customer.debt + newOrder.total, "money"),
    ],
  });

  return newOrder;
}
