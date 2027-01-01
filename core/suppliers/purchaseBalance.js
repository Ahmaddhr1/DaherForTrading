// What a purchase comes to, what's paid on it and what's left:
//   left = total - returned - paid
// The purchase keeps what was bought; anything sent back is taken off here.
// Safe on purchases saved before partial payments existed (paid yes/no only).
const cents = (n) => Math.round(n * 100) / 100;

export const netTotal = (p) => cents((p.total || 0) - (p.returnedTotal || 0));
export const netQuantity = (p) => (p.quantity || 0) - (p.returnedQuantity || 0);
export const paidOn = (p) => p.amountPaid ?? (p.paid ? p.total || 0 : 0);
export const dueOn = (p) => Math.max(0, cents(netTotal(p) - paidOn(p)));

export function purchaseStatus(p) {
  if (p.cancelled) return "cancelled";
  if (p.quantity > 0 && netQuantity(p) <= 0) return "returned";
  if (dueOn(p) <= 0) return "paid";
  return paidOn(p) > 0 ? "partial" : "unpaid";
}

// Money back for sending `quantity` units back: what was really charged for
// them (after discount, with tax). The last units take whatever is left.
export function returnValue(p, quantity) {
  return quantity >= netQuantity(p) ? netTotal(p) : cents(((p.total || 0) * quantity) / p.quantity);
}

// Extra lines under a purchase's total, only when there's something to say.
export function balanceRows(p) {
  const usd = (n) => `$${n.toFixed(2)}`;
  const rows = [];
  if (p.returnedTotal > 0) rows.push([p.cancelled ? "Cancelled" : "Returned", `-${usd(p.returnedTotal)}`]);
  const due = dueOn(p);
  if (due > 0 && paidOn(p) > 0) rows.push(["Paid so far", usd(paidOn(p))], ["Left to pay", usd(due)]);
  return rows;
}

// The same in MongoDB pipelines.
export const NET_TOTAL = { $subtract: [{ $ifNull: ["$total", 0] }, { $ifNull: ["$returnedTotal", 0] }] };
export const NET_QUANTITY = { $subtract: [{ $ifNull: ["$quantity", 0] }, { $ifNull: ["$returnedQuantity", 0] }] };

// Fields a statement or receipt needs, net of what was sent back.
export const BALANCE_FIELDS = "total quantity paid amountPaid returnedTotal returnedQuantity cancelled";
export const forStatement = (p) => ({
  _id: p._id,
  productName: p.productName,
  quantity: netQuantity(p),
  unitPrice: p.unitPrice,
  total: netTotal(p),
  paid: dueOn(p) <= 0,
  amountPaid: Math.min(paidOn(p), netTotal(p)),
  owed: dueOn(p),
  createdAt: p.createdAt,
});
export const statementTotals = (rows) =>
  rows.reduce(
    (a, p) => ({ totalPurchased: cents(a.totalPurchased + p.total), totalPaid: cents(a.totalPaid + p.amountPaid), totalOwed: cents(a.totalOwed + p.owed) }),
    { totalPurchased: 0, totalPaid: 0, totalOwed: 0 }
  );
