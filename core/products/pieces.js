// Selling a box by the piece. Stock, prices and order lines all stay per BOX;
// a piece is just a fraction of a box (4 pieces of a 24-piece box = 1/6 box).
// Plain, dependency-free helpers so both the server and the UI can use them.

// Smallest stock difference that counts (floating point noise is below this).
export const STOCK_EPS = 1e-6;

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Split a (possibly fractional) box quantity into whole boxes + loose pieces.
export function splitStock(quantity, piecesPerBox) {
  const q = Number(quantity) || 0;
  const ppb = Number(piecesPerBox) || 0;
  if (ppb < 1) return { boxes: q, pieces: 0 };
  let boxes = Math.floor(q + STOCK_EPS);
  let pieces = Math.round((q - boxes) * ppb);
  if (pieces >= ppb) {
    boxes += 1;
    pieces = 0;
  }
  return { boxes, pieces };
}

// "66 box + 20 pcs" for a product that is sold by the piece, else "66 box".
export function formatStock(quantity, piecesPerBox, unit = "pcs", pieceWord = "pcs", join = "+") {
  const { boxes, pieces } = splitStock(quantity, piecesPerBox);
  if (!pieces) return `${boxes} ${unit}`;
  return boxes > 0 ? `${boxes} ${unit} ${join} ${pieces} ${pieceWord}` : `${pieces} ${pieceWord}`;
}

// How many BOXES an order/cart row stands for: `unit: "piece"` rows count pieces.
export function boxQty(row, piecesPerBox) {
  const n = Number(row?.quantity) || 0;
  const ppb = Number(piecesPerBox ?? row?.piecesPerBox) || 0;
  return row?.unit === "piece" && ppb >= 1 ? n / ppb : n;
}
