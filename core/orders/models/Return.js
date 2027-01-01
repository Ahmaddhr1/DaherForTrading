import mongoose from "mongoose";

// A customer sending stock back from a past (non-draft) order. Deliberately
// doesn't rewrite the original Order's total - that stays
// the historical record of what was actually sold; a return is its own
// transaction that adjusts the customer's running debt and (optionally)
// restocks inventory. What the order still has to be paid does follow it
// (see core/orders/orderBalance.js).
const returnSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Types.ObjectId, ref: "Order", required: true },
    // Empty for a walk-in sale's return: refunded in cash, no debt to adjust.
    customer: { type: mongoose.Types.ObjectId, ref: "Customer", required: function () { return !this.walkIn; } },
    walkIn: { type: Boolean, default: false },
    items: [
      {
        // Absent for a custom/ad-hoc line item, same convention as
        // Order.products - nothing to restock in inventory for those.
        productId: { type: mongoose.Types.ObjectId, ref: "Product", required: false },
        name: { type: String, required: true },
        // Boxes (a fraction of a box when the line was sold by the piece).
        quantity: { type: Number, required: true },
        // Set when the line was sold by the piece: how many pieces came back.
        pieces: { type: Number, required: false },
        // The price the customer was actually charged on the original
        // order line (not the product's current price), so the refund
        // total stays correct even if the price has since changed.
        unitPrice: { type: Number, required: true },
        // Which order line it came from (the same product can be on two).
        line: { type: Number, required: false },
        // For profit reports: what this was sold for (after discount, before
        // tax), and the cost that came back (0 when it wasn't restocked).
        net: { type: Number, required: false },
        cost: { type: Number, required: false },
      },
    ],
    // Whether returned items were added back to inventory (unchecked for
    // damaged/unsellable stock - still refunded, just not restocked).
    restocked: { type: Boolean, default: true },
    // Part of the refund handed back in cash (the rest lowers the debt or stays as credit).
    cashBack: { type: Number, default: 0 },
    totalRefundAmount: { type: Number, required: true },
    reason: { type: String, trim: true },
    // Customer.debt before/after this return, for an audit trail - same
    // convention as core/payments/models/Payment.js.
    previousDebt: { type: Number, required: true },
    newDebt: { type: Number, required: true },
    admin: { type: mongoose.Types.ObjectId, ref: "Admin" },
    adminName: { type: String },
  },
  { timestamps: true }
);

returnSchema.index({ order: 1 });
returnSchema.index({ customer: 1, createdAt: -1 });

const Return = mongoose.models.Return || mongoose.model("Return", returnSchema);
export default Return;
