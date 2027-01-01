// Money and stock rules that must hold whatever order things happen in:
// returns on discounted/taxed/repeated lines, returns before payment, opening
// balances, credits, double taps, and overdue dates.
import { describe, it, expect } from "vitest";
import { call, loginAs } from "./helpers";
import { makeProduct, makeCustomer, makeCompany } from "./fixtures";
import Product from "@/core/products/models/Products";
import Customer from "@/core/customers/models/Customers";
import Company from "@/core/suppliers/models/Company";
import Order from "@/core/orders/models/Orders";
import Return from "@/core/orders/models/Return";
import Payment from "@/core/payments/models/Payment";
import SupplierPayment from "@/core/payments/models/SupplierPayment";
import { getOverdueCustomers, getCustomerOverdueInfo } from "@/core/customers/overdueCustomers";
import { POST as createOrder, PUT as editOrder, DELETE as deleteOrder } from "@/app/api/orders/[id]/route";
import { POST as createReturn } from "@/app/api/orders/[id]/returns/route";
import { PUT as payPart } from "@/app/api/orders/[id]/paritallypaid/route";
import { PUT as markPaid } from "@/app/api/orders/[id]/markpaid/route";
import { PUT as finalize } from "@/app/api/orders/[id]/finalize/route";
import { POST as walkIn } from "@/app/api/orders/walk-in/route";
import { POST as manualPayment } from "@/app/api/payments/route";
import { POST as recordPurchase } from "@/app/api/companies/[id]/purchases/route";
import { PUT as markPurchasePaid } from "@/app/api/purchases/[id]/markpaid/route";
import { GET as profit } from "@/app/api/dashboard/profit/route";
import { GET as realProfit } from "@/app/api/dashboard/real-profit/route";
import { GET as customerOrders } from "@/app/api/customers/[id]/orders/route";
import { GET as productSales } from "@/app/api/customers/[id]/product-sales/route";
import { GET as history } from "@/app/api/products/[id]/history/route";
import { GET as topBuyers } from "@/app/api/dashboard/top-buyers/route";
import { GET as topProducts } from "@/app/api/dashboard/top-products/route";
import { getProfitMarginReport } from "@/core/reports/profitMargin";
import { getEmployeePerformance } from "@/core/reports/employeePerformance";
import { GET as trends } from "@/app/api/dashboard/trends/route";

const sale = async (customer, products, extra = {}) => {
  loginAs("owner");
  const res = await call(createOrder, { params: { id: customer._id }, body: { products, ...extra } });
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  return res.body.order;
};
const giveBack = (order, items, extra = {}) => call(createReturn, { params: { id: order._id }, body: { items, ...extra } });
const debtOf = async (c) => Math.round((await Customer.findById(c._id)).debt * 100) / 100;
const stockOf = async (p) => (await Product.findById(p._id)).quantity;
const put = (fn, order, body = {}) => call(fn, { params: { id: order._id }, method: "PUT", body });
const DAY = 86400000;

describe("what a return refunds", () => {
  it("is what the customer paid: after the discount, with the tax", async () => {
    const p = await makeProduct({ price: 100, initialPrice: 50 });
    const c = await makeCustomer();
    const o = await sale(c, [{ productId: p._id, price: 100, quantity: 2, discount: 40 }], { taxRate: 10 });
    expect(o.total).toBe(176); // (200 - 40) + 10%
    const one = await giveBack(o, [{ productId: p._id, quantity: 1 }]);
    expect(one.body.return.totalRefundAmount).toBe(88);
    await giveBack(o, [{ productId: p._id, quantity: 1 }]);
    expect(await debtOf(c)).toBe(0);
  });

  it("covers the same product on two lines, and never more than was sold", async () => {
    const p = await makeProduct({ price: 10, quantity: 20 });
    const c = await makeCustomer();
    const o = await sale(c, [{ productId: p._id, price: 10, quantity: 2 }, { productId: p._id, price: 8, quantity: 1 }]);
    const tooMany = await giveBack(o, [{ productId: p._id, quantity: 2 }, { productId: p._id, quantity: 2 }]);
    expect(tooMany.status).toBe(400);
    expect(await stockOf(p)).toBe(17);
    expect((await giveBack(o, [{ productId: p._id, quantity: 3 }])).status).toBe(201);
    expect(await debtOf(c)).toBe(0);
    expect(await stockOf(p)).toBe(20);
  });
});

describe("an order after a return", () => {
  it("only asks for what is still owed", async () => {
    const p = await makeProduct({ price: 10 });
    const c = await makeCustomer();
    const o = await sale(c, [{ productId: p._id, price: 10, quantity: 5 }]);
    await giveBack(o, [{ productId: p._id, quantity: 2 }]);
    expect((await Order.findById(o._id)).remainingBalance).toBe(30);
    expect((await put(payPart, o, { amountpaid: 40 })).status).toBe(400);
    expect((await put(markPaid, o)).status).toBe(200);
    const payments = await Payment.find({ customer: c._id });
    expect(payments.map((x) => x.amount)).toEqual([30]); // not 50
    expect(await debtOf(c)).toBe(0);
  });

  it("can't be edited or deleted, which would put the items back in stock twice", async () => {
    const p = await makeProduct({ price: 10, quantity: 20 });
    const c = await makeCustomer();
    const o = await sale(c, [{ productId: p._id, price: 10, quantity: 5 }]);
    await giveBack(o, [{ productId: p._id, quantity: 2 }]);
    expect((await call(deleteOrder, { params: { id: o._id }, method: "DELETE" })).status).toBe(400);
    expect((await put(editOrder, o, { products: [{ productId: p._id, price: 10, quantity: 1 }] })).status).toBe(400);
    expect(await stockOf(p)).toBe(17);
    expect(await debtOf(c)).toBe(30);
  });

  it("returned after being paid leaves a credit that is used before more cash is asked for", async () => {
    const p = await makeProduct({ price: 10 });
    const c = await makeCustomer();
    const first = await sale(c, [{ productId: p._id, price: 10, quantity: 5 }]);
    await put(markPaid, first);
    await giveBack(first, [{ productId: p._id, quantity: 2 }]);
    expect(await debtOf(c)).toBe(-20);
    const second = await sale(c, [{ productId: p._id, price: 10, quantity: 5 }]);
    expect(await debtOf(c)).toBe(30);
    await put(markPaid, second);
    expect((await Payment.find({ order: second._id })).map((x) => x.amount)).toEqual([30]);
    expect(await debtOf(c)).toBe(0);
    expect((await Order.findById(second._id)).status).toBe("paid");
  });
});

describe("opening balances", () => {
  it("money that paid off an old balance is not used again on a new order", async () => {
    const p = await makeProduct({ price: 50 });
    const c = await makeCustomer({ debt: 100 });
    loginAs("owner");
    await call(manualPayment, { body: { customerId: c._id, amount: 100 } });
    const o = await sale(c, [{ productId: p._id, price: 50, quantity: 1 }]);
    await call(manualPayment, { body: { customerId: c._id, amount: 10 } });
    const after = await Order.findById(o._id);
    expect(await debtOf(c)).toBe(40);
    expect(after.status).toBe("partiallyPaid");
    expect(after.remainingBalance).toBe(40);
  });
});

describe("tapping twice", () => {
  it("records a payment, a supplier payment and a finalized draft only once", async () => {
    const p = await makeProduct({ price: 10, quantity: 20 });
    const c = await makeCustomer();
    const company = await makeCompany();
    const o = await sale(c, [{ productId: p._id, price: 10, quantity: 5 }]);
    await Promise.all([put(markPaid, o), put(markPaid, o), put(markPaid, o)]);
    expect(await Payment.countDocuments({ order: o._id })).toBe(1);

    const buy = (await call(recordPurchase, { params: { id: company._id }, body: { productId: p._id, unitPrice: 6, quantity: 2 } })).body.purchase;
    await Promise.all([put(markPurchasePaid, buy), put(markPurchasePaid, buy)]);
    expect(await SupplierPayment.countDocuments({ purchase: buy._id })).toBe(1);

    const before = await stockOf(p);
    const draft = await sale(c, [{ productId: p._id, price: 10, quantity: 3 }], { asDraft: true });
    await Promise.all([put(finalize, draft), put(finalize, draft)]);
    expect(await stockOf(p)).toBe(before - 3);
    expect(await debtOf(c)).toBe(30);

    await Promise.all([giveBack(draft, [{ productId: p._id, quantity: 3 }]), giveBack(draft, [{ productId: p._id, quantity: 3 }])]);
    expect(await Return.countDocuments({ order: draft._id })).toBe(1);
    expect(await stockOf(p)).toBe(before);
    expect(await debtOf(c)).toBe(0);
  });

  it("two payments at the same moment both count", async () => {
    const p = await makeProduct({ price: 100 });
    const c = await makeCustomer();
    await sale(c, [{ productId: p._id, price: 100, quantity: 1 }]);
    await Promise.all([10, 20, 30].map((amount) => call(manualPayment, { body: { customerId: c._id, amount } })));
    expect(await debtOf(c)).toBe(40);
  });
});

describe("profit after a return", () => {
  const figures = async () => (await call(profit, { query: { range: "all" } })).body.data.selected;
  it("no longer counts the profit on what came back", async () => {
    const p = await makeProduct({ price: 10, initialPrice: 6 });
    const c = await makeCustomer();
    const before = await figures();
    const chart = async () => (await call(realProfit, { query: { granularity: "year" } })).body.trends.reduce((n, r) => n + r.realProfit, 0);
    const line = async () => (await call(trends, { query: { granularity: "year" } })).body.trends.reduce((n, r) => n + r.realProfit, 0);
    const [chartBefore, lineBefore] = [await chart(), await line()];
    const o = await sale(c, [{ productId: p._id, price: 10, quantity: 5 }]); // $20 profit
    await put(markPaid, o);
    await giveBack(o, [{ productId: p._id, quantity: 2 }]); // -$8
    expect((await figures()).realProfit - before.realProfit).toBeCloseTo(12);
    await giveBack(o, [{ productId: p._id, quantity: 1 }], { restocked: false }); // thrown away: the whole $10 is lost
    expect((await figures()).realProfit - before.realProfit).toBeCloseTo(2);
    expect((await chart()) - chartBefore).toBeCloseTo(2);
    expect((await line()) - lineBefore).toBeCloseTo(2);
  });

  it("walk-in refunds count too", async () => {
    const p = await makeProduct({ price: 10, initialPrice: 6 });
    const before = await figures();
    loginAs("owner");
    const o = (await call(walkIn, { body: { products: [{ productId: p._id, quantity: 2 }] } })).body.order;
    await giveBack(o, [{ productId: p._id, quantity: 2 }]);
    const after = await figures();
    expect(after.realProfit - before.realProfit).toBeCloseTo(0);
    expect(after.cashInHand - before.cashInHand).toBeCloseTo(0);
  });
});

describe("overdue customers", () => {
  it("counts from the unpaid order, not from a payment made long before it", async () => {
    const p = await makeProduct({ price: 10 });
    const c = await makeCustomer();
    const old = await sale(c, [{ productId: p._id, price: 10, quantity: 1 }]);
    await put(markPaid, old);
    await Payment.collection.updateMany({ customer: (await Customer.findById(c._id))._id }, { $set: { createdAt: new Date(Date.now() - 200 * DAY) } });
    const fresh = await sale(c, [{ productId: p._id, price: 10, quantity: 1 }]); // bought today
    const has = async () => (await getOverdueCustomers({ limit: 1000 })).customers.some((x) => String(x._id) === String(c._id));
    expect(await has()).toBe(false);
    await Order.collection.updateOne({ _id: (await Order.findById(fresh._id))._id }, { $set: { createdAt: new Date(Date.now() - 45 * DAY) } });
    expect(await has()).toBe(true);
    const info = await getCustomerOverdueInfo(c._id);
    expect(Math.round((Date.now() - new Date(info.referenceDate)) / DAY)).toBe(45);
  });
});

describe("editing an online order without the price permission", () => {
  it("keeps the store's sale price and the delivery fee", async () => {
    const p = await makeProduct({ price: 100, initialPrice: 50 });
    const line = (await Product.findById(p._id));
    const draft = await Order.create({
      customerNameText: "Web buyer", source: "store", status: "draft", total: 85,
      products: [{ productId: line._id, name: line.name, quantity: 1, price: 80 }, { isCustom: true, name: "Delivery", quantity: 1, price: 5 }],
    });
    loginAs("employee", { canEditOrders: true });
    const edit = (price, fee) => put(editOrder, draft, { products: [{ productId: p._id, price, quantity: 2 }, { isCustom: true, name: "Delivery", quantity: 1, price: fee }] });
    expect((await edit(80, 5)).body.order?.total).toBe(165);
    expect((await edit(80, 1)).status).toBe(403); // can't change the fee
    expect((await edit(1, 5)).body.order?.products[0].price).toBe(80); // or the price
  });
});

describe("cents", () => {
  it("an order's total is a whole number of cents", async () => {
    const p = await makeProduct({ price: 9.99, initialPrice: 5 });
    const c = await makeCustomer();
    const o = await sale(c, [{ productId: p._id, price: 9.99, quantity: 3 }], { taxRate: 11 });
    expect(o.total).toBe(33.27);
    await put(markPaid, o);
    expect((await Customer.findById(c._id)).debt).toBe(0);
  });
  it("a new customer can't start with a debt that isn't a number", async () => {
    await expect(makeCustomer({ debt: "abc" })).rejects.toThrow();
  });
});

describe("every profit report", () => {
  it("agrees after a discount, a later cost change, a draft and a return", async () => {
    const p = await makeProduct({ price: 100, initialPrice: 60 });
    const c = await makeCustomer();
    const o = await sale(c, [{ productId: p._id, price: 100, quantity: 4, discount: 40 }]); // 360 - 240 = 120
    await sale(c, [{ productId: p._id, price: 100, quantity: 9 }], { asDraft: true });
    await Product.updateOne({ _id: p._id }, { $set: { initialPrice: 90 } });
    await giveBack(o, [{ productId: p._id, quantity: 1 }]); // 90 back, its 60 cost back -> 90 profit left
    const id = { params: { id: c._id } };
    expect((await call(productSales, id)).body.totals).toMatchObject({ totalQuantity: 3, totalSales: 270, totalProfit: 90 });
    expect((await call(customerOrders, id)).body.summary).toMatchObject({ totalSales: 270, totalProfit: 90, totalQuantity: 3 });
    expect((await call(history, { params: { id: p._id } })).body.sales).toMatchObject({ totalQuantity: 3, totalRevenue: 270, totalProfit: 90 });
    const buyer = (await call(topBuyers, { query: { limit: 50 } })).body.topBuyers.find((x) => String(x.customerId) === String(c._id));
    expect(buyer).toMatchObject({ purchased: 270, profit: 90 });
    const top = (await call(topProducts, { query: { limit: 50 } })).body.topProducts.find((x) => String(x._id) === String(p._id));
    expect(top.totalProfit).toBe(90);
    expect((await getProfitMarginReport({ productKey: String(p._id) })).byProduct[0]).toMatchObject({ revenue: 270, cost: 180, profit: 90 });
    expect((await getEmployeePerformance()).reduce((n, e) => n + e.ordersProfit, 0)).toBeGreaterThan(0);
  });

  it("a sale just after midnight in Beirut counts on that day", async () => {
    const o = await Order.create({ status: "paid", total: 7, profit: 7, amountpaid: 7, products: [{ name: "x", quantity: 1, price: 7, isCustom: true }] });
    await Order.collection.updateOne({ _id: o._id }, { $set: { createdAt: new Date("2031-01-31T22:30:00Z") } });
    const day = async (tz) => (await call(trends, { query: { granularity: "month", startDate: "2031-01-01", endDate: "2031-03-01", tz } })).body.trends.map((x) => x.period);
    expect(await day("Asia/Beirut")).toEqual(["2031-02"]);
    expect(await day("not/real")).toEqual(["2031-01"]);
  });
});
