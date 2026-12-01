"use client";
import { deliveryInfo } from "@/core/orders/delivery";
import { t, dateLocale } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import FoldMenu from "@/components/ui/fold-menu";
import { Truck } from "lucide-react";
import OrderActions from "./OrderActions";
import OrderCustomerName from "./OrderCustomerName";
import { orderNumber } from "@/core/orders/orderNumber";

// One card design for orders everywhere in the Orders tab (All Orders on
// mobile, Today's, Pending, Partially Paid). Status drives the left accent
// colour and badge; the order number is always shown so it can be matched
// against invoices/payments and searched for.
export const ORDER_STATUS_STYLES = {
  paid: {
    label: "Paid",
    accent: "border-s-green-500",
    badge: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  },
  pending: {
    label: "Pending",
    accent: "border-s-amber-500",
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  },
  partiallyPaid: {
    label: "Partially Paid",
    accent: "border-s-orange-500",
    badge: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300",
  },
  draft: {
    label: "Draft",
    accent: "border-s-gray-400",
    badge: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  },
};

export function OrderStatusBadge({ status }) {
  const t = useT();
  const style = ORDER_STATUS_STYLES[status] || ORDER_STATUS_STYLES.draft;
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}>
      {t(style.label)}
    </span>
  );
}

const money = (n) =>
  `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// `actions`: custom footer/menu content. When omitted, the standard
// OrderActions buttons are shown.
const OrderCard = ({ order, onStatusUpdate, actions }) => {
  const t = useT();
  const style = ORDER_STATUS_STYLES[order.status] || ORDER_STATUS_STYLES.draft;
  const itemsCount = order.products?.length || 0;
  const paid = order.amountpaid || 0;
  const paidPct = order.total > 0 ? Math.min(100, Math.round((paid / order.total) * 100)) : 0;
  const created = new Date(order.createdAt);

  const row = (label, value) => (
    <div className="m-row"><span>{label}</span><span>{value}</span></div>
  );
  return (
    <div className="m-card">
      <div className="m-card-head">
        <h3 className="m-card-title"><OrderCustomerName order={order} /></h3>
        <div className="m-fold-slot">{actions ?? <FoldMenu><OrderActions order={order} onStatusUpdate={onStatusUpdate} /></FoldMenu>}</div>
      </div>
      {row(t("Order #"), <span className="font-mono">#{orderNumber(order._id)}</span>)}
      {row(t("Total"), <b>{money(order.total)}</b>)}
      {row(t("Status"), <OrderStatusBadge status={order.status} />)}
      {row(t("Date"), `${created.toLocaleDateString(dateLocale())} · ${created.toLocaleTimeString(dateLocale() || [], { hour: "2-digit", minute: "2-digit" })}`)}
      {row(t("Items"), `${itemsCount} ${itemsCount === 1 ? t("item") : t("items")}`)}
      {deliveryInfo(order.deliveryStatus) && row(t("Delivery"), (
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${deliveryInfo(order.deliveryStatus).style}`}>
          <Truck className="h-3 w-3" />{t(deliveryInfo(order.deliveryStatus).label)}
        </span>
      ))}
      {order.status === "partiallyPaid" && (
        <div className="mt-2">
          <div className="h-1.5 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
            <div className="h-full rounded-full bg-orange-500" style={{ width: `${paidPct}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-xs">
            <span className="text-gray-600 dark:text-gray-400">{t("Paid")} {money(paid)}</span>
            <span className="font-medium text-orange-600">{t("Remaining")} {money(order.remainingBalance)}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default OrderCard;
