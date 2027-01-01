// What an order still has to be paid. The order itself stays the record of
// what was sold, so anything the customer gave back is taken off here:
//   owed = total - returned - paid
import Order from "@/core/orders/models/Orders";
import Return from "@/core/orders/models/Return";
import { round2 } from "@/core/products/pieces";

// Order id -> money refunded on it.
export async function returnedTotals(orderIds) {
  const rows = await Return.aggregate([{ $match: { order: { $in: orderIds } } }, { $group: { _id: "$order", total: { $sum: "$totalRefundAmount" } } }]);
  return new Map(rows.map((r) => [String(r._id), r.total]));
}

export async function owedOn(order) {
  const returned = (await returnedTotals([order._id])).get(String(order._id)) || 0;
  return Math.max(0, round2(order.total - returned - (order.amountpaid || 0)));
}

// Sets what's left and the status that goes with it (the caller saves).
export function setOwed(order, owed) {
  order.remainingBalance = owed;
  if (owed <= 0) {
    if (order.status !== "paid") order.paymentDate = new Date();
    order.status = "paid";
  } else {
    order.status = order.amountpaid > 0 ? "partiallyPaid" : "pending";
  }
}

// Call right before changing an order that was read earlier. True for the
// first caller only: a double tap, or someone else changing the same order at
// that moment, gets false and must stop before touching money or stock.
export async function claimOrder(order) {
  const now = new Date(Math.max(Date.now(), (order.updatedAt?.getTime() || 0) + 1));
  const res = await Order.updateOne(
    { _id: order._id, status: order.status, updatedAt: order.updatedAt ?? null },
    { $set: { updatedAt: now } },
    { timestamps: false }
  );
  return res.modifiedCount === 1;
}

export const CHANGED = "This order was just changed - refresh and try again.";
