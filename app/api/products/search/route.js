import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDB } from "@/core/platform/connectDb";
import Product from "@/core/products/models/Products";
import { withHeld } from "@/core/orders/heldStock";

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Product picker on the order / purchase forms: a few matching products at
// a time instead of the whole catalog.
//   ?q=      words matched against the name, brand and barcode (every word
//            must match; names starting with the search come first). Empty:
//            the best sellers.
//   ?ids=    comma-separated ids (products already on a form)
//   ?group=  every size/color of a style (for the size/color buttons)
//   ?barcode= exact barcode (scanner)
//   ?category= only this category (with or without q)
//   ?limit=  up to 60 (default 20)
export async function GET(req) {
  await connectToDB();
  const sp = new URL(req.url).searchParams;
  const limit = Math.min(60, Math.max(1, parseInt(sp.get("limit"), 10) || 20));
  const category = sp.get("category");
  const inCategory = category && mongoose.isValidObjectId(category) ? { category: new mongoose.Types.ObjectId(category) } : {};
  const ids = (sp.get("ids") || "").split(",").filter((x) => mongoose.isValidObjectId(x));
  const group = sp.get("group");
  const barcode = (sp.get("barcode") || "").trim();
  const q = (sp.get("q") || "").trim().slice(0, 80);
  try {
    let products;
    if (ids.length) products = await Product.find({ _id: { $in: ids.slice(0, 100) } }).lean();
    else if (group && mongoose.isValidObjectId(group)) products = await Product.find({ "extra.variant.group": new mongoose.Types.ObjectId(group) }).lean();
    else if (barcode) products = await Product.find({ barcode }).limit(5).lean();
    else if (!q) products = await Product.find(inCategory).sort({ nbOfOrders: -1, createdAt: -1 }).limit(limit).lean();
    else {
      const words = q.split(/\s+/).filter(Boolean).slice(0, 6);
      const query = {
        ...inCategory,
        $and: words.map((w) => {
          const rx = new RegExp(esc(w), "i");
          return { $or: [{ name: rx }, { "extra.catalog.brand": rx }, { barcode: w }] };
        }),
      };
      const found = await Product.find(query).limit(Math.max(80, limit * 2)).lean();
      const ql = q.toLowerCase();
      const rank = (p) => {
        const n = String(p.name || "").toLowerCase();
        if (p.barcode === q) return 0;
        if (n === ql) return 1;
        if (n.startsWith(ql)) return 2;
        if (n.split(/\s+/).some((x) => x.startsWith(words[0].toLowerCase()))) return 3;
        return 4;
      };
      products = found.sort((a, b) => rank(a) - rank(b) || (b.nbOfOrders || 0) - (a.nbOfOrders || 0) || String(a.name).localeCompare(String(b.name))).slice(0, limit);
    }
    return NextResponse.json({ products: await withHeld(products) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ message: "Error searching products", error: error.message }, { status: 500 });
  }
}
