// Brands: a page like Categories. Renaming or deleting a brand keeps every
// product and style in step.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { call, loginAs } from "./helpers";
import Product from "@/core/products/models/Products";
import Category from "@/core/products/models/Category";
import ProductGroup from "@/modules/variants/models/ProductGroup";
import ActivityLog from "@/core/audit/models/ActivityLog";
import { GET, POST, PUT, DELETE } from "@/app/api/modules/brands/route";
import { generateBackupPayload } from "@/core/platform/backup";
import { POST as restore } from "@/app/api/settings/restore/route";
import OptionList from "@/modules/lists/models/OptionList";
import { GET as getLists } from "@/app/api/modules/lists/route";

beforeAll(() => {
  process.env.INVENTO_EDITION = "electronics";
});
afterAll(() => {
  delete process.env.INVENTO_EDITION;
});

const product = (name, brand, category) => Product.create({ name, price: 100, initialPrice: 60, quantity: 3, category, extra: { catalog: { brand, summary: "Good" } } });
const listed = async () => (await call(getLists)).body.lists.find((l) => l.key === "brands").values.map((v) => v.value);

describe("brands", () => {
  it("lists brands with their product count, and one brand with its products and categories", async () => {
    loginAs("owner");
    expect((await call(POST, { body: { name: " Samsung " } })).status).toBe(201);
    expect((await call(POST, { body: { name: "samsung" } })).status).toBe(409);
    expect((await call(POST, { body: { name: " " } })).status).toBe(400);
    const phones = await Category.create({ name: "Phones" });
    await product("Galaxy S25", "Samsung", phones._id);
    await product("Pixel 9", "Google", phones._id); // on a product, never added to the list
    const { body } = await call(GET);
    expect(body.brands).toEqual([{ name: "Google", hidden: false, count: 1 }, { name: "Samsung", hidden: false, count: 1 }]);
    expect((await call(GET, { query: { search: "sam" } })).body.total).toBe(1);
    const one = (await call(GET, { query: { name: "Samsung" } })).body;
    expect(one).toMatchObject({ name: "Samsung", count: 1, totalPages: 1 });
    expect(one.products[0]).toMatchObject({ name: "Galaxy S25", category: { name: "Phones" } });
    expect((await call(GET, { query: { name: "Nokia" } })).status).toBe(404);
  });

  it("renaming updates the list, products and styles; deleting keeps the products", async () => {
    loginAs("owner");
    await call(POST, { body: { name: "Appel" } });
    await call(POST, { body: { name: "Sony" } });
    const phone = await product("iPhone", "Appel");
    const style = await ProductGroup.create({ name: "iPhone 16", extra: { catalog: { brand: "Appel" } } });
    expect((await call(PUT, { method: "PUT", body: { name: "Appel", newName: "sony" } })).status).toBe(409);
    expect((await call(PUT, { method: "PUT", body: { name: "Appel", newName: "Apple" } })).body).toMatchObject({ name: "Apple", count: 1 });
    expect(await listed()).toEqual(["Samsung", "Apple", "Sony"]);
    expect((await Product.findById(phone._id)).extra.catalog).toEqual({ brand: "Apple", summary: "Good" });
    expect((await ProductGroup.findById(style._id)).extra.catalog.brand).toBe("Apple");

    expect((await call(DELETE, { method: "DELETE", query: { name: "Apple" } })).status).toBe(200);
    expect(await listed()).toEqual(["Samsung", "Sony"]);
    expect((await Product.findById(phone._id)).extra.catalog).toEqual({ summary: "Good" });
    expect((await ActivityLog.find({ entityType: "Brand", entityLabel: "Apple" })).map((a) => a.action).sort()).toEqual(["brand.delete", "brand.edit"]);
  });

  it("are in the backup and come back after a restore", async () => {
    loginAs("owner");
    await call(POST, { body: { name: "Bosch" } }); // no products yet
    await product("Xperia 1", "Sony");
    const before = (await call(GET)).body.brands;
    const backup = JSON.parse((await generateBackupPayload()).json);
    await OptionList.deleteMany({});
    await Product.deleteMany({});
    expect((await call(restore, { body: backup })).status).toBeLessThan(300);
    expect((await call(GET)).body.brands).toEqual(before);
    expect(before.map((b) => b.name)).toEqual(expect.arrayContaining(["Bosch", "Sony"]));
  });

  it("follows the category permissions, and works in every edition unless the catalog is switched off", async () => {
    loginAs("employee");
    expect((await call(GET)).status).toBe(200);
    expect((await call(POST, { body: { name: "LG" } })).status).toBe(403);
    expect((await call(PUT, { method: "PUT", body: { name: "LG", newName: "L" } })).status).toBe(403);
    expect((await call(DELETE, { method: "DELETE", query: { name: "LG" } })).status).toBe(403);
    loginAs("employee", { canCreateCategories: true });
    expect((await call(POST, { body: { name: "LG" } })).status).toBe(201);
    process.env.INVENTO_EDITION = "base";
    expect((await call(GET)).status).toBe(200);
    process.env.INVENTO_MODULES = "-catalog";
    expect((await call(GET)).status).toBe(404);
    delete process.env.INVENTO_MODULES;
    process.env.INVENTO_EDITION = "electronics";
  });
});
