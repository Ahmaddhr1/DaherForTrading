"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "@/core/shared/i18n/toast";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import { useModule } from "@/modules/ModulesProvider";
import CashOrCredit from "@/components/payments/CashOrCredit";
import { returnedPerLine, lineRefund, returnRefund, perUnit } from "@/core/orders/returnMath";

const NONE = [];

export default function ProcessReturnModal({ open, onClose, order }) {
  const t = useT();
  const [quantities, setQuantities] = useState({});
  const [reason, setReason] = useState("");
  const [restocked, setRestocked] = useState(true);
  const [unitIds, setUnitIds] = useState([]);
  const [cash, setCash] = useState(false);
  const queryClient = useQueryClient();
  const hasSerials = useModule("serials");
  // Serial / IMEI units sold on this order: tick the ones that came back.
  const { data: soldUnits = [] } = useQuery({
    queryKey: ["serials", "order", order?._id],
    queryFn: async () => (await axios.get(`/api/modules/serials/order/${order._id}`)).data.units,
    enabled: open && hasSerials && !!order?._id,
  });

  const { data } = useQuery({
    queryKey: ["order-returns", order?._id],
    queryFn: async () => (await axios.get(`/api/orders/${order._id}/returns`)).data,
    enabled: open && !!order?._id,
  });
  const existingReturns = data?.returns || NONE;

  const back = useMemo(() => returnedPerLine(order?.products || [], existingReturns), [order, existingReturns]);

  // One row per order line (the same product can be on two). A line sold by
  // the piece is returned in pieces.
  const returnableLines = useMemo(
    () =>
      (order?.products || [])
        .map((item, line) => {
          const unit = perUnit(item);
          const remaining = Math.round((item.quantity - back[line]) * unit * 1e4) / 1e4;
          return { ...item, line, key: String(line), remaining, unit, unitPrice: lineRefund(item, order.taxRate, 1 / unit) };
        })
        .filter((item) => item.remaining > 0.0001),
    [order, back]
  );
  const asked = (item) => Math.min(item.remaining, parseInt(quantities[item.key], 10) || 0);
  // Serial numbers go with the product, whichever line it's on.
  const returning = (product) => returnableLines.some((l) => String(l.productId) === String(product) && asked(l) > 0);

  const taken = [];
  for (const item of returnableLines) taken[item.line] = asked(item) / item.unit;
  const totalRefund = returnableLines.some((item) => asked(item) > 0)
    ? returnRefund(order, back, taken, existingReturns.reduce((n, r) => n + (r.totalRefundAmount || 0), 0))
    : 0;

  // They paid for part of what comes back: give it in cash or keep it as credit.
  const debt = order?.customer?.debt;
  const credit = typeof debt === "number" ? Math.min(totalRefund, Math.max(0, Math.round((totalRefund - debt) * 100) / 100)) : 0;

  const mutation = useMutation({
    mutationFn: async () => {
      const items = returnableLines
        .map((item) => ({
          productId: item.productId,
          name: item.name,
          line: item.line,
          quantity: parseInt(quantities[item.key], 10) || 0,
        }))
        .filter((item) => item.quantity > 0);

      return (
        await axios.post(`/api/orders/${order._id}/returns`, { items, reason, restocked, unitIds, cashBack: credit > 0 && cash })
      ).data;
    },
    onSuccess: () => {
      toast.success("Return processed");
      queryClient.invalidateQueries({ queryKey: ["order-returns", order._id] });
      queryClient.invalidateQueries({ queryKey: ["order", order._id] });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["payments-history"] });
      if (order?.customer?._id) {
        queryClient.invalidateQueries({ queryKey: ["customer", order.customer._id] });
      }
      setQuantities({});
      setReason("");
      setUnitIds([]);
      queryClient.invalidateQueries({ queryKey: ["serials"] });
      onClose();
    },
    onError: (error) => toast.error(error.response?.data?.error || "Failed to process return"),
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const hasAnyQuantity = returnableLines.some((item) => (parseInt(quantities[item.key], 10) || 0) > 0);
    if (!hasAnyQuantity) {
      toast.error("Enter a quantity to return for at least one item");
      return;
    }
    mutation.mutate();
  };

  if (!order) return null;

  return (
    <Modal open={open} onClose={onClose} title={t("Process Return")} description={t("Record stock a customer sent back")}>
      {returnableLines.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400 py-4 text-center">
          {t("Every item on this order has already been fully returned.")}
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-3">
            {returnableLines.map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{item.name}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">${item.unitPrice.toFixed(2)} {item.soldPieces ? t("per piece ·") : t("each ·")} {item.remaining} {item.soldPieces ? t("pcs") + " " : ""}{t("returnable")}
                  </p>
                </div>
                <Input
                  type="number"
                  min="0"
                  max={item.remaining}
                  value={quantities[item.key] || ""}
                  onChange={(e) =>
                    setQuantities((q) => ({ ...q, [item.key]: e.target.value }))
                  }
                  className="w-20 text-center shrink-0"
                  placeholder="0"
                />
              </div>
            ))}
            {soldUnits.filter((u) => u.status === "sold" && returning(u.product)).length > 0 && (
              <div className="space-y-1.5 rounded-md border border-gray-200 p-2 dark:border-gray-800">
                <p className="text-xs font-medium text-gray-600 dark:text-gray-300">{t("Which serial numbers came back?")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {soldUnits
                    .filter((u) => u.status === "sold" && returning(u.product))
                    .map((u) => {
                      const on = unitIds.includes(u._id);
                      return (
                        <button
                          key={u._id}
                          type="button"
                          onClick={() => setUnitIds((ids) => (on ? ids.filter((x) => x !== u._id) : [...ids, u._id]))}
                          className={`rounded-md border px-2 py-1 font-mono text-xs ltr-text ${on ? "border-primary bg-primary text-primary-foreground" : "border-gray-300 dark:border-gray-700"}`}
                        >
                          {u.serial}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="return-reason">{t("Reason (optional)")}</Label>
            <Input
              id="return-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("e.g. Wrong item, customer changed their mind")}
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
            <input
              type="checkbox"
              checked={restocked}
              onChange={(e) => setRestocked(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 accent-primary"
            />
            {t("Add returned items back to inventory")}
          </label>

          {credit > 0 && (
            <CashOrCredit
              cash={cash}
              onChange={setCash}
              title={t("They already paid {0} of this. What happens to it?", { 0: `$${credit.toFixed(2)}` })}
              cashLabel={t("Give it back in cash")}
              creditLabel={t("Keep it as their credit")}
            />
          )}

          <div className="bg-gray-50 dark:bg-gray-950 rounded-lg p-4 flex items-center justify-between">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{credit > 0 ? t("Refund") : t("Refund (reduces debt)")}</span>
            <span className="font-bold text-green-600">${totalRefund.toFixed(2)}</span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
              {t("Cancel")}
            </Button>
            <Button type="submit" disabled={mutation.isPending || !returnableLines.some((item) => asked(item) > 0)}>
              {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("Process Return")}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
