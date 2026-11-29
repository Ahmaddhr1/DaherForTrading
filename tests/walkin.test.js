// Quick Sale (walk-in): no customer, paid when made, stock goes down, the
// daily closing counts it as cash, and a return refunds cash.
import { describe, it, expect, afterEach } from "vitest";
import { call, loginAs } from "./helpers";
import { makeProduct } from "./fixtures";
import Product from "@/core/products/models/Products";
import Order from "@/core/orders/models/Orders";
import { dailyClosing } from "@/core/reports/dailyClosing";
import { POST as walkIn } from "@/app/api/orders/walk-in/route";
import { PUT as saveBusiness } from "@/app/api/settings/business/route";
import { POST as createReturn } from "@/app/api/orders/[id]/returns/route";
import { POST as addUnits, GET as listUnits } from "@/app/api/modules/serials/route";
import { GET as lookup } from "@/app/api/modules/serials/lookup/route";

const today = () => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setHours(23, 59, 59, 999);
  return [start, end];
};

afterEach(() => {
  delete process.env.INVENTO_EDITION;
});

describe("quick sale", () => {
  it("takes a discount agreed at the counter: the lower total is paid in full, nothing is owed", async () => {
    const a = await makeProduct({ quantity: 10, price: 30, initialPrice: 18 });
    const b = await makeProduct({ quantity: 10, price: 20, initialPrice: 12 });
    loginAs("employee", { canCreateOrders: true });
    const res = await call(walkIn, { body: { products: [{ productId: a._id, quantity: 1 }, { productId: b._id, quantity: 1 }], discount: 10 } });
    expect(res.status).toBe(201);
    const order = await Order.findById(res.body.order._id);
    expect(order).toMatchObject({ status: "paid", total: 40, amountpaid: 40, remainingBalance: 0, discountTotal: 10 });
    // the discount comes out of the profit: (30-18) + (20-12) - 10
    expect(order.profit).toBe(10);
    expect(order.products.map((l) => l.discount)).toEqual([6, 4]);
  });

  it("the owner caps the counter discount for employees; the owner is never limited", async () => {
    const a = await makeProduct({ quantity: 20, price: 100, initialPrice: 50 });
    loginAs("owner");
    expect((await call(saveBusiness, { method: "PUT", body: { maxCounterDiscount: 150, maxCounterDiscountKind: "percent" } })).status).toBe(400);
    expect((await call(saveBusiness, { method: "PUT", body: { maxCounterDiscount: 10, maxCounterDiscountKind: "percent" } })).status).toBe(200);

    loginAs("employee", { canCreateOrders: true });
    const over = await call(walkIn, { body: { products: [{ productId: a._id, quantity: 2 }], discount: 25 } });
    expect(over.status).toBe(403);
    expect(over.body.message).toBe("The most you can take off this sale is $20.00");
    const ok = await call(walkIn, { body: { products: [{ productId: a._id, quantity: 2 }], discount: 20 } });
    expect(ok.status).toBe(201);
    expect((await Order.findById(ok.body.order._id)).total).toBe(180);

    loginAs("owner");
    expect((await call(walkIn, { body: { products: [{ productId: a._id, quantity: 1 }], discount: 60 } })).status).toBe(201);

    await call(saveBusiness, { method: "PUT", body: { maxCounterDiscount: 0, maxCounterDiscountKind: "amount" } });
    loginAs("employee", { canCreateOrders: true });
    const none = await call(walkIn, { body: { products: [{ productId: a._id, quantity: 1 }], discount: 1 } });
    expect(none.status).toBe(403);
    expect(none.body.message).toBe("You can't give discounts at the counter");

    loginAs("owner");
    await call(saveBusiness, { method: "PUT", body: { maxCounterDiscount: null } });
  });

  it("never discounts below zero", async () => {
    const a = await makeProduct({ quantity: 5, price: 15, initialPrice: 5 });
    loginAs("employee", { canCreateOrders: true });
    const res = await call(walkIn, { body: { products: [{ productId: a._id, quantity: 1 }], discount: 100 } });
    expect(res.status).toBe(201);
    const order = await Order.findById(res.body.order._id);
    expect(order).toMatchObject({ total: 0, amountpaid: 0, remainingBalance: 0, discountTotal: 15 });
  });

  it("records a paid sale with no customer and takes the stock", async () => {
    const a = await makeProduct({ quantity: 10, price: 12, initialPrice: 7 });
    const b = await makeProduct({ quantity: 3, price: 5, initialPrice: 2 });
    const before = await dailyClosing(...today());
    loginAs("employee", { canCreateOrders: true });
    const res = await call(walkIn, { body: { products: [{ productId: a._id, quantity: 2 }, { productId: b._id, quantity: 1 }], customerName: "Walk-in Sara" } });
    expect(res.status).toBe(201);
    const order = await Order.findById(res.body.order._id);
    expect(order).toMatchObject({ walkIn: true, status: "paid", total: 29, amountpaid: 29, remainingBalance: 0, customerNameText: "Walk-in Sara" });
    expect(order.customer).toBeNull();
    expect((await Product.findById(a._id)).quantity).toBe(8);
    expect((await Product.findById(b._id)).quantity).toBe(2);

    const after = await dailyClosing(...today());
    expect(after.collected - before.collected).toBe(29);
    expect(after.walkIn.total - before.walkIn.total).toBe(29);

    // a return refunds cash and lowers today's collected money
    loginAs("owner");
    const ret = await call(createReturn, { params: { id: order._id }, body: { items: [{ productId: a._id, quantity: 1 }], restocked: true } });
    expect(ret.status).toBeLessThan(300);
    expect((await Product.findById(a._id)).quantity).toBe(9);
    const afterReturn = await dailyClosing(...today());
    expect(afterReturn.collected - before.collected).toBe(17);
  });

  it("refuses more than the stock, an empty cart, and users without order rights", async () => {
    const p = await makeProduct({ quantity: 1, price: 10 });
    loginAs("owner");
    const tooMany = await call(walkIn, { body: { products: [{ productId: p._id, quantity: 2 }] } });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.message).toMatch(/Insufficient stock/);
    expect((await call(walkIn, { body: { products: [] } })).status).toBe(400);
    loginAs("employee");
    expect((await call(walkIn, { body: { products: [{ productId: p._id, quantity: 1 }] } })).status).toBe(403);
  });

  it("electronics: the IMEI scanned at the till is linked to the sale", async () => {
    process.env.INVENTO_EDITION = "electronics";
    const phone = await makeProduct({ name: "Phone W", quantity: 2, price: 300, initialPrice: 250, extra: { electronics: { warrantyMonths: 6 }, serials: { track: true } } });
    loginAs("owner");
    await call(addUnits, { body: { productId: phone._id, serials: "W-1\nW-2" } });
    const units = (await call(listUnits, { query: { productId: phone._id } })).body.units;
    const w1 = units.find((u) => u.serial === "W-1");

    const tooMany = await call(walkIn, { body: { products: [{ productId: phone._id, quantity: 1 }], serials: [{ productId: phone._id, unitIds: units.map((u) => u._id) }] } });
    expect(tooMany.status).toBe(400);
    expect(await Order.countDocuments({ walkIn: true, "products.productId": phone._id })).toBe(0); // nothing saved

    const ok = await call(walkIn, { body: { products: [{ productId: phone._id, quantity: 1 }], serials: [{ productId: phone._id, unitIds: [w1._id] }] } });
    expect(ok.status).toBe(201);
    const unit = (await call(lookup, { query: { serial: "W-1" } })).body.unit;
    expect(unit).toMatchObject({ status: "sold", warrantyMonths: 6 });
    expect(String(unit.order)).toBe(String(ok.body.order._id));
  });
});
