// What returns take off profit, so every report subtracts them the same way:
// the sale is undone (after discount, before tax) and the item's cost comes
// back only if it went back in stock. Counted on the day of the return, like
// the refunds themselves.
import Return from "@/core/orders/models/Return";
import Order from "@/core/orders/models/Orders";
import { lineKey, lineNet } from "@/core/orders/returnMath";

// match: a Return filter -> [{ order, customer, createdAt, walkIn, refund, profitLost, items: [{ key, productId, name, quantity, net, cost }] }]
export async function returnsForReports(match = {}) {
  const returns = await Return.find(match).select("order customer items restocked totalRefundAmount walkIn createdAt").lean();
  // Returns saved before net/cost were recorded are worked out from their order.
  const old = returns.filter((r) => r.items.some((i) => i.net == null)).map((r) => r.order);
  const orders = old.length ? await Order.find({ _id: { $in: old } }).select("products").lean() : [];
  const linesOf = new Map(orders.map((o) => [String(o._id), o.products]));

  return returns.map((r) => {
    const items = r.items.map((i) => {
      const line = i.net == null ? (linesOf.get(String(r.order)) || []).find((l) => lineKey(l) === lineKey(i)) : null;
      return {
        key: lineKey(i),
        productId: i.productId || null,
        name: i.name,
        quantity: i.quantity,
        net: i.net ?? (line ? lineNet(line, i.quantity) : i.unitPrice * i.quantity),
        cost: i.cost ?? (r.restocked && i.productId ? (line?.costAtSale ?? i.unitPrice) * i.quantity : 0),
      };
    });
    return {
      order: String(r.order),
      customer: r.customer ? String(r.customer) : null,
      createdAt: r.createdAt,
      walkIn: !!r.walkIn,
      refund: r.totalRefundAmount || 0,
      profitLost: items.reduce((n, i) => n + i.net - i.cost, 0),
      items,
    };
  });
}
