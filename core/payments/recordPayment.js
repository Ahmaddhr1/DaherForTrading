import Customer from "@/core/customers/models/Customers";
import Company from "@/core/suppliers/models/Company";
import Payment from "@/core/payments/models/Payment";
import SupplierPayment from "@/core/payments/models/SupplierPayment";

// The one place money paid is recorded. Each call updates the balance
// exactly once AND creates exactly one payment record for that amount, so a
// payment can never lower a debt twice or exist without lowering it.
//
// Used by:
//   - manual customer payments (Payments tab)
//   - marking an order paid / partially paid (with `order`)
//   - marking a purchase paid (recordSupplierPayment, with `purchase`)

const cents = (n) => Math.round(n * 100) / 100;

// Takes "paid" off a debt in one step, so two payments at the same moment both count.
// floor: a payment alone never takes it below 0 (a credit already there stays).
const lower = (paid, floor) => {
  const left = { $round: [{ $subtract: [{ $ifNull: ["$debt", 0] }, paid] }, 2] };
  return [{ $set: { debt: floor ? { $max: [{ $min: [0, { $ifNull: ["$debt", 0] }] }, left] } : left } }];
};

// Records `amount` received from a customer: lowers their debt once and
// creates one Payment for the full amount received. Below 0 means the
// customer has a credit with us (e.g. they returned something already paid).
export async function recordCustomerPayment({ customerId, amount, order = null }) {
  const paid = cents(amount);
  const before = await Customer.findOneAndUpdate({ _id: customerId }, lower(paid, false), { new: false }).select("debt fullName");
  if (!before) throw new Error("Customer not found");

  const previousDebt = before.debt || 0;
  const newDebt = cents(previousDebt - paid);

  const payment = await Payment.create({
    customer: customerId,
    amount: paid,
    previousDebt,
    newDebt,
    source: order ? "order" : "manual",
    order: order || null,
  });

  return { payment, previousDebt, newDebt, customerName: before.fullName };
}

// Gives a customer's credit back to them in cash: one Payment below 0, so
// cash collected goes down. Null if their credit is smaller than that.
export async function refundCustomerCredit({ customerId, amount, order = null }) {
  const paid = cents(amount);
  const before = await Customer.findOneAndUpdate({ _id: customerId, debt: { $lte: 0.005 - paid } }, lower(-paid, false), { new: false }).select("debt fullName");
  if (!before) return null;
  const previousDebt = before.debt || 0;
  const newDebt = cents(previousDebt + paid);
  const payment = await Payment.create({ customer: customerId, amount: -paid, previousDebt, newDebt, source: "refund", order });
  return { payment, previousDebt, newDebt, customerName: before.fullName };
}

// Records `amount` paid to a company: lowers what we owe them once (never
// below 0) and creates one SupplierPayment. Pass affectsDebt: false for a
// purchase paid upfront - nothing was ever owed for it. Below 0 is money the
// supplier gave back. within: only if that much is really owed, else null.
export async function recordSupplierPayment({ companyId, amount, purchase = null, admin = null, affectsDebt = true, within = false }) {
  const paid = cents(amount);
  const company = affectsDebt
    ? await Company.findOneAndUpdate({ _id: companyId, ...(within ? { debt: paid > 0 ? { $gte: paid - 0.005 } : { $lte: paid + 0.005 } } : {}) }, lower(paid, true), { new: false }).select("debt name")
    : await Company.findById(companyId).select("debt name");
  if (!company && within) return null;
  if (!company) throw new Error("Company not found");

  const previousDebt = company.debt || 0;
  const newDebt = affectsDebt ? cents(Math.max(Math.min(0, previousDebt), previousDebt - paid)) : previousDebt;

  const payment = await SupplierPayment.create({
    company: companyId,
    purchase: purchase || null,
    amount: paid,
    previousDebt,
    newDebt,
    admin: admin?.id,
    adminName: admin?.adminname,
  });

  return { payment, previousDebt, newDebt, companyName: company.name };
}
