// Average cost, paying suppliers in parts, sending goods back, cancelling a
// wrong purchase, and giving customers cash back.
import { describe, it, expect, beforeEach } from "vitest";
import { call, loginAs } from "./helpers";
import { makeProduct, makeCompany, makeCustomer } from "./fixtures";
import Product from "@/core/products/models/Products";
import Company from "@/core/suppliers/models/Company";
import Customer from "@/core/customers/models/Customers";
import Purchase from "@/core/suppliers/models/Purchase";
import Payment from "@/core/payments/models/Payment";
import SupplierPayment from "@/core/payments/models/SupplierPayment";
import { dailyClosing } from "@/core/reports/dailyClosing";
import { POST as buyRoute } from "@/app/api/companies/[id]/purchases/route";
import { GET as statementRoute } from "@/app/api/companies/[id]/statement/route";
import { PUT as payRoute } from "@/app/api/purchases/[id]/markpaid/route";
import { POST as backRoute } from "@/app/api/purchases/[id]/return/route";
import { POST as paySupplierRoute } from "@/app/api/supplier-payments/route";
import { POST as customerPayRoute } from "@/app/api/payments/route";
import { POST as orderRoute } from "@/app/api/orders/[id]/route";
import { PUT as orderPaidRoute } from "@/app/api/orders/[id]/markpaid/route";
import { POST as orderReturnRoute } from "@/app/api/orders/[id]/returns/route";
import { GET as profitRoute } from "@/app/api/dashboard/profit/route";
import { GET as ledgerRoute } from "@/app/api/products/[id]/ledger/route";
import { addUnits } from "@/modules/serials/service";
import SerialUnit from "@/modules/serials/models/SerialUnit";

let product, company, start;
const buy = async (over = {}) => {
  const res = await call(buyRoute, { params: { id: company._id }, body: { productId: product._id, unitPrice: 5, quantity: 10, paid: false, ...over } });
  expect(res.status).toBe(201);
  return res.body.purchase;
};
const pay = (p, amount) => call(payRoute, { params: { id: p._id }, body: amount === undefined ? undefined : { amount }, method: "PUT" });
const back = (p, body) => call(backRoute, { params: { id: p._id }, body });
const paySupplier = (amount, refund) => call(paySupplierRoute, { body: { companyId: company._id, amount, refund } });
const debt = async () => (await Company.findById(company._id)).debt;
const stock = async () => Product.findById(product._id).lean();
const fresh = (p) => Purchase.findById(p._id).lean();
// Only what happened during this test.
const today = () => dailyClosing(start, new Date(Date.now() + 36e5));

beforeEach(async () => {
  await new Promise((r) => setTimeout(r, 2));
  start = new Date();
  product = await makeProduct({ quantity: 0, price: 20, initialPrice: 4 });
  product = product.product || product;
  company = await makeCompany();
  loginAs("owner");
});

describe("cost price", () => {
  it("is the average of old and new stock", async () => {
    await buy({ unitPrice: 5 });
    await buy({ unitPrice: 7 });
    expect(await stock()).toMatchObject({ quantity: 20, initialPrice: 6, lastPurchasePrice: 7, profit: 14 });
  });

  it("includes the supplier's discount but not tax", async () => {
    await buy({ unitPrice: 10, discount: 20, taxRate: 11 });
    expect((await stock()).initialPrice).toBe(8);
  });

  it("starts again from the new price once everything was sold", async () => {
    await buy({ unitPrice: 5 });
    await Product.updateOne({ _id: product._id }, { $set: { quantity: 0 } });
    await buy({ unitPrice: 9 });
    expect((await stock()).initialPrice).toBe(9);
  });

  it("counts two deliveries saved at the same moment", async () => {
    await Promise.all([buy({ unitPrice: 5 }), buy({ unitPrice: 7 })]);
    expect(await stock()).toMatchObject({ quantity: 20, initialPrice: 6 });
  });
});

describe("paying a supplier in parts", () => {
  it("pays part of a purchase, then the rest", async () => {
    const p = await buy({ quantity: 20 });
    expect((await pay(p, 30)).status).toBe(200);
    expect(await debt()).toBe(70);
    expect(await fresh(p)).toMatchObject({ paid: false, amountPaid: 30 });
    expect((await pay(p, 71)).status).toBe(400);
    expect((await pay(p)).status).toBe(200);
    expect(await debt()).toBe(0);
    expect(await fresh(p)).toMatchObject({ paid: true, amountPaid: 100 });
    expect((await SupplierPayment.find({ purchase: p._id })).map((x) => x.amount)).toEqual([30, 70]);
    expect((await pay(p)).status).toBe(400);
  });

  it("a double tap pays once", async () => {
    const p = await buy();
    const codes = (await Promise.all([pay(p, 20), pay(p, 20)])).map((r) => r.status).sort();
    expect(codes).toEqual([200, 409]);
    expect(await debt()).toBe(30);
  });

  it("pays the supplier without picking a purchase: oldest first", async () => {
    const a = await buy();
    const b = await buy();
    expect((await paySupplier(70)).status).toBe(201);
    expect(await debt()).toBe(30);
    expect(await fresh(a)).toMatchObject({ paid: true, amountPaid: 50 });
    expect(await fresh(b)).toMatchObject({ paid: false, amountPaid: 20 });
    expect((await paySupplier(31)).status).toBe(400);
    expect((await paySupplier(-5)).status).toBe(400);
  });

  it("needs the purchases permission", async () => {
    const p = await buy();
    loginAs("employee", { canManagePayments: true });
    expect((await paySupplier(5)).status).toBe(403);
    expect((await pay(p, 5)).status).toBe(403);
    expect((await back(p, { quantity: 1 })).status).toBe(403);
  });
});

describe("sending goods back", () => {
  it("unpaid: lowers stock and what we owe, with discount and tax", async () => {
    const p = await buy({ unitPrice: 10, discount: 10, taxRate: 10 }); // 99
    expect((await back(p, { quantity: 4 })).body.value).toBe(39.6);
    expect(await debt()).toBe(59.4);
    expect((await stock()).quantity).toBe(6);
    expect((await back(p, { quantity: 7 })).status).toBe(400);
    expect((await back(p, { quantity: 6 })).body.value).toBe(59.4);
    expect(await debt()).toBe(0);
    expect((await pay(p)).status).toBe(400);
  });

  it("paid: money back in cash lowers what was paid out today", async () => {
    const p = await buy({ paid: true });
    await back(p, { quantity: 4, cashBack: true });
    expect(await debt()).toBe(0);
    expect((await today()).paidToSuppliers).toBe(30);
    expect(await fresh(p)).toMatchObject({ paid: true, amountPaid: 30, returnedTotal: 20 });
  });

  it("paid: kept as a credit, which pays for the next purchase", async () => {
    const p = await buy({ paid: true });
    await back(p, { quantity: 4 });
    expect(await debt()).toBe(-20);
    const next = await buy();
    expect(await debt()).toBe(30);
    expect(await fresh(next)).toMatchObject({ paid: false, amountPaid: 20 });
    await pay(next);
    expect(await debt()).toBe(0);
  });

  it("a credit can be given back to us in cash later", async () => {
    const p = await buy({ paid: true });
    await back(p, { quantity: 4 });
    expect((await paySupplier(25, true)).status).toBe(400);
    expect((await paySupplier(20, true)).status).toBe(201);
    expect(await debt()).toBe(0);
    expect((await today()).paidToSuppliers).toBe(30);
  });

  it("paid upfront while we have a credit keeps the credit", async () => {
    await back(await buy({ paid: true }), { quantity: 4 });
    await buy({ paid: true });
    expect(await debt()).toBe(-20);
  });

  it("can't send back what was already sold, nor twice at once", async () => {
    const p = await buy();
    await Product.updateOne({ _id: product._id }, { $set: { quantity: 3 } });
    expect((await back(p, { quantity: 4 })).status).toBe(400);
    const codes = (await Promise.all([back(p, { quantity: 2 }), back(p, { quantity: 2 })])).map((r) => r.status).sort();
    // One goes through; the other is refused as "changed" or, if it came a moment later, "only 1 left".
    expect(codes[0]).toBe(201);
    expect([400, 409]).toContain(codes[1]);
    expect((await stock()).quantity).toBe(1);
    expect(await debt()).toBe(40);
  });

  it("works on purchases saved before partial payments", async () => {
    const p = await buy({ paid: true });
    await Purchase.collection.updateOne({ _id: (await Purchase.findById(p._id))._id }, { $unset: { amountPaid: 1, returnedQuantity: 1, returnedTotal: 1, returns: 1, costAfter: 1, costBefore: 1 } });
    await back(p, { quantity: 5, cashBack: true });
    expect(await fresh(p)).toMatchObject({ paid: true, amountPaid: 25, returnedQuantity: 5 });
  });

  it("serial numbers go with the goods", async () => {
    const p = await buy({ quantity: 3 });
    await addUnits({ productId: product._id, serials: ["A1", "A2", "A3"], purchase: p._id });
    expect((await back(p, { quantity: 1 })).status).toBe(400);
    const unit = await SerialUnit.findOne({ serial: "A2" });
    expect((await back(p, { quantity: 1, unitIds: [unit._id] })).status).toBe(201);
    expect((await SerialUnit.find({}).sort({ serial: 1 })).map((u) => u.serial)).toEqual(["A1", "A3"]);
  });
});

describe("cancelling a wrong purchase", () => {
  it("puts stock, debt and cost back as they were", async () => {
    await buy({ unitPrice: 5 });
    const wrong = await buy({ unitPrice: 70 });
    expect((await back(wrong, { cancel: true })).status).toBe(201);
    expect(await debt()).toBe(50);
    expect(await stock()).toMatchObject({ quantity: 10, initialPrice: 5, lastPurchasePrice: 5 });
    expect((await back(wrong, { cancel: true })).status).toBe(400);
    expect((await pay(wrong)).status).toBe(400);
    const s = await call(statementRoute, { params: { id: company._id } });
    expect(s.body.purchases).toHaveLength(1);
    expect(s.body.totals).toEqual({ totalPurchased: 50, totalPaid: 0, totalOwed: 50 });
  });

  it("recounts the cost of deliveries that came after it", async () => {
    await buy({ unitPrice: 5 });
    const wrong = await buy({ unitPrice: 70 });
    await buy({ unitPrice: 7 });
    await back(wrong, { cancel: true });
    expect(await stock()).toMatchObject({ quantity: 20, initialPrice: 6 });
  });

  it("leaves a cost typed in by hand", async () => {
    await buy({ unitPrice: 5 });
    const wrong = await buy({ unitPrice: 70 });
    await Product.updateOne({ _id: product._id }, { $set: { initialPrice: 5.5 } });
    await back(wrong, { cancel: true });
    expect((await stock()).initialPrice).toBe(5.5);
  });

  it("paid one: the payment comes off today, and it counts nowhere", async () => {
    const wrong = await buy({ paid: true });
    await back(wrong, { cancel: true, cashBack: true });
    expect((await today()).paidToSuppliers).toBe(0);
    expect(await debt()).toBe(0);
    const now = (await call(profitRoute, { query: { startDate: start.toISOString(), endDate: new Date(Date.now() + 1000).toISOString(), range: "custom" } })).body.data.selected;
    expect(now).toMatchObject({ purchasesTotal: 0, supplierPaymentsTotal: 0 });
    const ledger = (await call(ledgerRoute, { params: { id: product._id } })).body;
    expect(ledger.startingStock).toBe(0);
  });

  it("isn't possible once some of it was sold", async () => {
    const p = await buy();
    await Product.updateOne({ _id: product._id }, { $inc: { quantity: -1 } });
    expect((await back(p, { cancel: true })).status).toBe(400);
    expect(await debt()).toBe(50);
  });
});

describe("cash back to a customer", () => {
  const sell = async (customer) => {
    await Product.updateOne({ _id: product._id }, { $set: { quantity: 10 } });
    const res = await call(orderRoute, { params: { id: customer._id }, body: { products: [{ productId: product._id, quantity: 2, price: 20 }] } });
    expect(res.status).toBe(201);
    const order = res.body.order || res.body;
    await call(orderPaidRoute, { params: { id: order._id }, method: "PUT" });
    return order;
  };
  const owed = async (c) => (await Customer.findById(c._id)).debt;

  it("gives it at the return, and the day's cash goes down", async () => {
    const c = await makeCustomer();
    const order = await sell(c);
    const r = await call(orderReturnRoute, { params: { id: order._id }, body: { items: [{ productId: product._id, quantity: 1, line: 0 }], cashBack: true } });
    expect(r.status).toBe(201);
    expect(r.body.return.cashBack).toBe(20);
    expect(await owed(c)).toBe(0);
    expect((await today()).collected).toBe(20);
  });

  it("gives a credit back later, never more than it", async () => {
    const c = await makeCustomer();
    const order = await sell(c);
    await call(orderReturnRoute, { params: { id: order._id }, body: { items: [{ productId: product._id, quantity: 1, line: 0 }] } });
    expect(await owed(c)).toBe(-20);
    const give = (amount) => call(customerPayRoute, { body: { customerId: c._id, amount, refund: true } });
    expect((await give(21)).status).toBe(400);
    const codes = (await Promise.all([give(20), give(20)])).map((x) => x.status).sort();
    expect(codes).toEqual([201, 400]);
    expect(await owed(c)).toBe(0);
    expect(await Payment.countDocuments({ customer: c._id, source: "refund", amount: -20 })).toBe(1);
  });

  it("an unpaid order only loses debt - no cash", async () => {
    const c = await makeCustomer();
    await Product.updateOne({ _id: product._id }, { $set: { quantity: 10 } });
    const res = await call(orderRoute, { params: { id: c._id }, body: { products: [{ productId: product._id, quantity: 2, price: 20 }] } });
    const order = res.body.order || res.body;
    await call(orderReturnRoute, { params: { id: order._id }, body: { items: [{ productId: product._id, quantity: 1, line: 0 }], cashBack: true } });
    expect(await owed(c)).toBe(20);
    expect((await today()).collected).toBe(0);
  });
});
