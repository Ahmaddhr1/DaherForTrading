// What can still be returned on each order line and what it refunds. Plain,
// dependency-free, so the return window previews exactly what the server does.
import { round2, STOCK_EPS } from "@/core/products/pieces";

export const lineKey = (l) => (l.productId ? String(l.productId) : `custom:${l.name}`);

// Pieces per box for a line sold by the piece (it's returned in pieces), else 1.
export const perUnit = (line) => (line.soldPieces && Number(line.piecesPerBox) >= 1 ? Number(line.piecesPerBox) : 1);

// Quantity already returned on each line. The same product can be on two
// lines; a return that doesn't say which one fills them in order.
export function returnedPerLine(lines, returns) {
  const back = lines.map(() => 0);
  for (const item of (returns || []).flatMap((r) => r.items)) {
    if (item.line != null && back[item.line] !== undefined) {
      back[item.line] += item.quantity;
      continue;
    }
    let left = item.quantity;
    lines.forEach((l, i) => {
      if (lineKey(l) !== lineKey(item)) return;
      const take = Math.min(left, Math.max(0, l.quantity - back[i]));
      back[i] += take;
      left -= take;
    });
  }
  return back;
}

// What the customer was charged for `quantity` of a line, before tax: the
// price minus that share of the line's discount.
export const lineNet = (line, quantity) => line.price * quantity - (line.quantity > 0 ? ((line.discount || 0) * quantity) / line.quantity : 0);

// The refund, tax included. Worked out on the running total, so returning a
// line one by one gives back exactly what returning it at once does.
export function lineRefund(line, taxRate, quantity, already = 0) {
  const upTo = (q) => round2(lineNet(line, q) * (1 + (Number(taxRate) || 0) / 100));
  return round2(upTo(already + quantity) - upTo(already));
}

// Refund for a whole return. Never more than what's left of the order's
// total, and exactly that once everything has come back.
export function returnRefund(order, back, taken, alreadyRefunded) {
  const left = Math.max(0, round2(order.total - alreadyRefunded));
  const everything = order.products.every((l, i) => l.quantity - back[i] - (taken[i] || 0) <= STOCK_EPS);
  if (everything) return left;
  return Math.min(left, round2(order.products.reduce((sum, l, i) => sum + (taken[i] ? lineRefund(l, order.taxRate, taken[i], back[i]) : 0), 0)));
}
