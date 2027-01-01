"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import React, { useState, useEffect } from "react";
import axios from "axios";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "@/core/shared/i18n/toast";
import { Loader2, ShoppingBag, Plus, Trash2, Printer } from "lucide-react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSettings, formatLL } from "@/core/shared/currency";
import { ProductSelect } from "@/components/ui/product-select";
import { useProductCache } from "@/core/products/useProductCache";
import { useModule, useModules } from "@/modules/ModulesProvider";
import { VariantChooser } from "@/modules/variants/ui/VariantChooser";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { openPrintPage } from "@/core/printing/openPrintPage";


let nextRowId = 1;
const emptyRow = () => ({ id: nextRowId++, productId: "", unitPrice: "", quantity: "1", discount: "", expiryDate: "" });

const NewPurchasePage = () => {
  const t = useT();
  const { id: companyId } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedProductId = searchParams.get("productId");

  const { data: settings } = useSettings();

  const [rows, setRows] = useState([emptyRow()]);
  const [paid, setPaid] = useState(true);
  const [taxRate, setTaxRate] = useState("");
  const [taxRateTouched, setTaxRateTouched] = useState(false);
  const [prefilled, setPrefilled] = useState(false);

  const { data: company } = useQuery({
    queryKey: ["company", companyId],
    queryFn: async () => {
      const res = await axios.get(`/api/companies/${companyId}`);
      return res.data;
    },
    enabled: !!companyId,
  });

  const hasVariants = useModule("variants");
  const hasExpiry = useModules().has("expiry");
  const hasSerials = useModules().has("serials");
  const tracksSerials = (productId) => hasSerials && !!cache.get(productId)?.extra?.serials?.track;
  const serialList = (text) => [...new Set(String(text || "").split(/[\n,;\t]+/).map((s) => s.trim().toUpperCase().replace(/\s+/g, "")).filter(Boolean))];
  // Only the products this purchase has met (searched / scanned / pre-selected).
  const cache = useProductCache();
  const products = cache.list;

  // Pre-fill the tax rate from business settings once, unless the user has
  // already changed it for this purchase.
  useEffect(() => {
    if (settings && !taxRateTouched) {
      setTaxRate(settings.taxRate?.toString() || "0");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  // Coming from a product's "Reorder from supplier" link - pre-select that
  // product in the first row once the product list has loaded.
  useEffect(() => {
    if (prefilled || !preselectedProductId) return;
    setPrefilled(true);
    cache
      .load({ ids: preselectedProductId })
      .then(([product]) => {
        if (!product) return;
        cache.loadStyle(product);
        setRows([{ id: nextRowId++, productId: product._id, unitPrice: (product.lastPurchasePrice ?? product.initialPrice)?.toString() || "", quantity: "1", discount: "", expiryDate: "" }]);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedProductId, prefilled]);

  const addRow = () => setRows((prev) => [...prev, emptyRow()]);
  const removeRow = (id) => setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));

  const updateRow = (id, field, value) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const updated = { ...row, [field]: value };
        // Prefill the unit price with the last price paid for it
        if (field === "productId") {
          const product = cache.get(value);
          updated.unitPrice = (product?.lastPurchasePrice ?? product?.initialPrice)?.toString() || "";
        }
        return updated;
      })
    );
  };

  const rowSubtotal = (row) => (parseFloat(row.unitPrice) || 0) * (parseInt(row.quantity, 10) || 0);
  const rowAfterDiscount = (row) => Math.max(0, rowSubtotal(row) - (parseFloat(row.discount) || 0));
  const rowTax = (row) => rowAfterDiscount(row) * ((parseFloat(taxRate) || 0) / 100);
  const rowTotal = (row) => rowAfterDiscount(row) + rowTax(row);

  const mutation = useMutation({
    mutationFn: async () => {
      // Each row is its own Purchase record - post them one at a time so a
      // failure partway through doesn't leave duplicate stock increments
      // from a retried Promise.all. They share one batch id so statements
      // show them as a single order.
      const batchId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      // Serial / IMEI numbers are checked before anything is saved, then
      // recorded against each purchase (with this supplier) right after it.
      for (const row of rows) {
        if (tracksSerials(row.productId) && serialList(row.serials).length) {
          await axios.post("/api/modules/serials", { productId: row.productId, serials: serialList(row.serials), dryRun: true });
        }
      }
      for (const row of rows) {
        const { data: saved } = await axios.post(`/api/companies/${companyId}/purchases`, {
          productId: row.productId,
          unitPrice: parseFloat(row.unitPrice),
          quantity: parseInt(row.quantity, 10),
          discount: parseFloat(row.discount) || 0,
          expiryDate: row.expiryDate || null,
          taxRate: parseFloat(taxRate) || 0,
          paid,
          batchId,
        });
        if (tracksSerials(row.productId) && serialList(row.serials).length) {
          await axios.post("/api/modules/serials", { productId: row.productId, serials: serialList(row.serials), supplier: companyId, purchase: saved?.purchase?._id });
        }
      }
    },
    onSuccess: () => {
      toast.success(
        rows.length > 1 ? `${rows.length} purchases recorded successfully!` : "Purchase recorded successfully!"
      );
      // Offer a label for every piece that just came in (products with a barcode).
      const counts = {};
      for (const r of rows) {
        const p = cache.get(r.productId);
        const n = parseInt(r.quantity, 10) || 0;
        if (p?.barcode && n > 0) counts[r.productId] = (counts[r.productId] || 0) + n;
      }
      const items = Object.entries(counts);
      if (items.length) setReceived(items);
      else router.push(`/dashboard/companies/${companyId}/purchases`);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || error.response?.data?.error || "Failed to record purchase");
    },
  });

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [received, setReceived] = useState(null); // [[productId, qty], ...] after saving
  const doneHref = `/dashboard/companies/${companyId}/purchases`;

  const handleSubmit = (e) => {
    e.preventDefault();

    for (const row of rows) {
      if (!row.productId) {
        toast.error("Please select a product for every row");
        return;
      }
      if (!row.unitPrice || parseFloat(row.unitPrice) <= 0) {
        toast.error("Please enter a valid unit price for every row");
        return;
      }
      if (!row.quantity || parseInt(row.quantity, 10) <= 0) {
        toast.error("Quantity must be at least 1 for every row");
        return;
      }
      if (row.discount && parseFloat(row.discount) > rowSubtotal(row)) {
        toast.error("A line's discount can't be more than its own subtotal");
        return;
      }
      const serialCount = serialList(row.serials).length;
      if (tracksSerials(row.productId) && serialCount > parseInt(row.quantity, 10)) {
        toast.error(t("{0} serial numbers for a quantity of {1}", { 0: serialCount, 1: row.quantity }));
        return;
      }
    }

    setConfirmOpen(true);
  };

  const confirmSubmit = () => {
    setConfirmOpen(false);
    mutation.mutate();
  };

  const subtotal = rows.reduce((sum, row) => sum + rowSubtotal(row), 0);
  const discountTotal = rows.reduce((sum, row) => sum + (parseFloat(row.discount) || 0), 0);
  const taxAmountTotal = rows.reduce((sum, row) => sum + rowTax(row), 0);
  const total = rows.reduce((sum, row) => sum + rowTotal(row), 0);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
      <div className="container mx-auto px-4">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-primary text-primary-foreground rounded-lg">
              <ShoppingBag className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">{t("New Purchase")}</h1>
              <p className="text-gray-600 dark:text-gray-400">
                {t("Record a restock purchase")}{company?.name ? t(" from {0}", {
                  0: company.name
                }) : ""}
              </p>
            </div>
          </div>
        </div>

        <Card className="shadow-sm border-gray-200 dark:border-gray-800">
          <CardHeader>
            <CardTitle className="text-xl">{t("Purchase Details")}</CardTitle>
            <CardDescription>{t("Select the products and enter purchase quantity and pricing")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-4">
                {rows.map((row, index) => {
                  const rowProduct = cache.get(row.productId);
                  return (
                    <div key={row.id} className="p-4 border rounded-lg bg-gray-50 dark:bg-gray-950 space-y-4">
                      <div className="flex items-center justify-between">
                        <Label className="text-sm font-medium">{t("Product")} {index + 1} *</Label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeRow(row.id)}
                          disabled={rows.length <= 1}
                          className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>

                      <ProductSelect
                        value={row.productId}
                        selected={cache.get(row.productId)}
                        load={cache.load}
                        onSelect={(product) => {
                          cache.add(product);
                          updateRow(row.id, "productId", product._id);
                          cache.loadStyle(product);
                        }}
                        placeholder={t("Select a product")}
                        renderMeta={(product) => `${t("Stock")} ${product.quantity} · ${t("cost")} $${Number(product.initialPrice || 0).toFixed(2)}${product.barcode ? ` · ${product.barcode}` : ""}`}
                      />
                      {hasVariants && row.productId && (
                        <VariantChooser product={cache.get(row.productId)} products={products} onPick={(id) => updateRow(row.id, "productId", id)} />
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-2">
                          <Label className="text-sm font-medium">{t("Unit Price ($) *")}</Label>
                          <Input
                            type="text"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={row.unitPrice}
                            onChange={(e) => updateRow(row.id, "unitPrice", e.target.value.replace(/[^0-9.]/g, ""))}
                            required
                          />
                          {rowProduct && (
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                              {t("Current cost on file: $")}{rowProduct.initialPrice?.toFixed(2)}
                            </p>
                          )}
                        </div>

                        <div className="space-y-2">
                          <Label className="text-sm font-medium">{t("Quantity Purchased *")}</Label>
                          <Input
                            type="number"
                            min="1"
                            value={row.quantity}
                            onChange={(e) => updateRow(row.id, "quantity", e.target.value)}
                            required
                          />
                        </div>

                        <div className="space-y-2">
                          <Label className="text-sm font-medium">{t("Discount ($)")}</Label>
                          <Input
                            type="text"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={row.discount}
                            onChange={(e) => updateRow(row.id, "discount", e.target.value.replace(/[^0-9.]/g, ""))}
                          />
                        </div>

                        {hasExpiry && (
                        <div className="space-y-2">
                          <Label className="text-sm font-medium">{t("Expiry Date")}</Label>
                          <Input
                            type="date"
                            value={row.expiryDate}
                            onChange={(e) => updateRow(row.id, "expiryDate", e.target.value)}
                          />
                          <p className="text-xs text-gray-500 dark:text-gray-400">{t("Optional - this delivery's expiry")}</p>
                        </div>
                        )}
                      </div>
                      {tracksSerials(row.productId) && (
                        <div className="space-y-2">
                          <Label className="text-sm font-medium">
                            {t("Serial / IMEI numbers")}{" "}
                            <span className={serialList(row.serials).length === (parseInt(row.quantity, 10) || 0) ? "text-green-600" : "text-amber-600"}>
                              ({serialList(row.serials).length}/{parseInt(row.quantity, 10) || 0})
                            </span>
                          </Label>
                          <textarea
                            rows={3}
                            value={row.serials || ""}
                            onChange={(e) => updateRow(row.id, "serials", e.target.value)}
                            placeholder={t("Scan or type one serial / IMEI per line")}
                            className="w-full rounded-md border border-input bg-transparent px-3 py-2 font-mono text-sm dark:bg-input/30"
                          />
                          <p className="text-xs text-gray-500 dark:text-gray-400">{t("Optional - saved with this supplier, so you can see later where each unit came from.")}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={addRow}
                className="flex items-center gap-2"
              >
                <Plus className="h-4 w-4" />
                {t("Add Another Product")}
              </Button>

              <Separator />

              <div className="space-y-2 max-w-xs">
                <Label htmlFor="tax-rate" className="text-sm font-medium">
                  {t("Tax Rate (%)")}
                </Label>
                <Input
                  id="tax-rate"
                  type="text"
                  value={taxRate}
                  onChange={(e) => {
                    setTaxRateTouched(true);
                    setTaxRate(e.target.value.replace(/[^0-9.]/g, ""));
                  }}
                  placeholder="0"
                />
              </div>

              <div className="flex items-center gap-3">
                <input
                  id="paid"
                  type="checkbox"
                  checked={paid}
                  onChange={(e) => setPaid(e.target.checked)}
                  className="h-4 w-4"
                />
                <Label htmlFor="paid" className="text-sm font-medium">
                  {t("Paid in full at time of purchase")}
                </Label>
              </div>
              {!paid && (
                <p className="text-xs text-amber-700 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/50 rounded-md p-2">
                  {t(
                    "This purchase is unpaid — the full total will be added to what we owe this company. You can pay it later, all at once or in parts."
                  )}
                </p>
              )}

              <div className="bg-primary/10 rounded-lg p-4 border border-primary/20 space-y-2">
                <div className="flex justify-between items-center text-sm text-gray-800 dark:text-gray-200">
                  <span>{t("Subtotal")}</span>
                  <span>${subtotal.toFixed(2)}</span>
                </div>
                {discountTotal > 0 && (
                  <div className="flex justify-between items-center text-sm text-amber-700">
                    <span>{t("Discount")}</span>
                    <span>-${discountTotal.toFixed(2)}</span>
                  </div>
                )}
                {taxAmountTotal > 0 && (
                  <div className="flex justify-between items-center text-sm text-gray-800 dark:text-gray-200">
                    <span>{t("Tax (")}{parseFloat(taxRate) || 0}%)</span>
                    <span>+${taxAmountTotal.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2 border-t border-primary/20">
                  <span className="text-lg font-semibold text-gray-800 dark:text-gray-200">{t("Total Amount:")}</span>
                  <span className="text-2xl font-bold text-gray-800 dark:text-gray-200">${total.toFixed(2)}</span>
                </div>
                {settings?.dollarRate > 0 && (
                  <div className="flex justify-between items-center text-sm text-gray-800 dark:text-gray-200">
                    <span>≈</span>
                    <span>{formatLL(total, settings.dollarRate)}</span>
                  </div>
                )}
                {!paid && (
                  <div className="flex justify-between items-center pt-2 text-sm">
                    <span className="text-amber-700">{t("Added to company debt")}</span>
                    <Badge variant="destructive">+${total.toFixed(2)}</Badge>
                  </div>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <Link href={`/dashboard/companies/${companyId}`} className="flex-1">
                  <Button type="button" variant="outline" className="w-full">
                    {t("Cancel")}
                  </Button>
                </Link>
                <Button
                  type="submit"
                  disabled={mutation.isPending}
                  className="flex-1"
                >
                  {mutation.isPending ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="animate-spin h-4 w-4" />
                      {t("Recording Purchase...")}
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <ShoppingBag className="h-4 w-4" />
                      {t("Record Purchase")}
                    </span>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
      <Modal open={!!received} onClose={() => router.push(doneHref)} title={t("Purchase recorded")} description={t("Print a barcode label for each piece that came in?")}>
        {received && (
          <div className="space-y-3">
            <ul className="max-h-52 space-y-1 overflow-y-auto text-sm">
              {received.map(([id, n]) => (
                <li key={id} className="flex justify-between gap-3 border-b border-gray-100 py-1 dark:border-gray-800">
                  <span className="truncate">{cache.get(id)?.name}</span>
                  <span className="font-semibold tabular-nums">× {n}</span>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" data-keep-label onClick={() => router.push(doneHref)}>
                {t("Not now")}
              </Button>
              <Button
                data-keep-label
                className="flex items-center gap-1.5"
                onClick={() => {
                  openPrintPage(`/print/labels?items=${received.map(([id, n]) => `${id}:${n}`).join(",")}`);
                  router.push(doneHref);
                }}
              >
                <Printer className="h-4 w-4" /> {t("Print {0} labels", { 0: received.reduce((a, [, n]) => a + n, 0) })}
              </Button>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t("Record purchase?")}
        description={t(
          "Record {0} for ${1}? Stock will increase and the company's balance will be updated.",
          {
            0: rows.length > 1 ? "these purchases" : "this purchase",
            1: total.toFixed(2)
          }
        )}
        confirmLabel={t("Record Purchase")}
        variant="default"
        onConfirm={confirmSubmit}
        loading={mutation.isPending}
      />
    </div>
  );
};

export default NewPurchasePage;
