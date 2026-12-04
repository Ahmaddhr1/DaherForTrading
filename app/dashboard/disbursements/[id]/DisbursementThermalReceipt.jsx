"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";
import BusinessHeading from "@/components/BusinessHeading";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { format } from "@/core/shared/i18n/date";
import { useSettings, formatLL } from "@/core/shared/currency";

// Same narrow 80mm thermal-receipt look as the order/purchase receipts,
// simplified for a disbursement: it's a single internal expense, not a
// sale or a restock, so there's no discount, no tax, and no customer/
// company debt to show - it's always "Paid" since the money has already
// gone out by the time the record exists.
export default function DisbursementThermalReceipt({ disbursement }) {
  const t = useT();
  const [mounted, setMounted] = useState(false);
  const { data: settings } = useSettings();

  useEffect(() => setMounted(true), []);

  if (!mounted || !disbursement) return null;

  const dollarRate = settings?.dollarRate;

  return createPortal(
    <div id="thermal-receipt-root">
      <div className="thermal-receipt ml-[1mm] w-[70mm] px-[2mm] py-2 font-mono text-[13px] font-normal leading-snug text-black bg-white">
        <div className="text-center mb-2">
          <BusinessHeading />
          <p>{t("Disbursement Receipt")}</p>
        </div>

        <div className="thermal-rule my-1" />

        <p>{t("Disbursement #")}{disbursement._id?.slice(-6).toUpperCase()}</p>
        <p>{format(new Date(disbursement.createdAt), "MMM d, yyyy h:mm a")}</p>
        <p>{t("Category:")} {t(disbursement.category)}</p>

        <div className="thermal-rule my-1" />

        <div className="flex justify-between">
          <span>{t(disbursement.description)}</span>
        </div>
        <div className="flex justify-between">
          <span>{t("1 x $")}{Number(disbursement.amount).toFixed(2)}</span>
          <span>${Number(disbursement.amount).toFixed(2)}</span>
        </div>

        <div className="thermal-rule my-1" />

        <div className="flex justify-between font-bold">
          <span>{t("TOTAL")}</span>
          <span>${Number(disbursement.amount).toFixed(2)}</span>
        </div>
        {dollarRate > 0 && (
          <div className="flex justify-between">
            <span>≈</span>
            <span>{formatLL(disbursement.amount, dollarRate)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold">
          <span>{t("Status")}</span>
          <span>{t("PAID")}</span>
        </div>

        <div className="thermal-rule my-1" />

        <p className="text-center mt-2">{t("For internal records")}</p>
      </div>
    </div>,
    document.body
  );
}
