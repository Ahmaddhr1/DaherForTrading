"use client";
// One order, in full: who it's for (with WhatsApp / call), every item,
// the totals, and what can be done next - finish a draft, record a
// payment, open the invoice.
import PageShell from "@/components/PageShell";
import { useT } from "@/core/shared/i18n/LangProvider";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useEffect, useState } from "react";
import { toast } from "@/core/shared/i18n/toast";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Modal } from "@/components/ui/modal";
import { Loader2, CheckCircle, PencilLine, Trash2, FileText, Phone, MapPin, StickyNote, UserPlus, Users, Banknote, ChevronRight, Globe } from "lucide-react";
import Link from "next/link";
import OrderCustomerName from "../components/OrderCustomerName";
import DeliveryPanel from "@/components/DeliveryPanel";
import LinkCustomerModal from "../components/LinkCustomerModal";
import { OrderStatusBadge } from "../components/OrderCard";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useHasPermission } from "@/core/platform/useHasPermission";
import { useSettings } from "@/core/shared/currency";
import { whatsappLink } from "@/core/shared/phone";
import { orderNumber } from "@/core/orders/orderNumber";
import { dateLocale } from "@/core/shared/i18n";

const money = (n) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const WhatsAppIcon = (p) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...p}>
    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
  </svg>
);

// The message the shop sends the buyer: every item, the delivery line and
// the total, ready to confirm in one tap.
function orderMessage(order, { businessName, t }) {
  const name = order.customer?.fullName || order.customerNameText || "";
  const lines = (order.products || []).map((p) => {
    const line = Number(p.price) * Number(p.quantity) - Number(p.discount || 0);
    return p.isCustom && /^delivery$/i.test(p.name) ? `${t("Delivery")}: ${money(line)}` : `• ${p.soldPieces ? `${p.soldPieces} ${t("pcs")}` : p.quantity} × ${p.name} - ${money(line)}`;
  });
  return [
    t("Hello {0}, thank you for your order #{1}{2}!", { 0: name, 1: orderNumber(order._id), 2: businessName ? ` ${t("from")} ${businessName}` : "" }).replace(/\s+,/, ","),
    "",
    ...lines,
    "",
    `${t("Total")}: ${money(order.total)}`,
    order.deliveryAddress || order.contactAddress ? `${t("Delivery address")}: ${order.deliveryAddress || order.contactAddress}` : null,
    "",
    t("Please reply to confirm, and tell us a good time for delivery."),
  ]
    .filter((x) => x !== null)
    .join("\n");
}

export default function OrderDetailsPage() {
  const t = useT();
  const { orderId } = useParams();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [amountPaid, setAmountPaid] = useState("");
  const [confirmAction, setConfirmAction] = useState(null); // payment | finalize | walkin | contact
  const [chooseOpen, setChooseOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [deleteDraftOpen, setDeleteDraftOpen] = useState(false);
  const { hasPermission: canFinalizeOrders } = useHasPermission("canFinalizeOrders");
  const { data: settings } = useSettings();

  const { data: order, isLoading, error } = useQuery({
    queryKey: ["order", orderId],
    queryFn: async () => (await axios.get(`/api/orders/${orderId}`)).data,
    enabled: !!orderId,
  });

  const remainingBalance = order ? order.remainingBalance ?? order.total - (order.amountpaid || 0) : 0;

  useEffect(() => {
    if (order && order.status !== "paid") setAmountPaid(remainingBalance > 0 ? String(remainingBalance) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?._id, remainingBalance]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["order", orderId] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
    queryClient.invalidateQueries({ queryKey: ["customer-orders"] });
    queryClient.invalidateQueries({ queryKey: ["customers"] });
  };

  const payment = useMutation({
    mutationFn: async (amount) => (await axios.put(`/api/orders/${orderId}/paritallypaid`, { amountpaid: Number(amount) })).data,
    onSuccess: (data) => {
      toast.success(data.message || "Payment recorded");
      refresh();
      queryClient.invalidateQueries({ queryKey: ["payments-history"] });
      setAmountPaid("");
      router.replace("/dashboard/customers/" + order?.customer?._id);
    },
    onError: (err) => toast.error(err.response?.data?.error || "Failed to update payment"),
  });

  // Their credit covers all of it: nothing to collect, just close the order.
  const settle = useMutation({
    mutationFn: async () => (await axios.put(`/api/orders/${orderId}/markpaid`)).data,
    onSuccess: () => {
      toast.success("Order fully paid!");
      refresh();
    },
    onError: (err) => toast.error(err.response?.data?.error || "Failed to update payment"),
  });

  const finalize = useMutation({
    mutationFn: async (body) => (await axios.put(`/api/orders/${orderId}/finalize`, body || {})).data,
    onSuccess: () => {
      toast.success("Order finalized!");
      setChooseOpen(false);
      refresh();
    },
    onError: (err) => toast.error(err.response?.data?.message || "Failed to finalize order"),
  });

  const deleteDraft = useMutation({
    mutationFn: async () => (await axios.delete(`/api/orders/${orderId}`)).data,
    onSuccess: () => {
      toast.success("Draft deleted");
      router.push(order?.customer?._id ? `/dashboard/customers/${order.customer._id}` : "/dashboard/orders");
    },
    onError: (err) => toast.error(err.response?.data?.message || "Failed to delete draft"),
  });

  const confirmProceed = () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (action === "payment") payment.mutate(amountPaid);
    if (action === "finalize") finalize.mutate({});
    if (action === "walkin") finalize.mutate({ asWalkIn: true });
    if (action === "contact") finalize.mutate({ customerFromContact: true });
  };

  if (isLoading) {
    return (
      <PageShell>
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </PageShell>
    );
  }
  if (error || !order) return <p className="text-center text-red-500 mt-10">{t("Error loading order")}</p>;

  const cc = settings?.phoneCountryCode || "961";
  const phone = order.contactPhone || (order.customer?.phoneNumber ? String(order.customer.phoneNumber) : "");
  const address = order.deliveryAddress || order.contactAddress;
  const wa = phone ? whatsappLink(phone, orderMessage(order, { businessName: settings?.businessName, t }), cc) : null;
  const created = new Date(order.createdAt);
  const subtotal = (order.products || []).reduce((s, p) => s + Number(p.price) * Number(p.quantity), 0);
  const isDraft = order.status === "draft";
  const canFromContact = !order.customer && order.customerNameText && order.contactPhone;

  const paymentAmount = parseFloat(amountPaid) || 0;
  const remainingAfterPayment = Math.max(0, remainingBalance - paymentAmount);
  const isValidAmount = paymentAmount > 0 && paymentAmount <= remainingBalance;

  return (
    <PageShell>
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {t("Order")} <span className="font-mono">#{orderNumber(order._id)}</span>
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {created.toLocaleDateString(dateLocale())} · {created.toLocaleTimeString(dateLocale() || [], { hour: "2-digit", minute: "2-digit" })}
            {order.source === "store" && (
              <span className="ms-2 inline-flex items-center gap-1 text-violet-600 dark:text-violet-400">
                <Globe className="h-3.5 w-3.5" /> {t("From your online store")}
              </span>
            )}
          </p>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      {/* Computers: items and delivery beside the customer/actions column. Phones: one
          column in reading order (customer, items, next steps, delivery). */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-3 lg:items-start lg:gap-6">
      <div className="contents lg:col-span-2 lg:block lg:space-y-6">
      {/* Items */}
      <Card className="order-2">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t("Items")} <span className="text-sm font-normal text-gray-500">({order.products?.length || 0})</span></CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {(order.products || []).map((p, i) => {
              const line = Number(p.price) * Number(p.quantity) - Number(p.discount || 0);
              return (
                <li key={p._id || i} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900 dark:text-gray-100">{p.name}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {p.soldPieces ? `${p.soldPieces} ${t("pcs")} × ${money(p.price / p.piecesPerBox)}` : `${p.quantity} × ${money(p.price)}`}
                      {Number(p.discount) > 0 && <span className="ms-2 text-green-600">-{money(p.discount)}</span>}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums whitespace-nowrap">{money(line)}</span>
                </li>
              );
            })}
          </ul>
          <div className="mt-2 space-y-1 border-t pt-3 text-sm dark:border-gray-800">
            {(order.discountTotal > 0 || order.taxAmount > 0) && (
              <div className="flex justify-between text-gray-500"><span>{t("Subtotal")}</span><span className="tabular-nums">{money(subtotal)}</span></div>
            )}
            {order.discountTotal > 0 && <div className="flex justify-between text-green-600"><span>{t("Discount")}</span><span className="tabular-nums">-{money(order.discountTotal)}</span></div>}
            {order.taxAmount > 0 && <div className="flex justify-between text-gray-500"><span>{t("Tax")} ({order.taxRate}%)</span><span className="tabular-nums">{money(order.taxAmount)}</span></div>}
            <div className="flex justify-between text-base font-bold"><span>{t("Total")}</span><span className="tabular-nums">{money(order.total)}</span></div>
            {!isDraft && (
              <>
                {order.returnedTotal > 0 && <div className="flex justify-between text-gray-500"><span>{t("Returned")}</span><span className="ltr-text tabular-nums">-{money(order.returnedTotal)}</span></div>}
                <div className="flex justify-between text-gray-500"><span>{t("Paid")}</span><span className="tabular-nums">{money(order.amountpaid)}</span></div>
                {order.creditUsed > 0 && <div className="flex justify-between text-green-600"><span>{t("Credit used")}</span><span className="tabular-nums">{money(order.creditUsed)}</span></div>}
                <div className={`flex justify-between font-semibold ${remainingBalance > 0 ? "text-red-600" : "text-green-600"}`}><span>{order.creditUsed > 0 ? t("Left to pay") : t("Remaining")}</span><span className="tabular-nums">{money(remainingBalance)}</span></div>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Delivery: schedule it (even while it's a draft being confirmed) */}
      <div className="order-4 empty:hidden"><DeliveryPanel order={order} /></div>
      </div>
      <div className="contents lg:block lg:space-y-6">
      {/* Customer */}
      <Card className="order-1">
        <CardContent className="p-4 space-y-3">
          <div className="font-semibold text-gray-900 dark:text-gray-100">
            <OrderCustomerName order={{ ...order, contactPhone: undefined }} />
          </div>
          <div className="space-y-1.5 text-sm text-gray-600 dark:text-gray-300">
            {phone && (
              <p className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0 text-gray-400" />
                <a href={`tel:${phone}`} className="ltr-text hover:underline">{phone}</a>
              </p>
            )}
            {address && (
              <p className="flex items-start gap-2">
                <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-gray-400" /> {address}
              </p>
            )}
            {order.notes && order.source !== "store" && (
              <p className="flex items-start gap-2 whitespace-pre-line">
                <StickyNote className="h-4 w-4 shrink-0 mt-0.5 text-gray-400" /> {order.notes}
              </p>
            )}
            {order.source === "store" && /Note: (.+)/.test(order.notes || "") && (
              <p className="flex items-start gap-2">
                <StickyNote className="h-4 w-4 shrink-0 mt-0.5 text-gray-400" /> {order.notes.match(/Note: (.+)/)[1]}
              </p>
            )}
          </div>
          {phone && (
            <div className="grid grid-cols-2 gap-2">
              {wa && (
                <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#25D366] px-3 text-sm font-semibold text-white hover:brightness-95">
                  <WhatsAppIcon className="h-4 w-4" /> {t("WhatsApp")}
                </a>
              )}
              <a href={`tel:${phone}`} className="inline-flex h-10 items-center justify-center gap-2 rounded-md border px-3 text-sm font-semibold hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-900">
                <Phone className="h-4 w-4" /> {t("Call")}
              </a>
            </div>
          )}
          {wa && <p className="text-xs text-gray-500 dark:text-gray-400">{t("WhatsApp opens with a message listing the items and the total, ready to send.")}</p>}
        </CardContent>
      </Card>

      {/* Next steps */}
      <Card className="order-3">
        <CardContent className="p-4 space-y-3">
          {isDraft && (
            <>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                {t("This is a draft - it hasn't been finalized yet, so stock and the customer's debt haven't been affected.")}
              </p>
              <Button
                data-keep-label
                onClick={() => (order.customer ? setConfirmAction("finalize") : setChooseOpen(true))}
                disabled={finalize.isPending || !canFinalizeOrders}
                className="h-11 w-full bg-green-600 text-white hover:bg-green-700"
              >
                {finalize.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                {t("Finalize Order")}
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button data-keep-label variant="outline" className="h-10 w-full" onClick={() => router.push(`/dashboard/orders/${orderId}/edit`)}>
                  <PencilLine className="h-4 w-4" /> {t("Edit")}
                </Button>
                <Button data-keep-label variant="outline" className="h-10 w-full text-red-600 hover:text-red-700" onClick={() => setDeleteDraftOpen(true)} disabled={deleteDraft.isPending}>
                  {deleteDraft.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} {t("Delete")}
                </Button>
              </div>
            </>
          )}

          {!isDraft && order.status !== "paid" && order.creditUsed > 0 && remainingBalance <= 0 && (
            <Button data-keep-label onClick={() => settle.mutate()} disabled={settle.isPending || !canFinalizeOrders} className="h-11 w-full">
              {settle.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
              {t("Settle with credit")}
            </Button>
          )}

          {!isDraft && order.status !== "paid" && !(order.creditUsed > 0 && remainingBalance <= 0) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!isValidAmount) return toast.error("Please enter a valid amount");
                setConfirmAction("payment");
              }}
              className="space-y-3"
            >
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t("Payment Amount ($)")}</label>
              <Input
                type="number"
                value={amountPaid}
                onChange={(e) => (e.target.value === "" || /^\d*\.?\d{0,3}$/.test(e.target.value)) && setAmountPaid(e.target.value)}
                min="0"
                max={remainingBalance}
                step="0.001"
              />
              <div className="flex items-center justify-between rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-950">
                <span>{t("Remaining After Payment")}</span>
                <span className={`font-bold ${remainingAfterPayment > 0 ? "text-red-600" : "text-green-600"}`}>{money(remainingAfterPayment)}</span>
              </div>
              <Button data-keep-label type="submit" disabled={payment.isPending || !isValidAmount || !canFinalizeOrders} className="h-11 w-full">
                {payment.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Banknote className="h-4 w-4" />}
                {t("Record Payment")}
              </Button>
            </form>
          )}

          {order.status === "paid" && (
            <p className="flex items-center justify-center gap-2 font-medium text-green-600">
              <CheckCircle className="h-4 w-4" /> {t("Order is fully paid.")}
            </p>
          )}

          {!isDraft && (
            <div className="grid grid-cols-2 gap-2">
              {order.status === "pending" && !order.returnedTotal && (
                <Button data-keep-label variant="outline" className="h-10 w-full" onClick={() => router.push(`/dashboard/orders/${orderId}/edit`)}>
                  <PencilLine className="h-4 w-4" /> {t("Edit")}
                </Button>
              )}
              <Button data-keep-label variant="outline" className={`h-10 w-full ${order.status === "pending" ? "" : "col-span-2"}`} onClick={() => router.push(`/dashboard/invoices/${orderId}`)}>
                <FileText className="h-4 w-4" /> {t("Invoice")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      </div>
      </div>

      {/* Finalizing a draft that has no customer yet */}
      <Modal open={chooseOpen} onClose={() => setChooseOpen(false)} title={t("Who is this order for?")} description={t("A finalized order needs a customer - or it can be a paid walk-in sale.")}>
        <div className="space-y-2">
          {canFromContact && (
            <ChoiceButton
              icon={UserPlus}
              title={t("Use {0}", { 0: order.customerNameText })}
              sub={order.contactPhone}
              hint={t("Links the customer with this phone, or adds them as a new customer. The order goes on their account.")}
              onClick={() => setConfirmAction("contact")}
            />
          )}
          <ChoiceButton
            icon={Users}
            title={t("Choose a customer")}
            hint={t("Search your customers or add a new one.")}
            onClick={() => {
              setChooseOpen(false);
              setLinkOpen(true);
            }}
          />
          <ChoiceButton
            icon={Banknote}
            title={t("Walk-in sale (paid)")}
            hint={t("Paid in full now (e.g. cash on delivery). No customer account needed.")}
            onClick={() => setConfirmAction("walkin")}
          />
        </div>
      </Modal>

      <LinkCustomerModal
        open={linkOpen}
        onClose={() => {
          setLinkOpen(false);
          refresh();
        }}
        order={order}
      />

      <ConfirmDialog
        open={deleteDraftOpen}
        onClose={() => setDeleteDraftOpen(false)}
        title={t("Delete draft?")}
        description={t("Delete this draft? This cannot be undone.")}
        onConfirm={() => deleteDraft.mutate(undefined, { onSuccess: () => setDeleteDraftOpen(false) })}
        loading={deleteDraft.isPending}
      />
      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        title={
          confirmAction === "walkin"
            ? t("Finalize as a paid walk-in sale?")
            : confirmAction === "contact"
            ? t("Finalize for {0}?", { 0: order.customerNameText })
            : confirmAction === "finalize"
            ? t("Finalize draft?")
            : t("Record payment?")
        }
        description={
          confirmAction === "walkin"
            ? t("The customer paid ${0} (e.g. cash on delivery). Stock goes down and the money counts on today's closing - no customer account needed.", { 0: order.total.toFixed(2) })
            : confirmAction === "contact"
            ? t("{0} is linked (or added as a customer), stock goes down and ${1} goes on their account.", { 0: order.customerNameText, 1: order.total.toFixed(2) })
            : confirmAction === "finalize"
            ? t("Finalize this draft into a real order for ${0}? This will deduct stock and add to the customer's debt.", { 0: order.total.toFixed(2) })
            : t("Record a payment of ${0} for this order?", { 0: Number(amountPaid || 0).toFixed(2) })
        }
        confirmLabel={confirmAction === "walkin" ? t("Finalize as paid") : confirmAction === "payment" ? t("Record Payment") : t("Finalize Order")}
        variant="default"
        onConfirm={confirmProceed}
        loading={payment.isPending || finalize.isPending}
      />
    </div>
    </PageShell>
  );
}

function ChoiceButton({ icon: Icon, title, sub, hint, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-xl border p-3 text-start transition hover:border-gray-400 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-900">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gray-100 dark:bg-gray-800">
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {sub && <span className="block text-sm font-medium ltr-text">{sub}</span>}
        <span className="block text-xs text-gray-500 dark:text-gray-400">{hint}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400 rtl:rotate-180" />
    </button>
  );
}
