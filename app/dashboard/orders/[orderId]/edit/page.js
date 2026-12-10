"use client";
import { boxQty, round2, formatStock } from "@/core/products/pieces";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";
import BarcodeScanInput from "@/components/BarcodeScanInput";

import React, { useEffect, useState } from "react";
import axios from "axios";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PageHeaderSkeleton, ListSkeleton } from "@/components/ui/skeleton-patterns";
import { toast } from "@/core/shared/i18n/toast";
import { Loader2, Plus, Trash2, PencilLine, CheckCircle, Layers, Gift, PackagePlus, StickyNote } from "lucide-react";
import Link from "next/link";
import { useSettings, formatLL } from "@/core/shared/currency";
import { ProductSelect } from "@/components/ui/product-select";
import { useProductCache } from "@/core/products/useProductCache";
import { useModule } from "@/modules/ModulesProvider";
import { VariantChooser } from "@/modules/variants/ui/VariantChooser";
import { getTierPrice, getTierLabel } from "@/core/products/priceTiers";
import OrderCustomerName from "../../components/OrderCustomerName";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useHasPermission } from "@/core/platform/useHasPermission";

let rowIdCounter = 1;

export default function EditOrderPage() {
  const t = useT();
  const heldOf = (p) => (order?.source === "store" && order?.status === "draft" ? 0 : p?.held || 0);
  const { orderId } = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: settings } = useSettings();

  // An owner, or an employee granted canOverrideOrderPricing, can price a
  // catalog product away from its tier price or price a custom item at
  // all - see priceOrderItems in the orders API, which enforces this
  // server-side too, not just here.
  const { data: me } = useQuery({
    queryKey: ["admin", "me"],
    queryFn: async () => (await axios.get("/api/admin/me")).data,
  });
  const isOwner = me?.role === "owner";
  const { hasPermission: canOverridePricing } = useHasPermission("canOverrideOrderPricing");
  const canOverride = isOwner || canOverridePricing;
  const { hasPermission: canFinalizeOrders } = useHasPermission("canFinalizeOrders");
  const { hasPermission: canEditOrders } = useHasPermission("canEditOrders");

  // Only the products on this order plus the ones searched / scanned.
  const cache = useProductCache();
  const products = cache.list;
  const hasVariants = useModule("variants");
  const [orderRows, setOrderRows] = useState([]);
  const [taxRate, setTaxRate] = useState("0");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);

  const { data: order, isLoading: isLoadingOrder } = useQuery({
    queryKey: ["order", orderId],
    queryFn: async () => {
      const res = await axios.get(`/api/orders/${orderId}`);
      return res.data;
    },
    enabled: !!orderId,
  });

  // Load the products already on the order (and their other sizes/colors).
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  useEffect(() => {
    if (!order) return;
    const ids = [...new Set((order.products || []).map((p) => String(p.productId?._id || p.productId || "")).filter(Boolean))];
    (async () => {
      try {
        const loaded = ids.length ? await cache.load({ ids: ids.join(",") }) : [];
        const groups = [...new Set(loaded.map((p) => p.extra?.variant?.group).filter(Boolean).map(String))];
        await Promise.all(groups.map((g) => cache.load({ group: g }).catch(() => [])));
      } catch {
      } finally {
        setIsLoadingProducts(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?._id]);

  const priceTier = order?.customer?.priceTier || 1;

  useEffect(() => {
    if (order?.products?.length) {
      setOrderRows(
        order.products.map((p) => ({
          id: rowIdCounter++,
          isCustom: !!p.isCustom,
          productId: p.productId?._id || p.productId || "",
          customName: p.isCustom ? p.name : "",
          quantity: p.soldPieces || p.quantity,
          unit: p.soldPieces ? "piece" : "box",
          price: p.price.toString(),
          discount: p.discount ? p.discount.toString() : "",
          free: !!p.free,
        }))
      );
      setTaxRate(order.taxRate?.toString() || "0");
      setNotes(order.notes || "");
    }
  }, [order]);

  const addProductRow = () => {
    setOrderRows((rows) => [
      ...rows,
      { id: rowIdCounter++, isCustom: false, productId: "", customName: "", quantity: 1, unit: "box", price: "", discount: "", free: false },
    ]);
  };

  // Without canOverrideOrderPricing, a custom item can only ever be added
  // as a giveaway (free) - pricing something outside the catalog needs
  // that permission, enforced again server-side.
  const addCustomRow = () => {
    setOrderRows((rows) => [
      ...rows,
      { id: rowIdCounter++, isCustom: true, productId: "", customName: "", quantity: 1, unit: "box", price: "", discount: "", free: !canOverride },
    ]);
  };

  const removeProductRow = (id) => {
    setOrderRows((rows) => (rows.length > 1 ? rows.filter((row) => row.id !== id) : rows));
  };

  const handleRowChange = (id, field, value) => {
    setOrderRows((rows) =>
      rows.map((row) => {
        if (row.id !== id) return row;
        const updatedRow = { ...row };
        if (field === "productId") {
          updatedRow.productId = value;
          const selectedProduct = cache.get(value);
          if (selectedProduct && !updatedRow.free) {
            const tierPrice = getTierPrice(selectedProduct, priceTier);
            updatedRow.price = tierPrice.toString();
            // Pre-fill the line's $ discount from the product's own default
            // discount % - still just a starting point, editable afterward.
            const discountPercent = Number(selectedProduct.discount) || 0;
            const lineSubtotal = tierPrice * (updatedRow.quantity || 1);
            updatedRow.discount = discountPercent > 0 ? (Math.round(lineSubtotal * (discountPercent / 100) * 100) / 100).toString() : "";
          }
        } else if (field === "customName") {
          updatedRow.customName = value;
        } else if (field === "unit") {
          updatedRow.unit = value;
          updatedRow.quantity = 1;
        } else if (field === "quantity") {
          updatedRow.quantity = parseInt(value) || 1;
        } else if (field === "price") {
          if (!canOverride) return row; // price is locked without canOverrideOrderPricing
          updatedRow.price = value.replace(/[^0-9.]/g, "");
        } else if (field === "discount") {
          updatedRow.discount = value.replace(/[^0-9.]/g, "");
        } else if (field === "free") {
          updatedRow.free = value;
          if (value) {
            updatedRow.price = "0";
          } else if (!updatedRow.isCustom) {
            const selectedProduct = cache.get(updatedRow.productId);
            updatedRow.price = selectedProduct ? getTierPrice(selectedProduct, priceTier).toString() : "";
          } else {
            updatedRow.price = "";
          }
        }
        return updatedRow;
      })
    );
  };

  // Barcode scanner: an existing line of that product gets +1, otherwise it
  // fills the empty line or adds a new one.
  const [pendingScan, setPendingScan] = useState(null);
  const handleScan = async (code) => {
    const product = (await cache.load({ barcode: code }).catch(() => []))[0];
    if (product) await cache.loadStyle(product);
    if (!product) {
      toast.error(t("No product with barcode {0}", { 0: code }));
      return;
    }
    const existing = orderRows.find((r) => !r.isCustom && r.productId === product._id);
    if (existing) {
      handleRowChange(existing.id, "quantity", String((existing.quantity || 1) + 1));
      return;
    }
    const empty = orderRows.find((r) => !r.isCustom && !r.productId);
    if (empty) {
      handleRowChange(empty.id, "productId", product._id);
      return;
    }
    setPendingScan(product._id);
    addProductRow();
  };
  useEffect(() => {
    if (!pendingScan) return;
    const empty = orderRows.find((r) => !r.isCustom && !r.productId);
    if (empty) {
      handleRowChange(empty.id, "productId", pendingScan);
      setPendingScan(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderRows, pendingScan]);

  // Boxes a row stands for (a piece row counts pieces / pieces-per-box) and its money.
  const rowBoxes = (row) => boxQty(row, cache.get(row.productId)?.piecesPerBox);
  const rowMoney = (row) => {
    const m = (parseFloat(row.price) || 0) * rowBoxes(row);
    return row.unit === "piece" ? round2(m) : m;
  };
  const calculateSubtotal = () => orderRows.reduce((total, row) => total + rowMoney(row), 0);
  const calculateDiscountTotal = () =>
    orderRows.reduce((total, row) => total + (parseFloat(row.discount) || 0), 0);
  const calculateAfterDiscount = () => Math.max(0, calculateSubtotal() - calculateDiscountTotal());
  const calculateTaxAmount = () => calculateAfterDiscount() * ((parseFloat(taxRate) || 0) / 100);
  const calculateTotal = () => calculateAfterDiscount() + calculateTaxAmount();

  const isDraft = order?.status === "draft";

  const validateRows = () => {
    for (const row of orderRows) {
      if (row.isCustom) {
        if (!row.customName.trim()) {
          toast.error("Please name every custom item");
          return false;
        }
      } else if (!row.productId) {
        toast.error("Please select a product for all items");
        return false;
      }
      if (!row.quantity || row.quantity < 1) {
        toast.error("Quantity must be at least 1");
        return false;
      }
      if (!row.free && (row.price === "" || parseFloat(row.price) <= 0)) {
        toast.error(
          row.isCustom
            ? "Please enter a price for every custom item, or mark it Free"
            : "Please enter a valid price"
        );
        return false;
      }
    }
    return true;
  };

  const buildProductsPayload = () =>
    orderRows.map((row) => ({
      productId: row.isCustom ? undefined : row.productId,
      name: row.isCustom ? row.customName.trim() : undefined,
      isCustom: row.isCustom,
      quantity: rowBoxes(row),
      ...(row.unit === "piece" ? { soldPieces: row.quantity } : {}),
      price: parseFloat(row.price) || 0,
      discount: parseFloat(row.discount) || 0,
      free: row.free,
    }));

  const [confirmAction, setConfirmAction] = useState(null); // "update" | "finalize" | null

  const doUpdate = async () => {
    setIsSubmitting(true);
    try {
      await axios.put(`/api/orders/${orderId}`, {
        products: buildProductsPayload(),
        taxRate: parseFloat(taxRate) || 0,
        notes,
      });

      toast.success(isDraft ? "Draft saved!" : "Order updated successfully!");
      queryClient.invalidateQueries({ queryKey: ["order", orderId] });
      queryClient.invalidateQueries({ queryKey: ["customer-orders"] });
      queryClient.invalidateQueries({ queryKey: ["customer", order?.customer?._id] });
      router.push(`/dashboard/orders/${orderId}`);
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to update order");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validateRows()) return;

    // A draft is just a scratchpad, so it's saved without asking - but a
    // pending order already reserves stock and counts toward debt, so
    // changing its line items is confirmed first.
    if (!isDraft) {
      setConfirmAction("update");
      return;
    }
    doUpdate();
  };

  const doFinalize = async () => {
    setIsFinalizing(true);
    try {
      // Save any in-progress edits first, then finalize.
      await axios.put(`/api/orders/${orderId}`, {
        products: buildProductsPayload(),
        taxRate: parseFloat(taxRate) || 0,
        notes,
      });
      await axios.put(`/api/orders/${orderId}/finalize`);

      toast.success("Order finalized!");
      queryClient.invalidateQueries({ queryKey: ["order", orderId] });
      queryClient.invalidateQueries({ queryKey: ["customer-orders"] });
      queryClient.invalidateQueries({ queryKey: ["customer", order?.customer?._id] });
      router.push(`/dashboard/orders/${orderId}`);
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to finalize order");
    } finally {
      setIsFinalizing(false);
    }
  };

  const handleFinalize = () => {
    if (!validateRows()) return;
    setConfirmAction("finalize");
  };

  const confirmProceed = () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (action === "update") doUpdate();
    if (action === "finalize") doFinalize();
  };

  const isLoading = isLoadingOrder || isLoadingProducts || orderRows.length === 0;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
        <div className="container mx-auto px-4">
          <PageHeaderSkeleton />
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardContent className="pt-6">
              <ListSkeleton rows={2} rowHeight="h-16" />
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (order && order.status !== "pending" && order.status !== "draft") {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
        <div className="container mx-auto px-4 text-center">
          <p className="text-gray-600 dark:text-gray-400 mb-4">{t("Only pending orders or drafts can be updated. This order is")} {order.status}.</p>
          <Link href={`/dashboard/orders/${orderId}`}>
            <Button variant="outline">{t("Back to Order")}</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
      <div className="container mx-auto px-4">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-primary text-primary-foreground rounded-lg">
              <PencilLine className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">{isDraft ? t("Edit Draft") : t("Update Order")}</h1>
              <p className="text-gray-600 dark:text-gray-400">
                {isDraft
                  ? t("Edit products, quantities, and prices, then save or finalize this draft")
                  : t("Edit products, quantities, and prices for this pending order")}
              </p>
            </div>
          </div>
          {order?.customer ? (
            <p className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 mt-1">
              <Layers className="h-3.5 w-3.5" />
              {t("Pricing for")} {order.customer.fullName}: <span className="font-medium text-gray-700 dark:text-gray-300">{t(getTierLabel(priceTier))}</span>
            </p>
          ) : order?.customerNameText ? (
            <p className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 mt-1">
              <Layers className="h-3.5 w-3.5" />
              <OrderCustomerName order={order} />
            </p>
          ) : null}
          {!canOverride && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {t(
                "Prices are set automatically for your account. Ask an owner for the \"Override order pricing\" permission to set a price or price a custom item."
              )}
            </p>
          )}
        </div>

        <Card className="shadow-sm border-gray-200 dark:border-gray-800">
          <CardHeader>
            <CardTitle className="text-xl">{t("Order Details")}</CardTitle>
            <CardDescription>{t("Update products and quantities for this order")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-4">
                <BarcodeScanInput onScan={handleScan} />
                {orderRows.map((row, index) => (
                  <div key={row.id} className="p-4 border rounded-lg bg-gray-50 dark:bg-gray-950 space-y-4">
                    <div className="flex items-center justify-between">
                      <Label htmlFor={`product-${row.id}`} className="text-sm font-medium">
                        {row.isCustom ? t("Custom Item") : t("Product")} {index + 1}
                      </Label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeProductRow(row.id)}
                        disabled={orderRows.length <= 1}
                        className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    {row.isCustom ? (
                      <Input
                        type="text"
                        value={row.customName}
                        onChange={(e) => handleRowChange(row.id, "customName", e.target.value)}
                        placeholder={t("Item name (not in inventory)")}
                        required
                      />
                    ) : (
                      <ProductSelect
                        id={`product-${row.id}`}
                        value={row.productId}
                        selected={cache.get(row.productId)}
                        load={cache.load}
                        onSelect={(product) => {
                          cache.add(product);
                          handleRowChange(row.id, "productId", product._id);
                          cache.loadStyle(product); // its other sizes/colors, for the buttons below
                        }}
                        placeholder={t("Select a product")}
                        renderMeta={(product) => `$${getTierPrice(product, priceTier).toFixed(2)} · ${t("stock")} ${product.piecesPerBox ? formatStock(product.quantity, product.piecesPerBox, t(product.unit || "pcs"), t("pcs")) : product.quantity}${product.held > 0 ? ` · ${t("{0} held online", { 0: product.held })}` : ""}${product.barcode ? ` · ${product.barcode}` : ""}`}
                      />
                    )}
                    {hasVariants && !row.isCustom && row.productId && (
                      <VariantChooser
                        product={cache.get(row.productId)}
                        products={products}
                        onPick={(id) => handleRowChange(row.id, "productId", id)}
                      />
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor={`price-${row.id}`} className="text-sm font-medium">
                          {t("Price ($)")}
                        </Label>
                        <Input
                          id={`price-${row.id}`}
                          type="text"
                          value={row.free ? "0" : row.price}
                          onChange={(e) => handleRowChange(row.id, "price", e.target.value)}
                          placeholder={row.isCustom ? "0.00" : t("Select a product")}
                          disabled={row.free || !canOverride}
                          className={row.free || !canOverride ? "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400" : ""}
                          required
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor={`quantity-${row.id}`} className="text-sm font-medium">
                          {t("Quantity")}
                        </Label>
                        <Input
                          id={`quantity-${row.id}`}
                          type="number"
                          min="1"
                          value={row.quantity}
                          onChange={(e) => handleRowChange(row.id, "quantity", e.target.value)}
                          required
                        />
                        {(() => {
                          const ppb = Number(cache.get(row.productId)?.piecesPerBox) || 0;
                          if (row.isCustom || ppb < 2) return null;
                          return (
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="inline-flex rounded-md border p-0.5 text-xs">
                                {[["box", t("Box")], ["piece", t("Piece")]].map(([u, label]) => (
                                  <button key={u} type="button" onClick={() => handleRowChange(row.id, "unit", u)} className={`rounded px-2 py-0.5 ${(row.unit || "box") === u ? "bg-primary text-white" : "hover:bg-muted"}`}>
                                    {label}
                                  </button>
                                ))}
                              </div>
                              {row.unit === "piece" && (
                                <span className="text-xs text-gray-500 dark:text-gray-400">
                                  {t("box of {0}", { 0: ppb })} · ${(((parseFloat(row.price) || 0) / ppb)).toFixed(2)} {t("per piece")}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        {(() => {
                          // Units promised to online orders (not finalized yet) are
                          // still counted in stock - warn before selling them here.
                          const prod = cache.get(row.productId);
                          const held = heldOf(prod);
                          return held > 0 && row.quantity > prod.quantity - held ? (
                            <p className="text-xs text-violet-700 dark:text-violet-300">{t("{0} of these are held for online orders - only {1} free to sell", { 0: held, 1: Math.max(0, prod.quantity - held) })}</p>
                          ) : null;
                        })()}
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor={`discount-${row.id}`} className="text-sm font-medium">
                          {t("Discount ($)")}
                        </Label>
                        <Input
                          id={`discount-${row.id}`}
                          type="text"
                          value={row.discount}
                          disabled={row.free}
                          onChange={(e) => handleRowChange(row.id, "discount", e.target.value)}
                          placeholder="0.00"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer w-fit">
                      <input
                        type="checkbox"
                        checked={row.free}
                        disabled={row.isCustom && !canOverride}
                        onChange={(e) => handleRowChange(row.id, "free", e.target.checked)}
                        className="h-4 w-4 rounded border-gray-300 dark:border-gray-700 text-green-600 focus:ring-green-500"
                      />
                      <Gift className="h-3.5 w-3.5 text-green-600" />
                      {t("Free (offer)")}
                    </label>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-3">
                <Button type="button" variant="outline" onClick={addProductRow} className="flex items-center gap-2">
                  <Plus className="h-4 w-4" />
                  {t("Add Another Product")}
                </Button>
                <Button type="button" variant="outline" onClick={addCustomRow} className="flex items-center gap-2">
                  <PackagePlus className="h-4 w-4" />
                  {t("Add Custom Item")}
                </Button>
              </div>

              <div className="space-y-2 max-w-xs">
                <Label htmlFor="tax-rate" className="text-sm font-medium">
                  {t("Tax Rate (%)")}
                </Label>
                <Input
                  id="tax-rate"
                  type="text"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value.replace(/[^0-9.]/g, ""))}
                  placeholder="0"
                />
              </div>

{/* Notes */}
              <div className="space-y-2">
                <Label htmlFor="order-notes" className="text-sm font-medium flex items-center gap-2">
                  <StickyNote className="h-4 w-4" />
                  {t("Notes")}
                </Label>
                <textarea
                  id="order-notes"
                  rows={3}
                  maxLength={1000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t("Optional note for this order")}
                  className="w-full p-2 border border-gray-300 dark:border-gray-700 rounded-md bg-transparent text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 border border-blue-200 dark:border-blue-900/50 space-y-2">
                <div className="flex justify-between items-center text-sm text-blue-900/80 dark:text-blue-200/80">
                  <span>{t("Subtotal")}</span>
                  <span>${calculateSubtotal().toFixed(2)}</span>
                </div>
                {calculateDiscountTotal() > 0 && (
                  <div className="flex justify-between items-center text-sm text-amber-700">
                    <span>{t("Discount")}</span>
                    <span>-${calculateDiscountTotal().toFixed(2)}</span>
                  </div>
                )}
                {calculateTaxAmount() > 0 && (
                  <div className="flex justify-between items-center text-sm text-blue-900/80 dark:text-blue-200/80">
                    <span>{t("Tax (")}{parseFloat(taxRate) || 0}%)</span>
                    <span>+${calculateTaxAmount().toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2 border-t border-blue-200 dark:border-blue-900/50">
                  <span className="text-lg font-semibold text-blue-900 dark:text-blue-300">{t("Total Amount:")}</span>
                  <span className="text-2xl font-bold text-blue-900 dark:text-blue-300">${calculateTotal().toFixed(2)}</span>
                </div>
                {settings?.dollarRate > 0 && (
                  <div className="flex justify-between items-center text-sm text-blue-900/70 dark:text-blue-200/70">
                    <span>≈</span>
                    <span>{formatLL(calculateTotal(), settings.dollarRate)}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-4">
                <Link href={`/dashboard/orders/${orderId}`} className="sm:flex-1">
                  <Button type="button" variant="outline" className="w-full">
                    {t("Cancel")}
                  </Button>
                </Link>
                <Button type="submit" disabled={isSubmitting || isFinalizing || !canEditOrders} className="sm:flex-1">
                  {isSubmitting ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="animate-spin h-4 w-4" />
                      {isDraft ? t("Saving Draft...") : t("Updating Order...")}
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <PencilLine className="h-4 w-4" />
                      {isDraft ? t("Save Draft") : t("Update Order")}
                    </span>
                  )}
                </Button>
                {isDraft && (
                  <Button
                    type="button"
                    onClick={handleFinalize}
                    disabled={isSubmitting || isFinalizing || !canFinalizeOrders}
                    className="sm:flex-1 bg-green-600 hover:bg-green-700"
                  >
                    {isFinalizing ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="animate-spin h-4 w-4" />
                        {t("Finalizing...")}
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <CheckCircle className="h-4 w-4" />
                        {t("Finalize Order")}
                      </span>
                    )}
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        title={confirmAction === "finalize" ? t("Finalize draft?") : t("Update order?")}
        description={
          confirmAction === "finalize"
            ? t(
            "Finalize this draft into a real order for ${0}? This will deduct stock and add to the customer's debt.",
            {
              0: calculateTotal().toFixed(2)
            }
          )
            : t(
            "Update this order to ${0}? Stock and the customer's debt will be adjusted for the difference.",
            {
              0: calculateTotal().toFixed(2)
            }
          )
        }
        confirmLabel={confirmAction === "finalize" ? t("Finalize Order") : t("Update Order")}
        variant="default"
        onConfirm={confirmProceed}
        loading={isSubmitting || isFinalizing}
      />
    </div>
  );
}
