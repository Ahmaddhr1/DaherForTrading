// Cross-feature consistency: whatever screen changes stock, money or serial
// units, the numbers must still add up, and deleting things never erases
// history that reports depend on.
import { describe, it, expect, afterEach } from "vitest";
import { call, loginAs } from "./helpers";
import { makeProduct, makeCustomer, makeCompany } from "./fixtures";
import Product from "@/core/products/models/Products";
import Customer from "@/core/customers/models/Customers";
import Order from "@/core/orders/models/Orders";
import Return from "@/core/orders/models/Return";
import Purchase from "@/core/suppliers/models/Purchase";
import StockAdjustment from "@/core/products/models/StockAdjustment";
import Payment from "@/core/payments/models/Payment";
import Category from "@/core/products/models/Category";
import { POST as createOrder, PUT as editOrder, DELETE as deleteOrder } from "@/app/api/orders/[id]/route";
import { POST as createReturn } from "@/app/api/orders/[id]/returns/route";
import { PUT as partiallyPaid } from "@/app/api/orders/[id]/paritallypaid/route";
import { POST as walkIn } from "@/app/api/orders/walk-in/route";
import { POST as recordPurchase } from "@/app/api/companies/[id]/purchases/route";
import { PUT as updateProduct, DELETE as deleteProduct } from "@/app/api/products/[id]/route";
import { POST as adjustStock } from "@/app/api/products/[id]/stock-adjustments/route";
import { DELETE as deleteCustomer } from "@/app/api/customers/[id]/route";
import { DELETE as deleteCompany } from "@/app/api/companies/[id]/route";
import { DELETE as deleteCategory } from "@/app/api/categories/[id]/route";
import { POST as addUnits, GET as listUnits } from "@/app/api/modules/serials/route";
import { POST as assign } from "@/app/api/modules/serials/order/[orderId]/route";
import { GET as lookup } from "@/app/api/modules/serials/lookup/route";

afterEach(() => {
  delete process.env.INVENTO_EDITION;
});

// Stock must equal: opening + purchases - sold (non-draft orders) + restocked returns + adjustments.
async function expectStockAddsUp(productId, opening) {
  const pid = String(productId);
  const purchases = await Purchase.find({ product: pid }).lean();
  const orders = await Order.find({ status: { $ne: "draft" }, "products.productId": pid }).lean();
  const adjustments = await StockAdjustment.find({ product: pid }).lean();
  const bought = purchases.reduce((n, p) => n + p.quantity, 0);
  const sold = orders.reduce((n, o) => n + o.products.filter((l) => String(l.productId) === pid).reduce((m, l) => m + l.quantity, 0), 0);
  // restocked returns are recorded as stock adjustments ("returned")
  const adjusted = adjustments.reduce((n, a) => n + a.quantityChange, 0);
  const product = await Product.findById(pid);
  expect(product.quantity).toBe(opening + bought - sold + adjusted);
}

// Debt must equal: non-draft order totals - payments - returns (refunds).
async function expectDebtAddsUp(customerId) {
  const orders = await Order.find({ customer: customerId, status: { $ne: "draft" } }).lean();
  const payments = await Payment.find({ customer: customerId }).lean();
  const returns = await Return.find({ customer: customerId }).lean();
  const expected = orders.reduce((n, o) => n + o.total, 0) - payments.reduce((n, p) => n + p.amount, 0) - returns.reduce((n, r) => n + r.totalRefundAmount, 0);
  const c = await Customer.findById(customerId);
  expect(Math.round(c.debt * 100) / 100).toBe(Math.round(expected * 100) / 100);
}

describe("stock and debt add up across every screen", () => {
  it("orders, edits, deletes, returns, payments, purchases, walk-ins and corrections", async () => {
    const p = await makeProduct({ quantity: 20, price: 10, initialPrice: 6 });
    const customer = await makeCustomer();
    const company = await makeCompany();
    loginAs("owner");

    const o1 = (await call(createOrder, { params: { id: customer._id }, body: { products: [{ productId: p._id, price: 10, quantity: 5 }] } })).body.order;
    const o2 = (await call(createOrder, { params: { id: customer._id }, body: { products: [{ productId: p._id, price: 10, quantity: 3 }] } })).body.order;
    await call(editOrder, { method: "PUT", params: { id: o2._id }, body: { products: [{ productId: p._id, price: 10, quantity: 1 }] } });
    const o3 = (await call(createOrder, { params: { id: customer._id }, body: { products: [{ productId: p._id, price: 10, quantity: 2 }] } })).body.order;
    expect((await call(deleteOrder, { method: "DELETE", params: { id: o3._id } })).status).toBe(200);
    await call(partiallyPaid, { method: "PUT", params: { id: o1._id }, body: { amountpaid: 20 } });
    await call(createReturn, { params: { id: o1._id }, body: { items: [{ productId: p._id, quantity: 2 }], restocked: true } });
    await call(createReturn, { params: { id: o1._id }, body: { items: [{ productId: p._id, quantity: 1 }], restocked: false } });
    await call(recordPurchase, { params: { id: company._id }, body: { productId: p._id, unitPrice: 6, quantity: 10, paid: false } });
    await call(walkIn, { body: { products: [{ productId: p._id, quantity: 4 }] } });
    await call(adjustStock, { params: { id: p._id }, body: { type: "damaged", quantityChange: -1, reason: "broken" } });
    // the product form can't change stock (only purchases, orders, returns
    // and stock adjustments do)
    const now = (await Product.findById(p._id)).quantity;
    await call(updateProduct, { method: "PUT", params: { id: p._id }, body: { price: 10, initialPrice: 6, quantity: now + 3 } });
    expect((await Product.findById(p._id)).quantity).toBe(now);
    expect(await StockAdjustment.findOne({ product: p._id, type: "correction" })).toBeNull();

    await expectStockAddsUp(p._id, 20);
    await expectDebtAddsUp(customer._id);
  });
});

describe("deleting never erases history", () => {
  it("a customer with sales can't be deleted; one with only drafts can", async () => {
    const p = await makeProduct({ quantity: 5 });
    const withSales = await makeCustomer();
    const onlyDrafts = await makeCustomer();
    loginAs("owner");
    await call(createOrder, { params: { id: withSales._id }, body: { products: [{ productId: p._id, price: 10, quantity: 1 }] } });
    await call(createOrder, { params: { id: onlyDrafts._id }, body: { products: [{ productId: p._id, price: 10, quantity: 1 }], asDraft: true } });
    const refused = await call(deleteCustomer, { method: "DELETE", params: { id: withSales._id } });
    expect(refused.status).toBe(400);
    expect(await Customer.exists({ _id: withSales._id })).toBeTruthy();
    expect((await call(deleteCustomer, { method: "DELETE", params: { id: onlyDrafts._id } })).status).toBe(200);
    expect(await Order.countDocuments({ customer: onlyDrafts._id })).toBe(0);
  });

  it("a supplier with purchases can't be deleted", async () => {
    const p = await makeProduct();
    const company = await makeCompany();
    const empty = await makeCompany();
    loginAs("owner");
    await call(recordPurchase, { params: { id: company._id }, body: { productId: p._id, unitPrice: 5, quantity: 2, paid: true } });
    expect((await call(deleteCompany, { method: "DELETE", params: { id: company._id } })).status).toBe(400);
    expect((await call(deleteCompany, { method: "DELETE", params: { id: empty._id } })).status).toBe(200);
  });

  it("deleting a category keeps its products", async () => {
    loginAs("owner");
    const cat = await Category.create({ name: `Cat ${Date.now()}` });
    const p = await makeProduct({ category: cat._id });
    expect((await call(deleteCategory, { method: "DELETE", params: { id: cat._id } })).status).toBe(200);
    const still = await Product.findById(p._id);
    expect(still).toBeTruthy();
    expect(still.category).toBeUndefined();
  });

  it("a product with supplier purchases or serial units can't be deleted", async () => {
    process.env.INVENTO_EDITION = "electronics";
    const company = await makeCompany();
    const bought = await makeProduct({ quantity: 0 });
    const serialized = await makeProduct({ quantity: 1 });
    const plain = await makeProduct();
    loginAs("owner");
    await call(recordPurchase, { params: { id: company._id }, body: { productId: bought._id, unitPrice: 5, quantity: 2, paid: true } });
    await call(addUnits, { body: { productId: serialized._id, serials: "DEL-1" } });
    expect((await call(deleteProduct, { method: "DELETE", params: { id: bought._id } })).status).toBe(400);
    expect((await call(deleteProduct, { method: "DELETE", params: { id: serialized._id } })).status).toBe(400);
    expect((await call(deleteProduct, { method: "DELETE", params: { id: plain._id } })).status).toBe(200);
  });
});

describe("serial units follow the order", () => {
  it("are released when the order is deleted or lowered, and marked returned on a return", async () => {
    process.env.INVENTO_EDITION = "electronics";
    const phone = await makeProduct({ quantity: 6, price: 100, initialPrice: 80 });
    const customer = await makeCustomer();
    loginAs("owner");
    await call(addUnits, { body: { productId: phone._id, serials: "S-1\nS-2\nS-3\nS-4\nS-5" } });
    const units = (await call(listUnits, { query: { productId: phone._id } })).body.units;
    const id = (s) => units.find((u) => u.serial === s)._id;
    const status = async (s) => (await call(lookup, { query: { serial: s } })).body.unit.status;

    // deleted order -> back in stock
    const a = (await call(createOrder, { params: { id: customer._id }, body: { products: [{ productId: phone._id, price: 100, quantity: 1 }] } })).body.order;
    await call(assign, { params: { orderId: a._id }, body: { productId: phone._id, unitIds: [id("S-1")] } });
    await call(deleteOrder, { method: "DELETE", params: { id: a._id } });
    expect(await status("S-1")).toBe("in_stock");

    // lowered from 2 to 1 -> one unit goes back
    const b = (await call(createOrder, { params: { id: customer._id }, body: { products: [{ productId: phone._id, price: 100, quantity: 2 }] } })).body.order;
    await call(assign, { params: { orderId: b._id }, body: { productId: phone._id, unitIds: [id("S-2"), id("S-3")] } });
    await call(editOrder, { method: "PUT", params: { id: b._id }, body: { products: [{ productId: phone._id, price: 100, quantity: 1 }] } });
    expect([await status("S-2"), await status("S-3")].sort()).toEqual(["in_stock", "sold"]);

    // return: with 2 sold and 1 returned, the user must pick which one
    const c = (await call(createOrder, { params: { id: customer._id }, body: { products: [{ productId: phone._id, price: 100, quantity: 2 }] } })).body.order;
    await call(assign, { params: { orderId: c._id }, body: { productId: phone._id, unitIds: [id("S-4"), id("S-5")] } });
    const ambiguous = await call(createReturn, { params: { id: c._id }, body: { items: [{ productId: phone._id, quantity: 1 }], restocked: true } });
    expect(ambiguous.status).toBe(400);
    expect(await Return.countDocuments({ order: c._id })).toBe(0); // nothing saved
    const picked = await call(createReturn, { params: { id: c._id }, body: { items: [{ productId: phone._id, quantity: 1 }], restocked: true, unitIds: [id("S-5")] } });
    expect(picked.status).toBeLessThan(300);
    expect(await status("S-5")).toBe("returned");
    // the last one: no choice to make
    await call(createReturn, { params: { id: c._id }, body: { items: [{ productId: phone._id, quantity: 1 }], restocked: true } });
    expect(await status("S-4")).toBe("returned");
  });
});
