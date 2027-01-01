import mongoose from "mongoose";
import Order from "@/core/orders/models/Orders";
import Customer from "@/core/customers/models/Customers";
import { returnedTotals, setOwed, claimOrder } from "@/core/orders/orderBalance";

const cents = (n) => Math.round(n * 100) / 100;

// Customer.debt is what a customer owes in total. A payment from the Payments
// tab, or a refund on something already paid, lowers it without being tied to
// one order. So that each order's paid/partial/pending status (and the
// dashboard's realized profit) follows, whatever the customer's open orders
// ask for beyond that debt is settled here, oldest order first.
//
// An opening balance (owed from before the app) is the oldest debt, so
// payments clear it before they reach any order.
//
// Safe to call any number of times: once the orders match the debt there is
// nothing left to settle.
export async function applyUnallocatedPayments(customerId) {
  const id = new mongoose.Types.ObjectId(String(customerId));
  let used = 0;
  // Starts over if an order changes while it's being settled.
  for (let attempt = 0; attempt < 5; attempt++) {
    const customer = await Customer.findById(id).select("debt").lean();
    if (!customer) return used;
    const open = await Order.find({ customer: id, status: { $in: ["pending", "partiallyPaid"] } }).sort({ createdAt: 1 });
    const returned = await returnedTotals(open.map((o) => o._id));
    const owed = open.map((o) => Math.max(0, cents((o.total || 0) - (returned.get(String(o._id)) || 0) - (o.amountpaid || 0))));
    let left = cents(owed.reduce((a, b) => a + b, 0) - Math.max(0, customer.debt || 0));
    let clash = false;
    for (const [i, order] of open.entries()) {
      if (left <= 0) break;
      const pay = Math.min(owed[i], left);
      if (pay <= 0) continue;
      if (!(await claimOrder(order))) {
        clash = true;
        break;
      }
      order.amountpaid = cents((order.amountpaid || 0) + pay);
      order.paymentAllocated = cents((order.paymentAllocated || 0) + pay);
      setOwed(order, cents(owed[i] - pay));
      await order.save();
      left = cents(left - pay);
      used = cents(used + pay);
    }
    if (!clash) break;
  }
  return used;
}

// For every customer with open orders (used after restoring a backup taken
// before payments were applied to orders).
export async function applyAllUnallocatedPayments() {
  const ids = await Order.distinct("customer", { status: { $in: ["pending", "partiallyPaid"] }, customer: { $ne: null } });
  let total = 0;
  for (const id of ids) total += await applyUnallocatedPayments(id);
  return total;
}
