import mongoose from "mongoose";
import Order from "@/core/orders/models/Orders";
import Payment from "@/core/payments/models/Payment";

const cents = (n) => Math.round(n * 100) / 100;

// A payment taken from the Payments tab lowers the customer's debt, but isn't
// tied to one order. So that each order's paid/partial/pending status (and the
// dashboard's realized profit) reflects it, those payments are applied to the
// customer's open orders oldest-first.
//
// Safe to call any number of times: it only ever applies the part of the
// customer's account payments that has not been applied yet (total account
// payments minus what is already recorded on their orders), so the same
// money is never counted twice. Payments tied to a specific order (mark paid
// / partial payment) already updated that order directly and are skipped.
export async function applyUnallocatedPayments(customerId) {
  const id = new mongoose.Types.ObjectId(String(customerId));

  const [paid, applied] = await Promise.all([
    Payment.aggregate([{ $match: { customer: id, source: { $ne: "order" } } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
    Order.aggregate([{ $match: { customer: id } }, { $group: { _id: null, t: { $sum: { $ifNull: ["$paymentAllocated", 0] } } } }]),
  ]);

  let left = cents((paid[0]?.t || 0) - (applied[0]?.t || 0));
  if (left <= 0) return 0;

  const open = await Order.find({ customer: id, status: { $in: ["pending", "partiallyPaid"] } }).sort({ createdAt: 1 });
  let used = 0;
  for (const order of open) {
    if (left <= 0) break;
    const owed = cents((order.total || 0) - (order.amountpaid || 0));
    if (owed <= 0) continue;
    const pay = Math.min(owed, left);
    order.amountpaid = cents((order.amountpaid || 0) + pay);
    order.paymentAllocated = cents((order.paymentAllocated || 0) + pay);
    order.remainingBalance = cents(order.total - order.amountpaid);
    if (order.remainingBalance <= 0) {
      order.remainingBalance = 0;
      order.status = "paid";
      order.paymentDate = new Date();
    } else {
      order.status = "partiallyPaid";
    }
    await order.save();
    left = cents(left - pay);
    used = cents(used + pay);
  }
  return used;
}

// For every customer with account payments (used after restoring a backup
// taken before payments were applied to orders).
export async function applyAllUnallocatedPayments() {
  const ids = await Payment.distinct("customer", { source: { $ne: "order" } });
  let total = 0;
  for (const id of ids) total += await applyUnallocatedPayments(id);
  return total;
}
