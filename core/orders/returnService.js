// Processing a customer return: what can still be returned, restocking (with
// a stock-history entry), the refund against the customer's debt, the Return
// record and the audit entry.
import Order from "@/core/orders/models/Orders";
import Customer from "@/core/customers/models/Customers";
import Product from "@/core/products/models/Products";
import StockAdjustment from "@/core/products/models/StockAdjustment";
import Return from "@/core/orders/models/Return";
import { logActivity } from "@/core/audit/activityLog";
import { extraChange, orderLabel } from "@/core/audit/audit";
import { ServiceError } from "@/core/shared/serviceError";
import { STOCK_EPS, round2 } from "@/core/products/pieces";
import { roundStock } from "@/core/orders/pieceLines";
import { lineKey, perUnit, lineNet, returnedPerLine, returnRefund } from "@/core/orders/returnMath";
import { owedOn, setOwed, claimOrder, CHANGED } from "@/core/orders/orderBalance";
import { refundCustomerCredit } from "@/core/payments/recordPayment";
import { applyUnallocatedPayments } from "@/core/payments/applyPayments";

// input: { items: [{ productId | name, quantity, line? }], reason, restocked } -> the Return
export async function processReturn({ orderId, input, admin }) {
  const id = orderId;
  const { items, reason, restocked, cashBack } = input;

  if (!Array.isArray(items) || items.length === 0) {
    throw new ServiceError(400, { error: "Select at least one item to return" });
  }

  const order = await Order.findById(id);
  if (!order) {
    throw new ServiceError(404, { message: "Order not found" });
  }
  if (order.status === "draft") {
    throw new ServiceError(400, { error: "A draft has no sale to return - edit or delete it instead" });
  }
  // A walk-in sale has no customer: the refund is paid back in cash (it
  // shows on the daily closing) instead of lowering a debt.
  const walkIn = !!order.walkIn && !order.customer;
  if (!order.customer && !walkIn) {
    throw new ServiceError(400, { error: "This order has no linked customer to refund" });
  }

  const customer = walkIn ? null : await Customer.findById(order.customer);
  if (!walkIn && !customer) {
    throw new ServiceError(404, { message: "Customer not found" });
  }

  // How much of each line has already come back, so this request can't return
  // more than was actually sold.
  const priorReturns = await Return.find({ order: id }).select("items totalRefundAmount").lean();
  const back = returnedPerLine(order.products, priorReturns);
  const taken = order.products.map(() => 0);

  const shouldRestock = restocked !== false;
  const returnItems = [];

  for (const requested of items) {
    const asked = parseInt(requested.quantity, 10);
    if (!asked || asked <= 0) continue;

    // The line the user picked, or every line with this product.
    const lines = order.products
      .map((line, i) => ({ line, i, unit: perUnit(line) }))
      .filter(({ line, i }) => lineKey(line) === lineKey(requested) && (requested.line == null || requested.line === i));
    if (!lines.length) {
      throw new ServiceError(400, { error: `"${requested.name}" isn't on this order` });
    }

    // Counted in pieces on a line sold by the piece (a fraction of a box).
    const canTake = ({ line, i, unit }) => Math.max(0, Math.round((line.quantity - back[i] - taken[i]) * unit * 1e4) / 1e4);
    const available = lines.reduce((n, l) => n + canTake(l), 0);
    if (asked > available + STOCK_EPS) {
      throw new ServiceError(400, { error: `Only ${available} of "${lines[0].line.name}" can still be returned` });
    }

    let left = asked;
    for (const l of lines) {
      const count = Math.min(left, canTake(l));
      if (count <= 0) continue;
      left -= count;
      const { line, i, unit } = l;
      const quantity = count / unit;
      taken[i] += quantity;
      returnItems.push({
        productId: line.productId || undefined,
        name: line.name,
        quantity,
        ...(unit > 1 || line.soldPieces ? { pieces: count } : {}),
        unitPrice: line.price,
        line: i,
        net: lineNet(line, quantity),
        cost: shouldRestock && line.productId ? (line.costAtSale ?? line.price) * quantity : 0,
      });
    }
  }

  if (returnItems.length === 0) {
    throw new ServiceError(400, { error: "Enter a quantity to return for at least one item" });
  }

  const alreadyRefunded = priorReturns.reduce((n, r) => n + (r.totalRefundAmount || 0), 0);
  const totalRefundAmount = returnRefund(order, back, taken, alreadyRefunded);

  // First one wins: a double tap must not refund or restock twice.
  if (!(await claimOrder(order))) throw new ServiceError(409, { error: CHANGED });

  if (shouldRestock) {
    for (const item of returnItems.filter((i) => i.productId)) {
      const before = await Product.findOneAndUpdate({ _id: item.productId }, { $inc: { quantity: item.quantity } }, { new: false });
      if (!before) continue;
      await StockAdjustment.create({
        product: before._id,
        type: "returned",
        quantityChange: item.quantity,
        quantityBefore: before.quantity,
        quantityAfter: before.quantity + item.quantity,
        reason: reason?.trim() || `Customer return (order ${order._id})`,
        admin: admin?.id,
        adminName: admin?.adminname,
      });
    }
    await roundStock(returnItems.filter((i) => i.pieces).map((i) => i.productId));
  }

  // Below 0 is a credit: they had already paid for what they gave back.
  let previousDebt = 0;
  if (!walkIn) {
    const before = await Customer.findOneAndUpdate(
      { _id: customer._id },
      [{ $set: { debt: { $round: [{ $subtract: [{ $ifNull: ["$debt", 0] }, totalRefundAmount] }, 2] } } }],
      { new: false }
    );
    previousDebt = before.debt || 0;
  }
  const newDebt = walkIn ? 0 : round2(previousDebt - totalRefundAmount);

  const returnDoc = await Return.create({
    order: order._id,
    customer: walkIn ? undefined : customer._id,
    walkIn,
    items: returnItems,
    restocked: shouldRestock,
    totalRefundAmount,
    reason: reason?.trim() || "",
    previousDebt,
    newDebt,
    admin: admin?.id,
    adminName: admin?.adminname,
  });

  // The order now asks for less, and a credit goes to the customer's other open orders.
  if (!walkIn) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const fresh = await Order.findById(id);
      if (!(await claimOrder(fresh))) continue;
      setOwed(fresh, await owedOn(fresh));
      await fresh.save();
      break;
    }
    await applyUnallocatedPayments(customer._id);
  }

  // They had already paid for it and want the money, not a credit.
  const credit = Math.min(totalRefundAmount, Math.max(0, -newDebt));
  const given = cashBack && credit > 0 ? await refundCustomerCredit({ customerId: customer._id, amount: credit, order: order._id }) : null;
  if (given) {
    returnDoc.cashBack = credit;
    await returnDoc.save();
  }

  await logActivity({
    admin,
    action: "order.return",
    entityType: "Order",
    entityId: order._id,
    entityLabel: orderLabel(order),
    changes: [
      ...returnItems.map((item) =>
        extraChange(
          `returned.${item.productId || item.name}`,
          `Returned: ${item.name}`,
          null,
          { quantity: item.quantity, price: item.unitPrice },
          "line"
        )
      ),
      extraChange("return.refund", "Refund amount", null, totalRefundAmount, "money"),
      extraChange("return.restocked", "Returned to stock", null, shouldRestock, "bool"),
      extraChange("return.reason", "Reason", null, reason?.trim() || null),
      walkIn ? null : extraChange("customer.debt", "Customer debt", previousDebt, given ? given.newDebt : newDebt, "money"),
      given ? extraChange("return.cashBack", "Cash given back", null, credit, "money") : null,
    ],
    summary: walkIn
      ? `Refunded $${totalRefundAmount.toFixed(2)} in cash for a walk-in sale (order ${order._id})`
      : `Processed a $${totalRefundAmount.toFixed(2)} return for ${customer.fullName} (order ${order._id})`,
    metadata: { returnId: returnDoc._id, items: returnItems, restocked: shouldRestock },
  });

  return returnDoc;
}
