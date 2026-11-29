// Product picker search on the order / purchase forms: a few matches at a
// time, best first; also by ids, by style and by barcode.
import { describe, it, expect, afterEach } from "vitest";
import mongoose from "mongoose";
import { call, loginAs } from "./helpers";
import { makeProduct } from "./fixtures";
import Product from "@/core/products/models/Products";
import { GET as search } from "@/app/api/products/search/route";

describe("product search (pickers)", () => {
  afterEach(() => delete process.env.INVENTO_EDITION);
  it("finds by name words, brand and barcode, best matches first, limited", async () => {
    process.env.INVENTO_EDITION = "clothing"; // brands are a catalog field
    const jacket = await makeProduct({ name: "Denim Jacket", price: 80, barcode: "290000000101", extra: { catalog: { brand: "Northline" } } });
    await makeProduct({ name: "Jacket Liner", price: 20 });
    await makeProduct({ name: "Blue Denim Shirt", price: 30 });
    for (let i = 0; i < 25; i++) await makeProduct({ name: `Filler Item ${i}`, price: 10 });
    loginAs("owner");
    const q = async (query) => (await call(search, { query })).body.products.map((p) => p.name);

    expect(await q({ q: "jacket" })).toEqual(["Jacket Liner", "Denim Jacket"]); // name starting with it first
    expect(await q({ q: "denim jack" })).toEqual(["Denim Jacket"]); // every word must match
    expect(await q({ q: "northline" })).toEqual(["Denim Jacket"]); // brand
    expect(await q({ barcode: "290000000101" })).toEqual(["Denim Jacket"]);
    expect((await q({ q: "filler" })).length).toBe(20); // 20 at a time
    expect((await q({ q: "filler", limit: 100 })).length).toBe(25); // all 25 (cap is 60)
    expect(await q({ ids: `${jacket._id},nonsense` })).toEqual(["Denim Jacket"]);
    expect((await call(search, { query: { q: "jacket" } })).body.products[0]).toHaveProperty("held", 0);
  });

  it("returns every size/color of a style", async () => {
    const group = new mongoose.Types.ObjectId();
    for (const size of ["S", "M", "L"]) {
      const p = await makeProduct({ name: `Tee · ${size}` });
      await Product.updateOne({ _id: p._id }, { $set: { "extra.variant": { group, options: [{ list: "size", name: "Size", value: size }] } } });
    }
    loginAs("owner");
    const { body } = await call(search, { query: { group: String(group) } });
    expect(body.products.map((p) => p.name).sort()).toEqual(["Tee · L", "Tee · M", "Tee · S"]);
  });
});
