// Online store: nothing is public until published; the catalog applies
// sales, hides what's hidden and shows the right badges; orders arrive as
// drafts at store prices and can be finalized as paid walk-in sales.
import { describe, it, expect, afterEach } from "vitest";
import { call, loginAs } from "./helpers";
import { makeProduct } from "./fixtures";
import Order from "@/core/orders/models/Orders";
import Product from "@/core/products/models/Products";
import { dailyClosing } from "@/core/reports/dailyClosing";
import { GET as catalog } from "@/app/api/public/store/route";
import { POST as placeOrder } from "@/app/api/public/store/orders/route";
import { GET as getSettings, PUT as saveSettings } from "@/app/api/modules/store/route";
import { PUT as finalize } from "@/app/api/orders/[id]/finalize/route";

afterEach(() => {
  delete process.env.STORE_KEY;
});
const today = () => {
  const a = new Date();
  a.setHours(0, 0, 0, 0);
  const b = new Date(a);
  b.setHours(23, 59, 59, 999);
  return [a, b];
};

describe("online store", () => {
  it("stays private until published, and only owners/settings managers can change it", async () => {
    loginAs(null);
    expect((await call(catalog)).status).toBe(404);
    loginAs("employee");
    expect((await call(saveSettings, { method: "PUT", body: { published: true } })).status).toBe(403);
    loginAs("owner");
    const res = await call(saveSettings, { method: "PUT", body: { published: true, name: "Daher Home", storeUrl: "https://shop.example.com/" } });
    expect(res.status).toBe(200);
    expect(res.body.settings).toMatchObject({ published: true, name: "Daher Home", storeUrl: "https://shop.example.com" });
    expect((await call(saveSettings, { method: "PUT", body: { accent: "red" } })).status).toBe(400);
    expect((await call(getSettings)).body.settings.sections.length).toBeGreaterThan(3);
  });

  it("catalog: sale prices, hidden products, badges, and a key when STORE_KEY is set", async () => {
    const chair = await makeProduct({ name: "Chair", price: 100, initialPrice: 60, quantity: 2, lowStockThreshold: 3 });
    const lamp = await makeProduct({ name: "Lamp", price: 40, initialPrice: 20, quantity: 0 });
    const secret = await makeProduct({ name: "Secret", price: 10, quantity: 5 });
    loginAs("owner");
    await call(saveSettings, {
      method: "PUT",
      body: { published: true, hiddenIds: [secret._id], sales: [{ name: "Spring", target: "products", ids: [chair._id], kind: "percent", value: 25 }], newDays: 30 },
    });
    loginAs(null);
    const { status, body } = await call(catalog);
    expect(status).toBe(200);
    const byName = (n) => body.products.find((p) => p.name === n);
    expect(byName("Secret")).toBeUndefined();
    expect(byName("Chair")).toMatchObject({ price: 75, compareAt: 100, onSale: true, stockLeft: 2, inStock: true });
    expect(byName("Chair").badges).toEqual(expect.arrayContaining(["sale", "new", "lowStock"]));
    expect(byName("Lamp")).toMatchObject({ inStock: false });
    expect(byName("Lamp").badges).toContain("soldOut");
    expect(byName("Chair").initialPrice).toBeUndefined(); // costs never leave the app
    expect(JSON.stringify(body)).not.toMatch(/initialPrice|profit/);

    process.env.STORE_KEY = "s3cret";
    expect((await call(catalog)).status).toBe(401);
  });

  it("orders arrive as drafts at store prices, refuse sold-out items, and can be finalized as paid", async () => {
    const sofa = await makeProduct({ name: "Sofa", price: 500, initialPrice: 300, quantity: 3 });
    loginAs("owner");
    await call(saveSettings, { method: "PUT", body: { published: true, hiddenIds: [], sales: [{ name: "All", target: "all", kind: "amount", value: 50 }], checkout: { enabled: true, deliveryFee: 10 } } });
    loginAs(null);
    const tooMany = await call(placeOrder, { body: { customer: { name: "Maya", phone: "+961 70 123 456" }, items: [{ productId: sofa._id, quantity: 4 }] } });
    expect(tooMany.status).toBe(400);
    expect((await call(placeOrder, { body: { customer: { name: "M", phone: "x" }, items: [{ productId: sofa._id, quantity: 1 }] } })).status).toBe(400);

    const ok = await call(placeOrder, { body: { customer: { name: "Maya", phone: "+961 70 123 456", address: "Jounieh", notes: "Call first" }, items: [{ productId: sofa._id, quantity: 2, price: 1 }] } });
    expect(ok.status).toBe(201);
    expect(ok.body.order.total).toBe(910); // 2 x (500 - 50) + delivery 10 - the browser's price is ignored
    const draft = await Order.findOne({ source: "store" }).sort({ createdAt: -1 });
    expect(draft).toMatchObject({ status: "draft", customerNameText: "Maya", contactPhone: "+961 70 123 456", contactAddress: "Jounieh", deliveryAddress: "Jounieh" });
    expect((await Product.findById(sofa._id)).quantity).toBe(3); // stock moves only when finalized...
    loginAs(null);
    const held = (await call(catalog)).body.products.find((p) => p.name === "Sofa");
    expect(held.inStock).toBe(true); // ...but the store holds the 2 ordered: only 1 left to sell
    const second = await call(placeOrder, { body: { customer: { name: "Rami", phone: "70 999 888" }, items: [{ productId: sofa._id, quantity: 2 }] } });
    expect(second.status).toBe(400);
    expect(second.body.error).toMatch(/Only 1 left/);

    const before = await dailyClosing(...today());
    loginAs("owner");
    expect((await call(finalize, { method: "PUT", params: { id: draft._id }, body: {} })).status).toBe(400); // needs a customer...
    const paid = await call(finalize, { method: "PUT", params: { id: draft._id }, body: { asWalkIn: true } }); // ...or paid as walk-in
    expect(paid.status).toBe(200);
    expect(await Order.findById(draft._id)).toMatchObject({ status: "paid", walkIn: true, amountpaid: 910, remainingBalance: 0 });
    expect((await Product.findById(sofa._id)).quantity).toBe(1);
    const after = await dailyClosing(...today());
    expect(after.collected - before.collected).toBe(910);
  });

  it("the last piece can only be ordered once; finalizing from the order's phone links or creates the customer", async () => {
    const vase = await makeProduct({ name: "Vase", price: 30, initialPrice: 10, quantity: 1 });
    loginAs("owner");
    await call(saveSettings, { method: "PUT", body: { published: true, hiddenIds: [], sales: [], checkout: { enabled: true, deliveryFee: 0 } } });
    loginAs(null);
    expect((await call(placeOrder, { body: { customer: { name: "Lina Haddad", phone: "03 123 456" }, items: [{ productId: vase._id, quantity: 1 }] } })).status).toBe(201);
    const late = await call(placeOrder, { body: { customer: { name: "Omar", phone: "71 222 333" }, items: [{ productId: vase._id, quantity: 1 }] } });
    expect(late.status).toBe(400);
    expect(late.body.error).toMatch(/sold out/);
    expect((await call(catalog)).body.products.find((p) => p.name === "Vase").inStock).toBe(false);

    const draft = await Order.findOne({ customerNameText: "Lina Haddad" });
    loginAs("owner");
    const res = await call(finalize, { method: "PUT", params: { id: draft._id }, body: { customerFromContact: true } });
    expect(res.status).toBe(200);
    const done = await Order.findById(draft._id).populate("customer");
    expect(done.status).toBe("pending");
    expect(done.customer).toMatchObject({ fullName: "Lina Haddad", phoneNumber: 3123456, debt: 30 });
    expect((await Product.findById(vase._id)).quantity).toBe(0);
  });
});
