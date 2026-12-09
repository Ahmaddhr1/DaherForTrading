// Server side of "sell by the piece": an order line may carry `soldPieces`
// (a whole number of pieces of a product that has piecesPerBox set). The
// line's `quantity` is then derived from it as a fraction of a box, so stock,
// totals, profit and returns all keep working in boxes.
import Product from "@/core/products/models/Products";

// Pieces -> boxes for one submitted line. Returns { quantity, soldPieces, piecesPerBox }
// or null when the line is a normal whole-box line.
export function resolvePieces(item, product) {
  if (!product || item.soldPieces === undefined || item.soldPieces === null || item.soldPieces === "") return null;
  const pieces = Number(item.soldPieces);
  const ppb = Number(product.piecesPerBox) || 0;
  if (ppb < 1) {
    const e = new Error(`"${product.name}" isn't set up to be sold by the piece (no pieces per box).`);
    e.status = 400;
    throw e;
  }
  if (!Number.isInteger(pieces) || pieces < 1) {
    const e = new Error(`Pieces for "${product.name}" must be a whole number of 1 or more.`);
    e.status = 400;
    throw e;
  }
  return { quantity: pieces / ppb, soldPieces: pieces, piecesPerBox: ppb };
}

// Rewrites `quantity` (boxes) on every submitted piece line, before stock checks.
export async function applyPieceQuantities(items) {
  for (const item of items || []) {
    if (item.isCustom || !item.productId) continue;
    if (item.soldPieces === undefined || item.soldPieces === null || item.soldPieces === "") continue;
    const product = await Product.findById(item.productId).select("name piecesPerBox").lean();
    const r = resolvePieces(item, product);
    if (r) item.quantity = r.quantity;
  }
}

// Fractions of a box leave tiny floating point dust in stock (e.g. 0.99999999).
export async function roundStock(productIds) {
  const ids = [...new Set((productIds || []).filter(Boolean).map(String))];
  if (!ids.length) return;
  await Product.updateMany({ _id: { $in: ids } }, [
    { $set: { quantity: { $round: ["$quantity", 6] }, nbOfOrders: { $round: ["$nbOfOrders", 4] } } },
  ]);
}

export const hasPieceLines = (lines) => (lines || []).some((l) => l && l.soldPieces);
