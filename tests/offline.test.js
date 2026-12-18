// Offline logic that needs no database: the local product/customer queries and
// the waiting-drafts queue.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { queryProducts, searchProducts, queryCustomers } from "@/core/offline/localQuery";

const products = [
  { _id: "1", name: "Blue Shirt", price: 10, initialPrice: 6, quantity: 4, category: { _id: "c1", name: "Shirts" }, extra: { apparel: { department: "Men" } } },
  { _id: "2", name: "Red Shirt", price: 12, initialPrice: 7, quantity: 0, category: { _id: "c1" }, barcode: "999" },
  { _id: "3", name: "Black Pants", price: 20, initialPrice: 11, quantity: 50, category: { _id: "c2" }, extra: { catalog: { brand: "Zed" } } },
];

describe("offline product queries", () => {
  it("filters by name, barcode, category, department, brand", () => {
    expect(queryProducts(products, { search: "shirt" }).total).toBe(2);
    expect(queryProducts(products, { search: "999" }).products.map((p) => p._id)).toEqual(["2"]);
    expect(queryProducts(products, { category: "c2" }).total).toBe(1);
    expect(queryProducts(products, { category: "c1,c2" }).total).toBe(3);
    expect(queryProducts(products, { department: "Men" }).total).toBe(1);
    expect(queryProducts(products, { brand: "Zed" }).total).toBe(1);
  });
  it("pages and totals like the server", () => {
    const r = queryProducts(products, { page: 2, limit: 2 });
    expect(r.products).toHaveLength(1);
    expect(r.totalPages).toBe(2);
    expect(r.summary.outOfStockCount).toBe(1);
    expect(r.summary.lowStockCount).toBe(1);
    expect(r.summary.totalUnits).toBe(54);
  });
  it("suggests and finds customers", () => {
    expect(searchProducts(products, "pants").products).toHaveLength(1);
    const customers = [{ fullName: "Sara A" }, { fullName: "Omar" }];
    expect(queryCustomers(customers, { search: "sar" }).customers).toHaveLength(1);
  });
});

describe("waiting drafts queue", () => {
  let store;
  beforeEach(() => {
    store = {};
    vi.stubGlobal("localStorage", { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] });
    vi.stubGlobal("window", { dispatchEvent: () => true });
    vi.stubGlobal("Event", class { constructor(t) { this.type = t; } });
    vi.resetModules();
  });

  it("sends each draft with its clientId and removes it", async () => {
    const q = await import("@/core/offline/queue");
    q.enqueueDraft({ customerName: "Typed", products: [{ productId: "1", quantity: 1, price: 5 }] });
    q.enqueueDraft({ customerId: "cust1", customerName: "Sara", products: [{ productId: "2", quantity: 2, price: 5 }] });
    const sent = [];
    const r = await q.flushQueue(async (req) => { sent.push(req); });
    expect(r).toMatchObject({ sent: 2, failed: 0, left: 0 });
    expect(sent[0].url).toBe("/api/orders/draft");
    expect(sent[0].body.customerNameText).toBe("Typed");
    expect(sent[1].url).toBe("/api/orders/cust1");
    expect(sent[1].body.asDraft).toBe(true);
    expect(sent[0].body.clientId).toBeTruthy();
  });

  it("stops without losing anything when offline, keeps rejected drafts with the reason", async () => {
    const q = await import("@/core/offline/queue");
    q.enqueueDraft({ customerName: "A", products: [] });
    q.enqueueDraft({ customerName: "B", products: [] });
    let r = await q.flushQueue(async () => { throw new Error("Network Error"); });
    expect(r.stopped).toBe("network");
    expect(q.listQueue()).toHaveLength(2);

    let n = 0;
    r = await q.flushQueue(async () => {
      if (n++ === 0) throw { response: { status: 400, data: { message: "Product not found" } } };
    });
    expect(r).toMatchObject({ sent: 1, failed: 1 });
    expect(q.listQueue()[0].error).toBe("Product not found");
    // a rejected draft is not re-sent until the user retries it
    const again = await q.flushQueue(async () => { throw new Error("should not run"); });
    expect(again.sent).toBe(0);
  });

  it("stops on a logged-out answer and keeps the draft", async () => {
    const q = await import("@/core/offline/queue");
    q.enqueueDraft({ customerName: "A", products: [] });
    const r = await q.flushQueue(async () => { throw { response: { status: 401, data: {} } }; });
    expect(r.stopped).toBe("login");
    expect(q.listQueue()).toHaveLength(1);
    expect(q.listQueue()[0].error).toBeUndefined();
  });
});
