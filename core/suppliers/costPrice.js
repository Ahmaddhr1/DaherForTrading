// A product's cost price is the average of what its stock cost: 10 bought at
// $5 then 10 at $7 cost $6 each. Supplier discounts are included; tax isn't
// (sales are counted before tax too).
import Product from "@/core/products/models/Products";
import Purchase from "@/core/suppliers/models/Purchase";

const round4 = (n) => Math.round(n * 1e4) / 1e4;
const same = (a, b) => Math.abs((a ?? 0) - (b ?? 0)) < 1e-6;

export const unitCostOf = (afterDiscount, quantity) => round4(afterDiscount / quantity);

// With nothing in stock, or no cost on file, the new delivery sets the cost.
export function averageCost(stock, cost, quantity, unitCost) {
  if (!(stock > 0) || !(cost > 0)) return unitCost;
  return round4((stock * cost + quantity * unitCost) / (stock + quantity));
}

// Adds a delivery to stock and to the average, in one step. Starts over if
// the stock or the cost changes at that same moment (a sale, a correction).
export async function receiveStock(productId, { quantity, unitCost, unitPrice }) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const p = await Product.findById(productId).select("name quantity initialPrice price").lean();
    if (!p) return null;
    const costAfter = averageCost(p.quantity, p.initialPrice, quantity, unitCost);
    const set = { initialPrice: costAfter, lastPurchasePrice: unitPrice };
    if (p.price != null) set.profit = round4(p.price - costAfter);
    const res = await Product.updateOne(
      { _id: p._id, quantity: p.quantity ?? null, initialPrice: p.initialPrice ?? null },
      { $inc: { quantity }, $set: set }
    );
    if (res.modifiedCount) return { product: p, stockBefore: p.quantity || 0, costBefore: p.initialPrice ?? null, costAfter };
  }
  throw new Error("This product is being changed right now - try again");
}

// A cancelled purchase never happened: the cost goes back to what it would
// have been without it, recounting the deliveries that came after. A cost
// someone typed in by hand since then is left alone.
export async function undoCost(purchase) {
  const product = await Product.findById(purchase.product).select("initialPrice price").lean();
  if (!product) return;
  const others = { product: purchase.product, _id: { $ne: purchase._id }, cancelled: { $ne: true } };
  const latest = await Purchase.findOne(others).sort({ createdAt: -1 }).select("unitPrice createdAt").lean();
  let from = purchase.costAfter;
  let cost = purchase.costBefore;

  if (from == null) {
    // Bought before costs were averaged: the last price bought at was the cost.
    from = purchase.unitPrice;
    cost = latest && latest.createdAt < purchase.createdAt ? latest.unitPrice : null;
  } else {
    const later = await Purchase.find({ ...others, costAfter: { $ne: null }, createdAt: { $gt: purchase.createdAt } }).sort({ createdAt: 1 });
    for (const p of later) {
      if (!same(p.costBefore, from)) return; // typed in by hand in between
      from = p.costAfter;
      p.stockBefore = Math.max(0, (p.stockBefore || 0) - purchase.quantity);
      p.costBefore = cost;
      p.costAfter = averageCost(p.stockBefore, cost, p.quantity, p.unitCost);
      cost = p.costAfter;
      await Purchase.updateOne({ _id: p._id }, { $set: { stockBefore: p.stockBefore, costBefore: p.costBefore, costAfter: p.costAfter } }, { timestamps: false });
    }
  }
  const set = latest ? { lastPurchasePrice: latest.unitPrice } : {};
  if (cost != null && same(product.initialPrice, from)) {
    set.initialPrice = cost;
    if (product.price != null) set.profit = round4(product.price - cost);
  }
  if (Object.keys(set).length) await Product.updateOne({ _id: product._id }, { $set: set });
}
