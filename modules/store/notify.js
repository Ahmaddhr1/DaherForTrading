// Tells the shop a new online order arrived: an email to every owner with
// an email address (and any extra addresses in Settings -> Website ->
// Checkout). Runs after the buyer already got their confirmation, and never
// fails the order - a mail problem is only logged.
import Order from "@/core/orders/models/Orders";
import Admin from "@/core/platform/models/Admin";
import { sendNewOrderEmail } from "@/core/platform/mailer";
import StoreSettings from "./models/StoreSettings";

export async function notifyNewOrder(orderId, appUrl) {
  try {
    const [order, settings, owners] = await Promise.all([
      Order.findById(orderId).lean(),
      StoreSettings.findOne({ key: "store" }).lean(),
      Admin.find({ role: "owner", email: { $nin: [null, ""] } }).select("email").lean(),
    ]);
    if (!order || settings?.notify?.email === false) return { sent: 0 };
    const to = [...new Set([...owners.map((a) => a.email), ...(settings?.notify?.emails || [])].filter(Boolean))];
    if (!to.length) return { sent: 0 };
    const note = (order.notes || "").match(/Note: (.+)/)?.[1] || "";
    await sendNewOrderEmail({
      to: to.join(", "),
      shopName: settings?.name || "",
      number: String(order._id).slice(-6).toUpperCase(),
      name: order.customerNameText,
      phone: order.contactPhone,
      address: order.contactAddress,
      notes: note,
      lines: order.products.map((p) => ({ name: p.name, quantity: p.quantity, amount: Number(p.price) * Number(p.quantity) - Number(p.discount || 0) })),
      total: order.total,
      link: `${String(appUrl || "").replace(/\/+$/, "")}/dashboard/orders/${order._id}`,
    });
    return { sent: to.length };
  } catch (err) {
    console.error("[store] new-order email failed:", err.message);
    return { sent: 0, error: err.message };
  }
}
