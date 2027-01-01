"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import CashOrCredit from "@/components/payments/CashOrCredit";
import { MONEY_QUERIES } from "@/components/payments/MoneyForm";
import { netQuantity, netTotal, paidOn, returnValue } from "@/core/suppliers/purchaseBalance";
import { toast } from "@/core/shared/i18n/toast";
import { useT } from "@/core/shared/i18n/LangProvider";

const usd = (n) => `$${Number(n || 0).toFixed(2)}`;

// mode "return": some or all of the goods go back to the supplier.
// mode "cancel": the purchase was entered by mistake, undo all of it.
export default function ReturnPurchaseDialog({ purchase, mode, onClose }) {
  const t = useT();
  const queryClient = useQueryClient();
  const cancel = mode === "cancel";
  const can = netQuantity(purchase);
  const [quantity, setQuantity] = useState(cancel ? String(can) : "");
  const [reason, setReason] = useState("");
  const [cash, setCash] = useState(true);
  const [unitIds, setUnitIds] = useState([]);
  const qty = Math.min(can, parseInt(quantity, 10) || 0);
  const value = qty > 0 ? returnValue(purchase, qty) : 0;
  // Money we had already paid for what goes back.
  const paidBack = Math.max(0, Math.round((paidOn(purchase) - (netTotal(purchase) - value)) * 100) / 100);
  const units = purchase.units || [];
  const mustPick = !cancel && qty > 0 ? Math.min(units.length, qty) : 0;
  const choose = mustPick > 0 && mustPick < units.length;

  const mutation = useMutation({
    mutationFn: () => axios.post(`/api/purchases/${purchase._id}/return`, { cancel, quantity: qty, cashBack: paidBack > 0 && cash, reason, unitIds }),
    onSuccess: () => {
      toast.success(cancel ? "Purchase cancelled" : "Return to supplier recorded");
      MONEY_QUERIES.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
      onClose();
    },
    onError: (e) => toast.error(e.response?.data?.message || "Failed to record the return"),
  });

  return (
    <Modal
      open
      onClose={onClose}
      title={cancel ? t("Cancel this purchase?") : t("Return to supplier")}
      description={<><bdi dir="ltr">{purchase.quantity} × {purchase.productName}</bdi> · <bdi>{purchase.company?.name || ""}</bdi></>}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (qty > 0 && !mutation.isPending) mutation.mutate();
        }}
      >
        {cancel ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {t("Use this when it was entered by mistake. {0} units leave your stock, {1} comes off your purchases, and the cost price goes back to what it was.", { 0: can, 1: usd(value) })}
          </p>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="back-qty">{t("How many are going back?")}</Label>
            <Input id="back-qty" type="number" inputMode="numeric" min="1" max={can} value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="0" autoFocus />
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("Up to {0}", { 0: can })}</p>
          </div>
        )}

        {choose && (
          <div className="space-y-1.5 rounded-md border border-gray-200 p-2 dark:border-gray-800">
            <p className="text-xs font-medium text-gray-600 dark:text-gray-300">{t("Which serial numbers go back?")}</p>
            <div className="flex flex-wrap gap-1.5">
              {units.map((u) => {
                const on = unitIds.includes(u._id);
                return (
                  <button
                    key={u._id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setUnitIds((ids) => (on ? ids.filter((x) => x !== u._id) : [...ids, u._id]))}
                    className={`ltr-text rounded-md border px-2 py-1 font-mono text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "border-gray-300 dark:border-gray-700"}`}
                  >
                    {u.serial}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {paidBack > 0 && (
          <CashOrCredit
            cash={cash}
            onChange={setCash}
            title={t("You already paid {0} for this. What happens to it?", { 0: usd(paidBack) })}
            cashLabel={t("They give the money back")}
            creditLabel={t("Keep as credit with them")}
          />
        )}

        <div className="space-y-2">
          <Label htmlFor="back-reason">{t("Reason (optional)")}</Label>
          <Input id="back-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>

        <div className="flex items-center justify-between rounded-lg bg-gray-50 p-4 dark:bg-gray-950">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{cancel ? t("Taken off your purchases") : t("Value of the return")}</span>
          <span className="font-bold text-gray-900 dark:text-gray-100">{usd(value)}</span>
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            {t("Go back")}
          </Button>
          <Button type="submit" variant={cancel ? "destructive" : "default"} disabled={!(qty > 0) || mutation.isPending || (choose && unitIds.length !== mustPick)}>
            {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : cancel ? t("Cancel purchase") : t("Return to supplier")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
