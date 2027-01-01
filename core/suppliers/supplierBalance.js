// Keeping each purchase's "paid so far" in line with what we owe the supplier
// in total (Company.debt): a payment to the supplier, or a credit from goods
// we sent back, settles the oldest unpaid purchases first.
import Company from "@/core/suppliers/models/Company";
import Purchase from "@/core/suppliers/models/Purchase";
import { dueOn, paidOn } from "@/core/suppliers/purchaseBalance";

const cents = (n) => Math.round(n * 100) / 100;

// Call right before changing a purchase read earlier: true for the first
// caller only, so a double tap can't pay or return it twice.
export async function claimPurchase(purchase) {
  const now = new Date(Math.max(Date.now(), (purchase.updatedAt?.getTime() || 0) + 1));
  const res = await Purchase.updateOne({ _id: purchase._id, updatedAt: purchase.updatedAt ?? null }, { $set: { updatedAt: now } }, { timestamps: false });
  return res.modifiedCount === 1;
}

export const PURCHASE_CHANGED = "This purchase was just changed - refresh and try again.";

export function setPaid(purchase, amount) {
  purchase.amountPaid = cents(amount);
  purchase.paid = dueOn(purchase) <= 0;
}

export async function settlePurchases(companyId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const company = await Company.findById(companyId).select("debt").lean();
    if (!company) return;
    const open = await Purchase.find({ company: companyId, paid: { $ne: true }, cancelled: { $ne: true } }).sort({ createdAt: 1 });
    let left = cents(open.reduce((n, p) => n + dueOn(p), 0) - Math.max(0, company.debt || 0));
    let clash = false;
    for (const p of open) {
      if (left <= 0) break;
      const pay = Math.min(dueOn(p), left);
      if (pay <= 0) continue;
      if (!(await claimPurchase(p))) {
        clash = true;
        break;
      }
      setPaid(p, paidOn(p) + pay);
      await p.save();
      left = cents(left - pay);
    }
    if (!clash) return;
  }
}
