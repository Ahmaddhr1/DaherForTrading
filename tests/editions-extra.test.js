// Sizes report, serials received with a purchase, delivery scheduling, and
// the "complete the look" / documents fields.
import { describe, it, expect, afterEach } from "vitest";
import mongoose from "mongoose";
import { call, loginAs } from "./helpers";
import { makeCustomer, makeCompany, makeProduct } from "./fixtures";
import Product from "@/core/products/models/Products";
import { sanitizeProductExtra } from "@/modules/server";
import { POST as createStyle } from "@/app/api/modules/styles/route";
import { GET as report } from "@/app/api/modules/styles/report/route";
import { GET as styleSales } from "@/app/api/modules/styles/[id]/sales/route";
import { POST as createOrder } from "@/app/api/orders/[id]/route";
import { POST as createReturn } from "@/app/api/orders/[id]/returns/route";
import { POST as addUnits } from "@/app/api/modules/serials/route";
import { GET as lookup } from "@/app/api/modules/serials/lookup/route";
import { POST as recordPurchase } from "@/app/api/companies/[id]/purchases/route";
import { PATCH as setDelivery } from "@/app/api/orders/[id]/delivery/route";
import { GET as deliveries } from "@/app/api/orders/deliveries/route";

afterEach(() => {
  delete process.env.INVENTO_EDITION;
});

describe("sizes report", () => {
  it("counts units sold per size across styles, minus returns, with stock and sell-through", async () => {
    process.env.INVENTO_EDITION = "clothing";
    loginAs("owner");
    const style = (
      await call(createStyle, {
        body: { name: "Report Tee", price: 10, initialPrice: 4, options: [{ list: "size", values: ["S", "M"] }], variants: { S: { quantity: 10 }, M: { quantity: 10 } } },
      })
    ).body.group;
    const gid = new mongoose.Types.ObjectId(style._id);
    const s = await Product.findOne({ "extra.variant.group": gid, name: "Report Tee · S" });
    const m = await Product.findOne({ "extra.variant.group": gid, name: "Report Tee · M" });
    await Product.updateMany({ _id: { $in: [s._id, m._id] } }, { $set: { quantity: 10 } }); // stocked by a purchase
    const customer = await makeCustomer();
    const order = (await call(createOrder, { params: { id: customer._id }, body: { products: [{ productId: s._id, price: 10, quantity: 6 }, { productId: m._id, price: 10, quantity: 2 }] } })).body.order;
    await call(createReturn, { params: { id: order._id }, body: { items: [{ productId: s._id, quantity: 1 }], restocked: true } });

    const res = await call(report, { query: { list: "size" } });
    expect(res.status).toBe(200);
    const rowS = res.body.rows.find((r) => r.value === "S");
    const rowM = res.body.rows.find((r) => r.value === "M");
    expect(rowS).toMatchObject({ sold: 5, stock: 5, sellThrough: 50 });
    expect(rowM).toMatchObject({ sold: 2, stock: 8, sellThrough: 20 });
    expect(res.body.rows.map((r) => r.value).indexOf("S")).toBeLessThan(res.body.rows.map((r) => r.value).indexOf("M"));

    const per = await call(styleSales, { params: { id: style._id } });
    expect(per.body.sold[String(s._id)]).toBe(5);

    loginAs("employee");
    expect((await call(report, { query: { list: "size" } })).status).toBe(403);
  });
});

describe("serials received with a purchase", () => {
  it("are checked first (dry run), then saved with the supplier and the purchase", async () => {
    process.env.INVENTO_EDITION = "electronics";
    const phone = await makeProduct({ name: "Phone P", quantity: 0, extra: { serials: { track: true } } });
    const company = await makeCompany();
    loginAs("owner");
    const dry = await call(addUnits, { body: { productId: phone._id, serials: "P-1\nP-2", dryRun: true } });
    expect(dry.status).toBe(200);
    expect((await call(lookup, { query: { serial: "P-1" } })).status).toBe(404); // nothing saved yet
    const purchase = (await call(recordPurchase, { params: { id: company._id }, body: { productId: phone._id, unitPrice: 100, quantity: 2, paid: true } })).body.purchase;
    await call(addUnits, { body: { productId: phone._id, serials: "P-1\nP-2", supplier: company._id, purchase: purchase._id } });
    const unit = (await call(lookup, { query: { serial: "P-2" } })).body.unit;
    expect(unit.supplier.name).toBe(company.name);
    expect(String(unit.purchase)).toBe(String(purchase._id));
    const again = await call(addUnits, { body: { productId: phone._id, serials: "P-2", dryRun: true } });
    expect(again.status).toBe(400);
  });
});

describe("delivery scheduling", () => {
  it("stores day, time and address, starts the delivery flow, and lists it by day", async () => {
    const product = await makeProduct({ quantity: 5 });
    const customer = await makeCustomer();
    loginAs("owner");
    const order = (await call(createOrder, { params: { id: customer._id }, body: { products: [{ productId: product._id, price: 10, quantity: 1 }] } })).body.order;
    const day = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    const res = await call(setDelivery, { method: "PATCH", params: { id: order._id }, body: { deliveryDate: day, deliverySlot: "Morning (9 - 12)", deliveryAddress: "Main St, 3rd floor" } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ deliveryStatus: "preparing", deliverySlot: "Morning (9 - 12)", deliveryAddress: "Main St, 3rd floor" });
    expect(res.body.deliveryDate.slice(0, 10)).toBe(day);
    expect((await call(setDelivery, { method: "PATCH", params: { id: order._id }, body: { deliveryDate: "nope" } })).status).toBe(400);

    const list = await call(deliveries, { query: { from: new Date().toISOString().slice(0, 10) } });
    expect(list.body.orders.map((o) => String(o._id))).toContain(String(order._id));

    loginAs("employee");
    expect((await call(setDelivery, { method: "PATCH", params: { id: order._id }, body: { deliverySlot: "x" } })).status).toBe(403);
  });
});

describe("related products and documents fields", () => {
  it("keep only valid product ids and https documents", () => {
    process.env.INVENTO_EDITION = "furniture";
    const out = sanitizeProductExtra({
      catalog: { related: ["64b000000000000000000001", "nope", "64b000000000000000000001"], compareAtPrice: "120" },
      furniture: { documents: [{ name: "Assembly", url: "https://utfs.io/f/a.pdf" }, { name: "Bad", url: "javascript:alert(1)" }, { url: "https://x/y.pdf" }] },
    });
    expect(out.catalog).toEqual({ related: ["64b000000000000000000001"], compareAtPrice: 120 });
    expect(out.furniture).toEqual({ documents: [{ name: "Assembly", url: "https://utfs.io/f/a.pdf" }] });
  });
});
