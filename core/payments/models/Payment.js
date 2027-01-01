import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Types.ObjectId,
      ref: "Customer",
      required: true,
    },
    // Below 0: cash given back to the customer (source "refund").
    amount: { type: Number, required: true },
    previousDebt: { type: Number, required: true },
    newDebt: { type: Number, required: true },
    // "manual" = recorded from the Payments tab against the customer's
    // balance; "order" = created automatically when an order was marked
    // (partially) paid, with `order` pointing at it.
    source: { type: String, enum: ["manual", "order", "refund"], default: "manual" },
    order: { type: mongoose.Types.ObjectId, ref: "Order", default: null },
  },
  { timestamps: true }
);

const Payment =
  mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
export default Payment;
