// End-of-day closing for one day: sales made, money collected from
// customers, money paid out (supplier payments + expenses), what should be in
// the drawer, and what's still owed both ways.
import Order from "@/core/orders/models/Orders";
import Payment from "@/core/payments/models/Payment";
import SupplierPayment from "@/core/payments/models/SupplierPayment";
import Disbursement from "@/core/expenses/models/Disbursement";
import Company from "@/core/suppliers/models/Company";
import Customer from "@/core/customers/models/Customers";
import AppSettings from "@/core/settings/models/AppSettings";
import Return from "@/core/orders/models/Return";

// start/end: Date bounds of the local day
export async function dailyClosing(start, end) {
  const inDay = { createdAt: { $gte: start, $lte: end } };

  const [orders, payments, supplierPayments, expenses, owedToSuppliers, owedByCustomers, settings, walkInSales, walkInReturns] = await Promise.all([
    Order.find({ ...inDay, status: { $ne: "draft" } }).select("total amountpaid remainingBalance status").lean(),
    Payment.find(inDay).populate({ path: "customer", select: "fullName" }).select("amount source createdAt customer").sort({ createdAt: 1 }).lean(),
    SupplierPayment.find(inDay).populate({ path: "company", select: "name" }).select("amount createdAt company").sort({ createdAt: 1 }).lean(),
    Disbursement.find(inDay).select("description amount category createdAt").sort({ createdAt: 1 }).lean(),
    Company.aggregate([{ $group: { _id: null, total: { $sum: { $max: [0, "$debt"] } } } }]),
    Customer.aggregate([{ $group: { _id: null, total: { $sum: { $max: [0, "$debt"] } } } }]),
    AppSettings.findOne({ key: "app" }).select("dollarRate").lean(),
    // Walk-in sales are paid in cash when made (no Payment record - there's
    // no customer), and their returns are refunded in cash.
    Order.find({ walkIn: true, status: "paid", $or: [{ walkInPaidAt: inDay.createdAt }, { walkInPaidAt: null, ...inDay }] }).select("total createdAt").sort({ createdAt: 1 }).lean(),
    Return.find({ ...inDay, walkIn: true }).select("totalRefundAmount createdAt").sort({ createdAt: 1 }).lean(),
  ]);

  const sum = (list) => list.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const expensesByCategory = Object.entries(
    expenses.reduce((acc, e) => ({ ...acc, [e.category]: (acc[e.category] || 0) + e.amount }), {})
  ).map(([category, amount]) => ({ category, amount }));

  const walkInTotal = walkInSales.reduce((s, o) => s + (o.total || 0), 0);
  const walkInRefunds = walkInReturns.reduce((s, r) => s + (r.totalRefundAmount || 0), 0);
  const collected = sum(payments) + walkInTotal - walkInRefunds;
  const paidToSuppliers = sum(supplierPayments);
  const expensesTotal = sum(expenses);

  return {
    sales: {
      count: orders.length,
      total: orders.reduce((s, o) => s + (o.total || 0), 0),
      unpaid: orders.reduce((s, o) => s + (o.remainingBalance || 0), 0),
    },
    collected,
    walkIn: { count: walkInSales.length, total: walkInTotal, refunds: walkInRefunds },
    paidToSuppliers,
    expensesTotal,
    expensesByCategory,
    netCash: collected - paidToSuppliers - expensesTotal,
    owedToSuppliers: owedToSuppliers[0]?.total || 0,
    owedByCustomers: owedByCustomers[0]?.total || 0,
    dollarRate: settings?.dollarRate || 0,
    payments: [
      ...(walkInSales.length ? [{ _id: "walk-in", amount: walkInTotal, source: "walkin", createdAt: walkInSales.at(-1).createdAt, name: `Walk-in sales (${walkInSales.length})` }] : []),
      ...(walkInRefunds ? [{ _id: "walk-in-refunds", amount: -walkInRefunds, source: "walkin", createdAt: walkInReturns.at(-1).createdAt, name: "Walk-in refunds" }] : []),
      ...payments.map((p) => ({ _id: p._id, amount: p.amount, source: p.source, createdAt: p.createdAt, name: p.customer?.fullName || "" })),
    ],
    supplierPayments: supplierPayments.map((p) => ({ _id: p._id, amount: p.amount, createdAt: p.createdAt, name: p.company?.name || "" })),
    expenses: expenses.map((e) => ({ _id: e._id, amount: e.amount, createdAt: e.createdAt, name: e.description, category: e.category })),
  };
}
