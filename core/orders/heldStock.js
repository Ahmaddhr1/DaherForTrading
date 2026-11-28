import mongoose from "mongoose";
import Order from "./models/Orders";

// Stock held by online-store orders that are still drafts. A draft doesn't
// take stock (that happens when it's finalized), so these units are still
// counted in Product.quantity - but they're promised to an online buyer.
// The store treats them as gone; the dashboard shows them as "held online"
// and warns before they're sold in the shop. Finalizing the draft takes the
// stock for real; deleting it frees the units.
export async function heldStock(productIds) {
  const match = { source: "store", status: "draft" };
  const ids = (productIds || []).filter((id) => mongoose.isValidObjectId(id)).map((id) => new mongoose.Types.ObjectId(String(id)));
  const rows = await Order.aggregate([
    { $match: match },
    { $unwind: "$products" },
    { $match: { "products.productId": productIds ? { $in: ids } : { $ne: null }, "products.isCustom": { $ne: true } } },
    { $group: { _id: "$products.productId", qty: { $sum: "$products.quantity" } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.qty]));
}

// Products (documents or plain objects) with a `held` number added.
export async function withHeld(products) {
  const list = products.map((p) => (typeof p?.toObject === "function" ? p.toObject() : p));
  if (!list.length) return list;
  const held = await heldStock(list.map((p) => p._id));
  return list.map((p) => ({ ...p, held: held.get(String(p._id)) || 0 }));
}
