"use client";
import { Badge } from "@/components/ui/badge";
import { purchaseStatus } from "@/core/suppliers/purchaseBalance";
import { useT } from "@/core/shared/i18n/LangProvider";

const LOOK = {
  paid: ["Paid", "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400"],
  partial: ["Partially Paid", "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200"],
  unpaid: ["Unpaid", "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400"],
  returned: ["Returned", "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200"],
  cancelled: ["Cancelled", "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200"],
};
export const purchaseStatusLabel = (p) => LOOK[purchaseStatus(p)][0];

export default function PurchaseStatusBadge({ purchase, className = "" }) {
  const t = useT();
  const [label, look] = LOOK[purchaseStatus(purchase)];
  return <Badge className={`${look} ${className}`}>{t(label)}</Badge>;
}
