// Online store: nothing is public until published; the catalog applies
// sales, hides what's hidden and shows the right badges; orders arrive as
// drafts at store prices and can be finalized as paid walk-in sales.
import { describe, it, expect, afterEach, vi } from "vitest";
import { call, loginAs } from "./helpers";
import { makeProduct } from "./fixtures";
import Order from "@/core/orders/models/Orders";
import Product from "@/core/products/models/Products";
import { dailyClosing } from "@/core/reports/dailyClosing";
import { GET as catalog } from "@/app/api/public/store/route";
import { POST as placeOrder } from "@/app/api/public/store/orders/route";
import { GET as getSettings, PUT as saveSettings } from "@/app/api/modules/store/route";
import { PUT as finalize } from "@/app/api/orders/[id]/finalize/route";
import { GET as productById } from "@/app/api/products/[id]/route";
import { GET as allProducts } from "@/app/api/products/route";
import { GET as newOrders } from "@/app/api/modules/store/new-orders/route";
import { GET as menuOptions } from "@/app/api/modules/store/menu/route";
import { GET as shopPage } from "@/app/api/public/store/products/route";
import { GET as productPage } from "@/app/api/public/store/products/[id]/route";

// Every product the shop shows (all pages, sizes/colors unfolded).
async function shopProducts(query = {}) {
  const out = [];
  for (let page = 1; ; page++) {
    const { body } = await call(shopPage, { query: { limit: 48, page, ...query } });
    out.push(...body.items.flatMap((c) => c.variants));
    if (page >= body.pages) return out;
  }
}
import Admin from "@/core/platform/models/Admin";
import { notifyNewOrder } from "@/modules/store/notify";

// No real email in tests: record what would be sent.
const sent = vi.hoisted(() => []);
vi.mock("@/core/platform/mailer", () => ({ sendNewOrderEmail: async (msg) => sent.push(msg), sendOtpEmail: async () => {}, sendBackupEmail: async () => {} }));

afterEach(() => {
  delete process.env.STORE_KEY;
  delete process.env.INVENTO_EDITION;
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
    const products = await shopProducts();
    const byName = (n) => products.find((p) => p.name === n);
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
    const held = (await shopProducts()).find((p) => p.name === "Sofa");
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
    expect((await shopProducts()).find((p) => p.name === "Vase").inStock).toBe(false);

    const draft = await Order.findOne({ customerNameText: "Lina Haddad" });
    loginAs("owner");
    const res = await call(finalize, { method: "PUT", params: { id: draft._id }, body: { customerFromContact: true } });
    expect(res.status).toBe(200);
    const done = await Order.findById(draft._id).populate("customer");
    expect(done.status).toBe("pending");
    expect(done.customer).toMatchObject({ fullName: "Lina Haddad", phoneNumber: 3123456, debt: 30 });
    expect((await Product.findById(vase._id)).quantity).toBe(0);
  });

  it("order offers: free delivery and a discount once the order reaches the owner's totals", async () => {
    const lamp = await makeProduct({ name: "Offer Lamp", price: 60, initialPrice: 30, quantity: 20 });
    loginAs("owner");
    expect((await call(saveSettings, { method: "PUT", body: { offers: [{ minTotal: 100, kind: "none", freeDelivery: false }] } })).status).toBe(400);
    expect((await call(saveSettings, { method: "PUT", body: { offers: [{ minTotal: 100, kind: "percent", value: 150 }] } })).status).toBe(400);
    const saved = await call(saveSettings, {
      method: "PUT",
      body: { published: true, hiddenIds: [], sales: [], checkout: { enabled: true, deliveryFee: 5 }, offers: [{ minTotal: 200, kind: "percent", value: 10, freeDelivery: true }, { minTotal: 100, freeDelivery: true, kind: "none" }] },
    });
    expect(saved.status).toBe(200);
    loginAs(null);
    expect((await call(catalog)).body.site.offers).toEqual([
      { minTotal: 100, freeDelivery: true, kind: "none", value: 0 },
      { minTotal: 200, freeDelivery: true, kind: "percent", value: 10 },
    ]);
    const buy = async (name, qty) => {
      const r = await call(placeOrder, { body: { customer: { name, phone: "70 111 222" }, items: [{ productId: lamp._id, quantity: qty }] } });
      expect(r.status).toBe(201);
      return Order.findOne({ customerNameText: name });
    };
    // $60: below every offer - pays the $5 delivery
    expect((await buy("Below Offer", 1)).total).toBe(65);
    // $120: free delivery, no discount
    const mid = await buy("Free Delivery", 2);
    expect(mid).toMatchObject({ total: 120, discountTotal: 0 });
    expect(mid.products.some((l) => l.name === "Delivery")).toBe(false);
    // $240: 10% off and free delivery
    const big = await buy("Ten Off", 4);
    expect(big).toMatchObject({ total: 216, discountTotal: 24, profit: 120 - 24 });
    expect(big.notes).toContain("Offer: 10% off + free delivery (orders from $200)");
    loginAs("owner");
    await call(saveSettings, { method: "PUT", body: { offers: [], checkout: { deliveryFee: 0 } } });
  });

  it("the app shows held units, counts waiting online orders, and emails the owners", async () => {
    const rug = await makeProduct({ name: "Rug", price: 200, initialPrice: 90, quantity: 3 });
    await Admin.create({ adminname: "boss", password: "x".repeat(20), role: "owner", email: "boss@example.com" });
    await Admin.create({ adminname: "clerk", password: "x".repeat(20), role: "employee", email: "clerk@example.com" });
    loginAs("owner");
    await call(saveSettings, { method: "PUT", body: { published: true, hiddenIds: [], sales: [], checkout: { enabled: true, deliveryFee: 0 }, notify: { email: true, emails: "orders@example.com, BOSS@example.com" } } });
    expect((await call(saveSettings, { method: "PUT", body: { notify: { emails: "not-an-email" } } })).status).toBe(400);

    const before = (await call(newOrders)).body.count;
    loginAs(null);
    const ok = await call(placeOrder, { body: { customer: { name: "Nour", phone: "70 111 222", address: "Achrafieh" }, items: [{ productId: rug._id, quantity: 2 }] } });
    expect(ok.status).toBe(201);
    expect(ok.body.order.id).toBeUndefined(); // the store only gets the number and total

    loginAs("owner");
    expect((await call(productById, { params: { id: rug._id } })).body).toMatchObject({ quantity: 3, held: 2 });
    expect((await call(allProducts)).body.find((p) => p.name === "Rug").held).toBe(2);
    const waiting = (await call(newOrders)).body;
    expect(waiting.count).toBe(before + 1);
    expect(waiting.latest[0]).toMatchObject({ name: "Nour", total: 400 });

    sent.length = 0;
    const draft = await Order.findOne({ customerNameText: "Nour" });
    expect(await notifyNewOrder(draft._id, "https://shop-admin.example.com/")).toEqual({ sent: 2 });
    expect(sent[0].to).toBe("boss@example.com, orders@example.com"); // owners (not employees) + extra, no duplicates
    expect(sent[0]).toMatchObject({ name: "Nour", total: 400, link: `https://shop-admin.example.com/dashboard/orders/${draft._id}` });
    expect(sent[0].lines).toEqual([{ name: "Rug", quantity: 2, amount: 400 }]);

    await call(saveSettings, { method: "PUT", body: { notify: { email: false } } });
    expect(await notifyNewOrder(draft._id, "https://x")).toEqual({ sent: 0 });
  });

  it("clothing: departments and brands are listed like categories, counted per style, and filter the app's products list", async () => {
    process.env.INVENTO_EDITION = "clothing";
    const { ensureLists } = await import("@/modules/lists/service");
    await ensureLists(); // Women, Men, Kids... in the owner's order
    const g = new (await import("mongoose")).default.Types.ObjectId();
    const mk = async (name, department, brand, group) => {
      const p = await makeProduct({ name, price: 30, initialPrice: 10, quantity: 4, extra: { apparel: { department }, catalog: { brand } } });
      if (group) await Product.updateOne({ _id: p._id }, { $set: { "extra.variant": { group, options: [] } } }); // sizes of one style
      return p;
    };
    await mk("Dress · S", "Women", "Linea", g);
    await mk("Dress · M", "Women", "Linea", g); // same style: counts once
    await mk("Shirt", "Men", "Linea");
    await mk("Hoodie", "Men", "Northline");
    await mk("Romper", "Kids", "Northline");
    loginAs("owner");
    await call(saveSettings, { method: "PUT", body: { published: true, hiddenIds: [], sales: [] } });
    const settings = (await call(getSettings)).body.settings;
    expect(settings.sections.map((x) => x.type)).toEqual(expect.arrayContaining(["departments", "brands"]));

    loginAs(null);
    const { body } = await call(catalog);
    expect(body.departments.map((d) => [d.name, d.count])).toEqual([["Women", 1], ["Men", 2], ["Kids", 1]]); // the list's own order
    expect(body.brands.map((b) => [b.name, b.count])).toEqual([["Linea", 2], ["Northline", 2]]);
    expect((await shopProducts()).find((p) => p.name === "Shirt")).toMatchObject({ department: "Men", brand: "Linea" });

    // the shop, a page at a time: filters, search over names / brands /
    // departments / categories, and suggestions
    const shop = async (query) => (await call(shopPage, { query })).body;
    const men = await shop({ department: "Men" });
    expect(men.items.map((c) => c.product.title).sort()).toEqual(["Hoodie", "Shirt"]);
    const paged = await shop({ brand: "Linea", limit: 1, page: 2, sort: "asc" });
    expect(paged).toMatchObject({ total: 2, pages: 2, page: 2 }); // the dress's two sizes are one card
    expect(paged.items.map((c) => c.product.title)).toEqual(["Dress"]);
    expect((await shop({ q: "north" })).items.map((c) => c.product.title).sort()).toEqual(["Hoodie", "Romper"]); // brand
    expect((await shop({ q: "KIDS" })).items.map((c) => c.product.title)).toEqual(["Romper"]); // department
    expect((await shop({ q: "dre" })).items.map((c) => c.product.title)).toEqual(["Dress"]); // start of a word
    expect((await shop({ q: "dress linea" })).total).toBe(1); // every word must match
    expect((await shop({ q: "zzz" })).total).toBe(0);
    expect((await shop({ q: "linea" })).matches.brands.map((b) => b.name)).toEqual(["Linea"]);
    // the filters: only the brands of the chosen category, whatever brand is picked
    const other = String((await (await import("@/core/products/models/Category")).default.create({ name: "Shoes" }))._id);
    await Product.updateOne({ name: "Hoodie" }, { $set: { category: other } });
    expect((await shop({})).brandNames.sort()).toEqual(["Linea", "Northline"]);
    const shoes = await shop({ category: other });
    expect([shoes.total, shoes.brandNames]).toEqual([1, ["Northline"]]);
    const none = await shop({ category: other, brand: "Linea" });
    expect([none.total, none.brandNames]).toEqual([0, ["Northline"]]);
    expect(none.categoryIds).not.toContain(other); // Linea has no shoes...
    expect(none.allCategoryIds).toContain(other); // ...but the shop does
    await Product.updateOne({ name: "Hoodie" }, { $unset: { category: 1 } });
    expect(body.home.all.length).toBeGreaterThan(0);
    expect(body.products).toBeUndefined(); // the frame no longer carries every product
    // the menu: departments in the list's order, each with its brands
    expect(body.menu.map((e) => [e.type, e.name, e.count])).toEqual([["department", "Women", 1], ["department", "Men", 2], ["department", "Kids", 1]]);
    expect(body.menu[1].brands.map((b) => b.name)).toEqual(["Linea", "Northline"]);
    expect(body.menu.some((e) => e.models)).toBe(false); // brands, never product names

    loginAs("owner");
    const { GET: listProducts } = await import("@/app/api/products/get/route");
    const appMen = await call(listProducts, { query: { department: "Men" } });
    expect(appMen.body.products.map((p) => p.name).sort()).toEqual(["Hoodie", "Shirt"]);
    const north = await call(listProducts, { query: { brand: "Northline", department: "Kids" } });
    expect(north.body.products.map((p) => p.name)).toEqual(["Romper"]);
  });

  it("furniture: the menu lists rooms, and the shop filters by room; without rooms it lists no rooms", async () => {
    process.env.INVENTO_EDITION = "furniture";
    const { ensureLists } = await import("@/modules/lists/service");
    await ensureLists();
    const mk = (name, room) => makeProduct({ name, price: 100, initialPrice: 50, quantity: 2, extra: { furniture: { room } } });
    await mk("Bed", ["Bedroom"]);
    await mk("Sofa", ["Living room"]);
    await mk("Lamp", ["Living room", "Bedroom"]);
    loginAs("owner");
    await call(saveSettings, { method: "PUT", body: { published: true, hiddenIds: [], sales: [] } });
    loginAs(null);
    const { body } = await call(catalog);
    expect(body.menu.map((e) => [e.type, e.name, e.count])).toEqual([["room", "Living room", 2], ["room", "Bedroom", 2]]);
    const bedroom = (await call(shopPage, { query: { room: "Bedroom" } })).body;
    expect(bedroom.items.map((c) => c.product.title).sort()).toEqual(["Bed", "Lamp"]);
    await Product.updateMany({}, { $unset: { "extra.furniture": 1 } });
    expect((await call(catalog)).body.menu.some((e) => e.type === "room")).toBe(false);
  });

  it("menu: automatic by default; the owner can reorder, rename, hide and add links, and go back", async () => {
    process.env.INVENTO_EDITION = "furniture";
    const { ensureLists } = await import("@/modules/lists/service");
    await ensureLists();
    await Product.deleteMany({});
    const mk = (name, room) => makeProduct({ name, price: 100, initialPrice: 50, quantity: 2, extra: { furniture: { room } } });
    await mk("Bed", ["Bedroom"]);
    await mk("Sofa", ["Living room"]);
    const put = (menu) => call(saveSettings, { method: "PUT", body: { published: true, hiddenIds: [], sales: [], menu } });
    const shown = async () => (await call(catalog)).body.menu.map((e) => e.label || e.name);
    loginAs("owner");
    await put({ source: "auto", items: [] });
    expect((await call(getSettings)).body.settings.menu).toMatchObject({ source: "auto", brands: true, sale: true, items: [] });
    const before = (await call(catalog)).body;
    expect(await shown()).toEqual(["Living room", "Bedroom"]);
    expect((await call(menuOptions)).body.auto.map((e) => e.key)).toEqual(["room:Living room", "room:Bedroom"]);

    const link = { key: "link", label: "Visit us", url: "/pages/visit" };
    const saved = await put({ sale: false, items: [{ key: "room:Bedroom", label: "Beds" }, link, { key: "room:Living room", hidden: true }] });
    expect(saved.status).toBe(200);
    expect(await shown()).toEqual(["Beds", "Visit us"]);
    const custom = (await call(catalog)).body;
    expect(custom.menu[1]).toMatchObject({ type: "link", url: "/pages/visit" });
    expect(custom.site.menu).toEqual({ brands: true, sale: false });
    expect(custom.rooms.map((e) => e.name)).toEqual(["Living room", "Bedroom"]); // the shop's filters stay whole
    await mk("Desk", ["Office"]);
    expect(await shown()).toEqual(["Beds", "Visit us", "Office"]); // something new joins by itself

    expect((await put({ items: [{ key: "link", label: "Bad", url: "javascript:alert(1)" }] })).status).toBe(400);
    expect((await put({ items: [{ key: "link", label: "", url: "/shop" }] })).status).toBe(400);
    await Product.deleteOne({ name: "Desk" });
    await put({ source: "auto", brands: true, sale: true, items: [] });
    expect((await call(catalog)).body.menu).toEqual(before.menu);
  });

  it("product page: the product, its other sizes, related items; 404 for hidden ones", async () => {
    const a = await makeProduct({ name: "Bowl", price: 12, quantity: 5 });
    const b = await makeProduct({ name: "Plate", price: 9, quantity: 5 });
    loginAs("owner");
    await call(saveSettings, { method: "PUT", body: { published: true, hiddenIds: [b._id], sales: [] } });
    loginAs(null);
    const ok = await call(productPage, { params: { id: a._id } });
    expect(ok.status).toBe(200);
    expect(ok.body.product).toMatchObject({ name: "Bowl", price: 12 });
    expect(ok.body.siblings).toHaveLength(1);
    expect(ok.body.related.every((c) => c.key !== String(a._id))).toBe(true);
    expect((await call(productPage, { params: { id: b._id } })).status).toBe(404);
  });
});
