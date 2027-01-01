// After a purchase is recorded: paying it (all or part), paying a supplier
// without picking a purchase, sending goods back, and cancelling one that was
// entered by mistake.
import Company from "@/core/suppliers/models/Company";
import Purchase from "@/core/suppliers/models/Purchase";
import Product from "@/core/products/models/Products";
import StockAdjustment from "@/core/products/models/StockAdjustment";
import { recordSupplierPayment } from "@/core/payments/recordPayment";
import { logActivity } from "@/core/audit/activityLog";
import { extraChange } from "@/core/audit/audit";
import { ServiceError } from "@/core/shared/serviceError";
import { STOCK_EPS, round2 } from "@/core/products/pieces";
import { netQuantity, netTotal, paidOn, dueOn, returnValue } from "@/core/suppliers/purchaseBalance";
import { claimPurchase, setPaid, settlePurchases, PURCHASE_CHANGED } from "@/core/suppliers/supplierBalance";
import { undoCost } from "@/core/suppliers/costPrice";

const usd = (n) => `$${n.toFixed(2)}`;
const label = (p) => `${p.quantity} x ${p.productName}`;
const fail = (status, message) => new ServiceError(status, { message });

async function load(id) {
  const purchase = await Purchase.findById(id);
  if (!purchase) throw fail(404, "Purchase not found");
  const company = await Company.findById(purchase.company);
  if (!company) throw fail(404, "Company not found");
  if (purchase.cancelled) throw fail(400, "This purchase was cancelled");
  return { purchase, company };
}

// amount empty = everything still owed on it
export async function payPurchase({ purchaseId, amount, admin }) {
  const { purchase, company } = await load(purchaseId);
  const due = dueOn(purchase);
  if (due <= 0) throw fail(400, "This purchase is already paid");
  const pay = amount == null || amount === "" ? due : round2(Number(amount));
  if (!(pay > 0)) throw fail(400, "Payment amount must be greater than 0");
  if (pay > due + 0.005) throw fail(400, `Only ${usd(due)} is still owed on this purchase`);
  if (!(await claimPurchase(purchase))) throw fail(409, PURCHASE_CHANGED);

  setPaid(purchase, paidOn(purchase) + pay);
  await purchase.save();
  const { payment, previousDebt, newDebt } = await recordSupplierPayment({ companyId: company._id, amount: pay, purchase: purchase._id, admin });

  await logActivity({
    admin,
    action: purchase.paid ? "purchase.markPaid" : "purchase.payment",
    entityType: "Purchase",
    entityId: purchase._id,
    entityLabel: label(purchase),
    summary: `Paid ${company.name} ${usd(pay)} for ${purchase.quantity} x "${purchase.productName}"`,
    changes: [
      ...(purchase.paid ? [extraChange("paid", "Paid", false, true, "bool")] : []),
      extraChange("payment.amount", "Payment amount", null, pay, "money"),
      extraChange("company.debt", `${company.name} — Debt (owed to them)`, previousDebt, newDebt, "money"),
    ],
  });
  return { purchase, payment };
}

// Money paid to a supplier against the total we owe them (oldest purchase
// first). refund: they gave back, in cash, a credit we had with them.
export async function paySupplier({ companyId, amount, refund = false, admin }) {
  const pay = round2(Number(amount));
  if (!companyId) throw fail(400, "Company is required");
  if (!(pay > 0)) throw fail(400, "Payment amount must be greater than 0");
  const company = await Company.findById(companyId).select("name debt").lean();
  if (!company) throw fail(404, "Company not found");
  const most = refund ? Math.max(0, -(company.debt || 0)) : Math.max(0, company.debt || 0);
  const result =
    pay <= most + 0.005 ? await recordSupplierPayment({ companyId, amount: refund ? -pay : pay, admin, within: true }) : null;
  if (!result) {
    throw fail(400, refund ? `They only owe you ${usd(most)}` : `You only owe them ${usd(most)}`);
  }
  await settlePurchases(companyId);

  const { payment, previousDebt, newDebt } = result;
  await logActivity({
    admin,
    action: "supplierPayment.create",
    entityType: "Company",
    entityId: company._id,
    entityLabel: company.name,
    summary: refund ? `Received ${usd(pay)} back from ${company.name}` : `Paid ${company.name} ${usd(pay)}`,
    changes: [
      extraChange("payment.amount", refund ? "Money received back" : "Payment amount", null, pay, "money"),
      extraChange("company.debt", `${company.name} — Debt (owed to them)`, previousDebt, newDebt, "money"),
    ],
  });
  return { payment, newDebt };
}

// Goods sent back to the supplier, or (cancel) a purchase entered by mistake.
// Either way the stock goes down and we owe less. If some of it was already
// paid, that money either comes back now (cashBack) or stays as a credit.
export async function returnPurchase({ purchaseId, quantity, cashBack = false, cancel = false, reason, admin }) {
  const { purchase, company } = await load(purchaseId);
  const can = netQuantity(purchase);
  if (cancel && purchase.returnedQuantity > 0) throw fail(400, "Some of this purchase was already sent back, so it can't be cancelled. Return the rest instead.");
  const qty = cancel ? can : Number(quantity);
  if (!Number.isInteger(qty) || qty <= 0) throw fail(400, "Enter a quantity to return");
  if (qty > can) throw fail(400, can > 0 ? `Only ${can} can still be returned` : "Everything in this purchase was already returned");

  const product = await Product.findById(purchase.product).select("name quantity").lean();
  const tooFew = (n) =>
    fail(400, cancel
      ? `Only ${n} left in stock, so this purchase can't be cancelled. Return what you still have instead.`
      : `Only ${n} left in stock`);
  if (product && product.quantity < qty - STOCK_EPS) throw tooFew(product.quantity);
  if (!(await claimPurchase(purchase))) throw fail(409, PURCHASE_CHANGED);

  const why = String(reason || "").trim().slice(0, 300);
  if (product) {
    const before = await Product.findOneAndUpdate({ _id: product._id, quantity: { $gte: qty - STOCK_EPS } }, { $inc: { quantity: -qty } }, { new: false });
    if (!before) throw tooFew(product.quantity);
    await StockAdjustment.create({
      product: product._id,
      type: "supplierReturn",
      quantityChange: -qty,
      quantityBefore: before.quantity,
      quantityAfter: before.quantity - qty,
      reason: why || (cancel ? `Purchase cancelled (${company.name})` : `Returned to ${company.name}`),
      admin: admin?.id,
      adminName: admin?.adminname,
    });
  }

  const value = returnValue(purchase, qty);
  const paidBefore = paidOn(purchase);
  purchase.returnedQuantity = (purchase.returnedQuantity || 0) + qty;
  purchase.returnedTotal = round2((purchase.returnedTotal || 0) + value);
  if (cancel) purchase.cancelled = true;
  // Paid for more than we kept.
  const over = Math.max(0, round2(paidBefore - netTotal(purchase)));
  setPaid(purchase, paidBefore - over);
  purchase.returns.push({ quantity: qty, total: value, cashBack: cashBack ? over : 0, reason: why, adminName: admin?.adminname });
  await purchase.save();

  const before = await Company.findOneAndUpdate(
    { _id: company._id },
    [{ $set: { debt: { $round: [{ $subtract: [{ $ifNull: ["$debt", 0] }, value] }, 2] } } }],
    { new: false }
  );
  let newDebt = round2((before.debt || 0) - value);
  if (cashBack && over > 0) ({ newDebt } = await recordSupplierPayment({ companyId: company._id, amount: -over, purchase: purchase._id, admin }));
  await settlePurchases(company._id);
  if (cancel) await undoCost(purchase);

  await logActivity({
    admin,
    action: cancel ? "purchase.cancel" : "purchase.return",
    entityType: "Purchase",
    entityId: purchase._id,
    entityLabel: label(purchase),
    summary: cancel
      ? `Cancelled the purchase of ${label(purchase)} from ${company.name}`
      : `Returned ${qty} x "${purchase.productName}" to ${company.name} for ${usd(value)}`,
    changes: [
      extraChange("returned.quantity", "Quantity returned", null, qty, "number"),
      extraChange("returned.total", "Value returned", null, value, "money"),
      ...(cashBack && over > 0 ? [extraChange("payment.amount", "Money received back", null, over, "money")] : []),
      ...(product ? [extraChange("product.quantity", `${product.name} — Stock quantity`, product.quantity, product.quantity - qty, "number")] : []),
      extraChange("company.debt", `${company.name} — Debt (owed to them)`, before.debt || 0, newDebt, "money"),
      extraChange("return.reason", "Reason", null, why || null),
    ],
  });
  return { purchase, value, cashBack: cashBack ? over : 0, newDebt };
}
