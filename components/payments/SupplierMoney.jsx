"use client";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Building2, Loader2, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { MoneyDialog, MoneyForm } from "@/components/payments/MoneyForm";
import { dueOn } from "@/core/suppliers/purchaseBalance";
import { useT } from "@/core/shared/i18n/LangProvider";

const usd = (n) => `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// What we owe a company (or, below 0, what they owe us) and its money form.
function useSupplierForm(company) {
  const t = useT();
  const debt = Number(company?.debt || 0);
  const refund = debt < 0;
  return {
    max: Math.abs(debt),
    maxLabel: refund ? t("They owe you") : t("You owe them"),
    leftLabel: t("Left after this"),
    hint: refund ? null : t("Pay all of it or just a part. The oldest purchases are paid first."),
    confirmLabel: refund ? t("Record money received") : t("Record payment"),
    success: refund ? "Money received recorded" : "Supplier payment recorded",
    save: (amount) => axios.post("/api/supplier-payments", { companyId: company._id, amount, refund }),
  };
}

// Pay one company, from its page.
export function PayCompanyDialog({ open, onClose, company }) {
  const t = useT();
  const form = useSupplierForm(company);
  return <MoneyDialog open={open} onClose={onClose} title={company.debt < 0 ? t("Money back from {0}", { 0: company.name }) : t("Pay {0}", { 0: company.name })} {...form} />;
}

// Pay one purchase, all or part of it.
export function PayPurchaseDialog({ purchase, companyName, onClose }) {
  const t = useT();
  if (!purchase) return null;
  return (
    <MoneyDialog
      open
      onClose={onClose}
      title={t("Pay {0}", { 0: companyName || "" })}
      description={<bdi dir="ltr">{purchase.quantity} × {purchase.productName}</bdi>}
      max={dueOn(purchase)}
      maxLabel={t("Left to pay")}
      leftLabel={t("Left after this")}
      hint={t("Pay all of it or just a part.")}
      confirmLabel={t("Record payment")}
      success="Supplier payment recorded"
      save={(amount) => axios.put(`/api/purchases/${purchase._id}/markpaid`, { amount })}
    />
  );
}

// Payments tab: pick the company, then the amount. Opens on the companies
// we owe the most.
export function PaySupplierModal({ open, onClose }) {
  const t = useT();
  return (
    <Modal open={open} onClose={onClose} title={t("Pay a supplier")} description={t("Pick a company and enter how much you paid")} maxWidth="max-w-xl">
      <PickAndPay onClose={onClose} />
    </Modal>
  );
}

function PickAndPay({ onClose }) {
  const t = useT();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [company, setCompany] = useState(null);
  const form = useSupplierForm(company);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);
  const { data, isLoading } = useQuery({
    queryKey: ["companies", "to-pay", search],
    queryFn: async () => (await axios.get("/api/companies", { params: { search: search || undefined, debtFilter: search ? undefined : "hasDebt", sort: "debtDesc", limit: 8 } })).data.companies,
    enabled: !company,
  });

  if (company) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/10 p-3">
          <span className="flex min-w-0 items-center gap-2 font-semibold text-gray-900 dark:text-gray-100">
            <Building2 className="h-5 w-5 shrink-0 text-primary" />
            <bdi className="min-w-0 break-words">{company.name}</bdi>
          </span>
          <Button variant="ghost" size="sm" onClick={() => setCompany(null)}>
            {t("Change")}
          </Button>
        </div>
        {company.debt ? <MoneyForm key={company._id} {...form} onDone={onClose} /> : <p className="py-6 text-center font-medium text-green-700 dark:text-green-400">{t("You don't owe this company anything.")}</p>}
      </div>
    );
  }
  return (
    <div>
      <div className="relative">
        <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder={t("Search by company name...")} className="ps-10" autoFocus />
      </div>
      <div className="mt-3 max-h-72 divide-y overflow-y-auto rounded-lg border">
        {isLoading ? (
          <Loader2 className="mx-auto my-5 h-5 w-5 animate-spin text-gray-400" />
        ) : !data?.length ? (
          <p className="p-5 text-center text-sm text-gray-500 dark:text-gray-400">{search ? t("No companies found") : t("You don't owe any supplier right now.")}</p>
        ) : (
          data.map((c) => (
            <button key={c._id} type="button" onClick={() => setCompany(c)} className="flex w-full items-center justify-between gap-3 p-3 text-start hover:bg-gray-50 dark:hover:bg-gray-800/60">
              <bdi className="min-w-0 break-words font-medium text-gray-900 dark:text-gray-100">{c.name}</bdi>
              <Badge variant={c.debt > 0 ? "destructive" : "outline"}>{c.debt < 0 ? t("They owe you {0}", { 0: usd(-c.debt) }) : usd(c.debt)}</Badge>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
