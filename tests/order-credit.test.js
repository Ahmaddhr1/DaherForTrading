import { describe, it, expect } from "vitest";
import { call, loginAs } from "./helpers";
import { makeProduct, makeCustomer } from "./fixtures";
import Customer from "@/core/customers/models/Customers";
import Order from "@/core/orders/models/Orders";
import Payment from "@/core/payments/models/Payment";
import { GET as getOrder, POST as createOrder, PUT as editOrder } from "@/app/api/orders/[id]/route";
import { PUT as markPaid } from "@/app/api/orders/[id]/markpaid/route";
import { GET as publicOrder } from "@/app/api/public/orders/[id]/route";
import { GET as statement } from "@/app/api/customers/[id]/statement/route";
import { GET as publicStatement } from "@/app/api/public/customers/[id]/statement/route";

async function setup(debt) {
  loginAs("owner");
  const made = await makeProduct({ quantity: 50, price: 20, initialPrice: 12 });
  const productId = String((made.product || made)._id);
  const c = await makeCustomer();
  await Customer.updateOne({ _id: c._id }, { debt });
  const sell = async (quantity) => {
    const r = await call(createOrder, { params: { id: String(c._id) }, body: { products: [{ productId, quantity, price: 20 }] } });
    return String((r.body.order || r.body)._id);
  };
  const show = async (id) => (await call(getOrder, { params: { id } })).body;
  return { c, productId, sell, show };
}

describe("a customer's credit on their orders", () => {
  it("shows on the next order from the start, and the order can still be edited", async () => {
    const { c, productId, sell, show } = await setup(-20);
    const id = await sell(3);
    expect(await show(id)).toMatchObject({ status: "pending", creditUsed: 20, remainingBalance: 40 });
    expect((await call(publicOrder, { params: { id } })).body).toMatchObject({ creditUsed: 20, remainingBalance: 40 });
    for (const get of [statement, publicStatement]) {
      const { body } = await call(get, { params: { id: String(c._id) } });
      expect(body.totals).toMatchObject({ totalAmount: 60, totalPaid: 20, totalRemaining: 40 });
    }
    const edited = await call(editOrder, { params: { id }, method: "PUT", body: { products: [{ productId, quantity: 4, price: 20 }] } });
    expect(edited.status).toBe(200);
    expect(await show(id)).toMatchObject({ creditUsed: 20, remainingBalance: 60 });
  });

  it("collects only what's left, and stops showing it once it's used", async () => {
    const { c, sell, show } = await setup(-20);
    const id = await sell(3);
    await call(markPaid, { params: { id }, method: "PUT" });
    expect((await Payment.find({ customer: c._id })).map((p) => p.amount)).toEqual([40]);
    expect(await show(id)).toMatchObject({ status: "paid", creditUsed: 0, amountpaid: 60, remainingBalance: 0 });
    expect((await Customer.findById(c._id)).debt).toBe(0);
  });

  it("is shared over orders oldest first, and closes an order it covers with no cash", async () => {
    const { c, sell, show } = await setup(-50);
    const first = await sell(2);
    const second = await sell(2);
    expect(await show(first)).toMatchObject({ creditUsed: 40, remainingBalance: 0 });
    expect(await show(second)).toMatchObject({ creditUsed: 10, remainingBalance: 30 });
    expect((await call(markPaid, { params: { id: first }, method: "PUT" })).status).toBe(200);
    expect((await Order.findById(first)).status).toBe("paid");
    expect(await Payment.countDocuments({ customer: c._id })).toBe(0);
    expect((await Customer.findById(c._id)).debt).toBe(30);
  });

  it("shows nothing for a customer without credit", async () => {
    const { sell, show } = await setup(15);
    expect(await show(await sell(1))).toMatchObject({ creditUsed: 0, remainingBalance: 20 });
  });
});
