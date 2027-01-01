"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/core/shared/i18n/toast";
import { useT } from "@/core/shared/i18n/LangProvider";

const usd = (n) => `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Everything a payment or refund can change on screen.
export const MONEY_QUERIES = ["company", "companies", "company-purchases", "purchase", "supplier-payments", "customer", "customers", "payments-history", "products"];

// An amount up to `max` (filled in with all of it), and what's left after.
// save(amount): does the request; its rejection is shown as the error.
export function MoneyForm({ max, maxLabel, leftLabel, hint, confirmLabel, success, save, onDone }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(String(max));
  const n = Math.round((parseFloat(amount) || 0) * 100) / 100;
  const valid = n > 0 && n <= max + 0.005;
  const mutation = useMutation({
    mutationFn: () => save(n),
    onSuccess: () => {
      toast.success(success);
      MONEY_QUERIES.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
      onDone();
    },
    onError: (e) => toast.error(e.response?.data?.message || e.response?.data?.error || "Failed to record payment"),
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !mutation.isPending) mutation.mutate();
      }}
    >
      <div className="space-y-2">
        <label htmlFor="money-amount" className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {t("Amount ($)")}
        </label>
        <Input id="money-amount" type="number" inputMode="decimal" min="0" max={max} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        {hint && <p className="text-xs text-gray-500 dark:text-gray-400">{hint}</p>}
      </div>
      <div className="space-y-2 rounded-lg bg-gray-50 p-4 text-sm dark:bg-gray-950">
        <div className="flex justify-between">
          <span className="text-gray-600 dark:text-gray-400">{maxLabel}</span>
          <span className="font-medium text-gray-900 dark:text-gray-100">{usd(max)}</span>
        </div>
        <div className="flex justify-between">
          <span className="font-medium text-gray-700 dark:text-gray-300">{leftLabel}</span>
          <span className="font-bold text-gray-900 dark:text-gray-100">{usd(Math.max(0, max - n))}</span>
        </div>
      </div>
      {n > max + 0.005 && <p className="text-sm text-red-600">{t("The most you can enter is {0}", { 0: usd(max) })}</p>}
      <Button type="submit" className="w-full" disabled={!valid || mutation.isPending}>
        {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : confirmLabel}
      </Button>
    </form>
  );
}

export function MoneyDialog({ open, onClose, title, description, ...form }) {
  return (
    <Modal open={open} onClose={onClose} title={title} description={description} maxWidth="max-w-md">
      <MoneyForm {...form} onDone={onClose} />
    </Modal>
  );
}
