import mongoose from "mongoose";

const purchaseSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    product: {
      type: mongoose.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    productName: { type: String, required: true },
    unitPrice: { type: Number, required: true },
    quantity: { type: Number, required: true },
    // Fixed $ discount off (unitPrice * quantity), taken off the supplier's
    // bill before tax.
    discount: { type: Number, default: 0 },
    // Tax rate (%) snapshotted at the time of this purchase (defaults from
    // AppSettings, editable per purchase) - see taxAmount below.
    taxRate: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    // Grand total: (unitPrice * quantity - discount) + taxAmount. This is
    // what's added to Company.debt when the purchase is unpaid.
    total: { type: Number, required: true },
    paid: { type: Boolean, default: false },
    // How much of it is paid so far. Purchases saved before partial payments
    // only have `paid`; read it through core/suppliers/purchaseBalance.js.
    amountPaid: { type: Number },
    // Sent back to the supplier so far (each time is listed in returns).
    returnedQuantity: { type: Number, default: 0 },
    returnedTotal: { type: Number, default: 0 },
    returns: {
      type: [
        new mongoose.Schema(
          { quantity: Number, total: Number, cashBack: Number, reason: String, adminName: String, at: { type: Date, default: Date.now } },
          { _id: false }
        ),
      ],
      default: [],
    },
    // Entered by mistake: everything went back out and it counts for nothing.
    cancelled: { type: Boolean, default: false },
    // The product's average cost around this delivery (costPrice.js).
    unitCost: { type: Number },
    stockBefore: { type: Number },
    costBefore: { type: Number },
    costAfter: { type: Number },
    // Expiry date of this delivery (batch). Batches still in stock are
    // worked out in core/products/batches.js for the expiry alert.
    expiryDate: { type: Date, default: null },
    // Purchases recorded together (one submit of the Add Purchase form)
    // share this id, so statements can show them as one order. Older
    // purchases don't have it and are grouped by day instead.
    batchId: { type: String, index: true },
  },
  { timestamps: true }
);

const Purchase =
  mongoose.models.Purchase || mongoose.model("Purchase", purchaseSchema);
export default Purchase;
