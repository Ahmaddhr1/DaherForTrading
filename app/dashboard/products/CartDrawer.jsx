"use client";
import { boxQty } from "@/core/products/pieces";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "@/core/shared/i18n/toast";
import { useRouter, usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ShoppingCart, Minus, Plus, Trash2, Search, Loader2, User, X } from "lucide-react";
import { useCart } from "@/core/orders/cartContext";
import { useHasPermission } from "@/core/platform/useHasPermission";
import { enqueueDraft, requestFor, removeDraft } from "@/core/offline/queue";
import { offlineCustomers, isNetworkError } from "@/core/offline/snapshot";

export default function CartDrawer() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { cart, updateQty: onUpdateQty, removeFromCart: onRemove, clearCart: onClear, setUnit, cartTotal, itemCount, open, openCart, closeCart } = useCart();
  const { hasPermission: canCreateOrders } = useHasPermission("canCreateOrders");
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState(null); // null | "search" | "type"
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [typedName, setTypedName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const total = cartTotal;

  // Debounce the raw typed input before it drives the request.
  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput), 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data: searchData, isLoading: searching } = useQuery({
    queryKey: ["cart-customer-search", searchTerm],
    queryFn: async () => {
      const params = { search: searchTerm, limit: 8, sort: "nameAsc" };
      try {
        return (await axios.get("/api/customers", { params })).data;
      } catch (err) {
        // No connection: search the customers saved on this device.
        const local = isNetworkError(err) ? await offlineCustomers(params) : null;
        if (local) return local;
        throw err;
      }
    },
    enabled: checkoutMode === "search" && searchTerm.trim().length > 0 && !selectedCustomer,
  });
  const customers = searchData?.customers || [];
  const isSearchPending = searchInput.trim() !== searchTerm.trim();

  const resetCheckout = () => {
    setCheckingOut(false);
    setCheckoutMode(null);
    setSearchInput("");
    setSearchTerm("");
    setSelectedCustomer(null);
    setTypedName("");
  };

  const handleClose = () => {
    closeCart();
    resetCheckout();
  };

  const buildProductsPayload = () =>
    cart.map((item) => ({ productId: item.productId, price: item.price, quantity: boxQty(item), ...(item.unit === "piece" ? { soldPieces: item.quantity } : {}) }));

  // Saves the draft on this device to be sent when the connection is back.
  const saveOffline = (draft) => {
    enqueueDraft({ ...draft, products: buildProductsPayload() });
    toast.success("Saved offline - it will be sent when you're back online");
    onClear();
    handleClose();
  };

  // Sends the draft now; if the server can't be reached, keeps it offline.
  const createDraft = async ({ customerId, customerName }) => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return saveOffline({ customerId, customerName });
    const draft = enqueueDraft({ customerId, customerName, products: buildProductsPayload() });
    try {
      setSubmitting(true);
      const { url, body } = requestFor(draft);
      await axios.post(url, body);
      removeDraft(draft.clientId);
      toast.success("Draft order created");
      onClear();
      queryClient.invalidateQueries({ queryKey: ["orders", "draft"] });
      handleClose();
      router.push("/dashboard/drafts");
    } catch (err) {
      if (isNetworkError(err) || err.response?.status >= 500) {
        // The draft is already in the offline queue (same id), so nothing is lost
        // and a retry can't create it twice.
        toast.success("Saved offline - it will be sent when you're back online");
        onClear();
        handleClose();
      } else {
        removeDraft(draft.clientId);
        toast.error(err.response?.data?.message || "Failed to create draft order");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submitWithCustomer = () => createDraft({ customerId: selectedCustomer._id, customerName: selectedCustomer.fullName });

  const submitWithTypedName = () => {
    if (!typedName.trim()) {
      toast.error("Enter a customer name");
      return;
    }
    return createDraft({ customerName: typedName.trim() });
  };

  return (
    <>
      {/* Desktop-only floating button - on mobile the Cart tab in the
          bottom nav (MobileBottomBar) opens this same drawer instead. */}
      {/* Not on Quick Sale, which has its own sale panel. */}
      {pathname !== "/dashboard/pos" && <Button
        onClick={openCart}
        className="hidden lg:flex fixed bottom-6 end-6 z-40 h-14 w-14 rounded-full shadow-lg p-0 items-center justify-center"
      >
        <ShoppingCart className="h-6 w-6" />
        {itemCount > 0 && (
          <span className="absolute -top-1 -end-1 bg-red-600 text-white text-xs font-bold rounded-full h-5 w-5 flex items-center justify-center">
            {itemCount}
          </span>
        )}
      </Button>}

      <Modal open={open} onClose={handleClose} title={t("Cart")} maxWidth="max-w-md">
        {cart.length === 0 ? (
          <p className="text-center text-gray-500 dark:text-gray-400 py-8">{t("Your cart is empty.")}</p>
        ) : !checkingOut ? (
          <div className="space-y-4">
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {cart.map((item) => (
                <div key={item.productId} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900 dark:text-gray-100 truncate">{item.name}</p>
                    <p className="text-sm text-gray-500 dark:text-gray-400">{item.unit === "piece" ? `$${(item.price / item.piecesPerBox).toFixed(2)} ${t("per piece")}` : `$${item.price.toFixed(2)} ${t("each")}`}</p>
                    {item.piecesPerBox > 0 && (
                      <div className="mt-1 inline-flex rounded-md border p-0.5 text-xs">
                        {[["box", t("Box")], ["piece", t("Piece")]].map(([u, label]) => (
                          <button key={u} type="button" onClick={() => setUnit(item.productId, u)} className={`rounded px-2 py-0.5 ${(item.unit || "box") === u ? "bg-primary text-white" : "hover:bg-muted"}`}>
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => onUpdateQty(item.productId, -1)}>
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-6 text-center text-sm">{item.quantity}</span>
                    <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => onUpdateQty(item.productId, 1)}>
                      <Plus className="h-3 w-3" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-red-600" onClick={() => onRemove(item.productId)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-3 border-t">
              <span className="font-medium text-gray-700 dark:text-gray-300">{t("Total")}</span>
              <span className="font-bold text-lg text-gray-900 dark:text-gray-100">${total.toFixed(2)}</span>
            </div>
            <Button className="w-full" onClick={() => setCheckingOut(true)} disabled={!canCreateOrders}>
              {t("Create Draft Order")}
            </Button>
            {!canCreateOrders && (
              <p className="text-xs text-gray-500 dark:text-gray-400 text-center">
                {t("You don't have permission to create orders.")}
              </p>
            )}
          </div>
        ) : !checkoutMode ? (
          <div className="space-y-3">
            <p className="text-sm text-gray-600 dark:text-gray-400">{t("Who is this order for?")}</p>
            <Button variant="outline" className="w-full flex items-center gap-2" onClick={() => setCheckoutMode("search")}>
              <Search className="h-4 w-4" />
              {t("Search Existing Customer")}
            </Button>
            <Button variant="outline" className="w-full flex items-center gap-2" onClick={() => setCheckoutMode("type")}>
              <User className="h-4 w-4" />
              {t("Type a Name")}
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setCheckingOut(false)}>
              {t("Back to Cart")}
            </Button>
          </div>
        ) : checkoutMode === "search" ? (
          <div className="space-y-3">
            {selectedCustomer ? (
              <div className="flex items-center justify-between bg-primary/10 border border-primary/20 rounded-lg p-3">
                <div>
                  <p className="font-medium text-gray-900 dark:text-gray-100">{selectedCustomer.fullName}</p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">{selectedCustomer.phoneNumber}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setSelectedCustomer(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500 h-4 w-4" />
                  <Input
                    placeholder={t("Search customers by name...")}
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    className="ps-10"
                    autoFocus
                  />
                </div>
                {searchInput.trim().length > 0 && (
                  <div className="border rounded-lg divide-y max-h-56 overflow-y-auto">
                    {(searching || isSearchPending) && (
                      <div className="p-4 text-center text-gray-500 dark:text-gray-400">
                        <Loader2 className="h-5 w-5 animate-spin mx-auto" />
                      </div>
                    )}
                    {!searching && !isSearchPending && customers.length === 0 && (
                      <div className="p-4 text-center text-gray-500 dark:text-gray-400 text-sm">{t("No customers found")}</div>
                    )}
                    {!searching && !isSearchPending &&
                      customers.map((customer) => (
                        <button
                          key={customer._id}
                          type="button"
                          onClick={() => setSelectedCustomer(customer)}
                          className="w-full flex items-center justify-between p-3 hover:bg-gray-50 dark:hover:bg-gray-800/60 text-start"
                        >
                          <div>
                            <p className="font-medium text-gray-900 dark:text-gray-100">{customer.fullName}</p>
                            <p className="text-sm text-gray-500 dark:text-gray-400">{customer.phoneNumber}</p>
                          </div>
                          <Badge variant={customer.debt > 0 ? "destructive" : "outline"}>
                            ${customer.debt?.toLocaleString() || 0}
                          </Badge>
                        </button>
                      ))}
                  </div>
                )}
              </>
            )}
            <Button
              className="w-full"
              disabled={!selectedCustomer || submitting}
              onClick={submitWithCustomer}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : t("Create Draft Order")}
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setCheckoutMode(null)}>
              {t("Back")}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t("Customer Name")}</label>
              <Input
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder={t("Enter customer name")}
                autoFocus
              />
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t(
                  "No customer selected yet - you can link a real customer later from the Drafts tab."
                )}
              </p>
            </div>
            <Button className="w-full" disabled={submitting} onClick={submitWithTypedName}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : t("Create Draft Order")}
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setCheckoutMode(null)}>
              {t("Back")}
            </Button>
          </div>
        )}
      </Modal>
    </>
  );
}
