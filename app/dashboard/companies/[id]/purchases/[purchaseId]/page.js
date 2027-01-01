"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";
import { whatsappNumber } from "@/core/shared/whatsapp";
import { isTouchDevice } from "@/core/shared/isTouchDevice";
import { applyThermalPageSize } from "@/core/printing/thermalPageSize";
import DirectPrintButton, { useDirectPrint } from "@/components/DirectPrintButton";
import { useRouter } from "next/navigation";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { format } from "@/core/shared/i18n/date";
import { Package, Building2, Calendar, Printer, MessageCircle, Receipt, Wallet, Undo2, Ban } from "lucide-react";
import PurchaseThermalReceipt from "./PurchaseThermalReceipt";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import PurchaseStatusBadge from "@/components/purchases/PurchaseStatusBadge";
import ReturnPurchaseDialog from "@/components/purchases/ReturnPurchaseDialog";
import { PayPurchaseDialog } from "@/components/payments/SupplierMoney";
import { balanceRows, dueOn, netQuantity } from "@/core/suppliers/purchaseBalance";
import { useHasPermission } from "@/core/platform/useHasPermission";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeaderSkeleton, TableSkeleton } from "@/components/ui/skeleton-patterns";
import { useSettings, formatLL } from "@/core/shared/currency";

const fetchPurchase = async (purchaseId) => {
  const res = await fetch(`/api/purchases/${purchaseId}`);
  if (!res.ok) throw new Error("Failed to fetch purchase");
  return res.json();
};

export default function PurchaseDetailsPage() {
  const t = useT();
  // Computers with Chrome/Edge print straight to the thermal printer.
  const directPrint = useDirectPrint();
  const router = useRouter();
  const { id: companyId, purchaseId } = useParams();
  const { hasPermission: canRecordPurchases } = useHasPermission("canRecordPurchases");
  const [dialog, setDialog] = useState(null); // "pay" | "return" | "cancel"

  const { data: purchase, isLoading, isError } = useQuery({
    queryKey: ["purchase", purchaseId],
    queryFn: () => fetchPurchase(purchaseId),
    enabled: !!purchaseId,
  });

  const { data: settings } = useSettings();

  useEffect(() => {
    const handleAfterPrint = () => document.body.classList.remove("printing-thermal");
    window.addEventListener("afterprint", handleAfterPrint);
    return () => window.removeEventListener("afterprint", handleAfterPrint);
  }, []);

  const handlePrintThermal = () => {
    if (isTouchDevice()) {
      router.push(`/print/purchase/${purchaseId}?company=${companyId}`);
      return;
    }
    document.body.classList.add("printing-thermal");
    applyThermalPageSize();
    window.print();
  };

  const handleShareWhatsApp = () => {
    const phoneDigits = whatsappNumber(purchase.company?.phoneNumber);
    const shareUrl = `${window.location.origin}/purchase-receipt/${purchase._id}`;
    const message = `Purchase receipt from ${purchase.company?.name || "us"}: ${shareUrl}`;

    if (!phoneDigits) {
      // No phone on file for this supplier - open WhatsApp's contact picker
      // instead of failing outright.
      window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
      return;
    }

    const waUrl = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50/30 dark:bg-gray-900/30 py-8">
        <div className="container mx-auto px-4">
          <PageHeaderSkeleton />
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <TableSkeleton rows={2} cols={4} />
            </div>
            <div className="space-y-6">
              <Skeleton className="h-40 w-full rounded-lg" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isError || !purchase) {
    return (
      <div className="flex justify-center items-center min-h-96">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6 text-center">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">{t("Error Loading Purchase")}</h3>
            <p className="text-gray-600 dark:text-gray-400">{t("Unable to load this purchase. Please try again.")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const lineSubtotal = purchase.unitPrice * purchase.quantity;

  return (
    <div className="min-h-screen bg-gray-50/30 dark:bg-gray-900/30 py-8">
      <div className="container mx-auto px-4">
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-2">
            <div>
              <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">{t("Purchase Receipt")}</h1>
              <p className="text-gray-600 dark:text-gray-400 mt-1">{t("Purchase #")}{purchase._id}</p>
            </div>
            <PurchaseStatusBadge purchase={purchase} className="px-3 py-1 text-sm font-medium self-start sm:self-auto" />
          </div>
          <div className="flex items-center text-gray-500 dark:text-gray-400 text-sm">
            <Calendar className="h-4 w-4 me-1" />
            {format(new Date(purchase.createdAt), "EEEE, MMMM d, yyyy 'at' h:mm a")}
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            {/* Direct (one-click) printing on computers, plus the normal
                thermal print through the print dialog - e.g. for a wired
                printer installed in Windows. */}
            {directPrint && <DirectPrintButton />}
            <Button variant="outline" onClick={handlePrintThermal} className="flex items-center gap-2">
              <Receipt className="h-4 w-4" />
              {t("Thermal Receipt")}
            </Button>
            <Button
              onClick={handleShareWhatsApp}
              className="flex items-center gap-2 bg-green-600 hover:bg-green-700"
            >
              <MessageCircle className="h-4 w-4" />
              {t("Share via WhatsApp")}
            </Button>
            {canRecordPurchases && !purchase.cancelled && (
              <>
                {dueOn(purchase) > 0 && (
                  <Button onClick={() => setDialog("pay")} className="flex items-center gap-2">
                    <Wallet className="h-4 w-4" />
                    {t("Pay")}
                  </Button>
                )}
                {netQuantity(purchase) > 0 && (
                  <Button variant="outline" onClick={() => setDialog("return")} className="flex items-center gap-2">
                    <Undo2 className="h-4 w-4" />
                    {t("Return to supplier")}
                  </Button>
                )}
                {!purchase.returnedQuantity && (
                  <Button variant="outline" onClick={() => setDialog("cancel")} className="flex items-center gap-2 text-red-600 hover:text-red-700 dark:text-red-400">
                    <Ban className="h-4 w-4" />
                    {t("Cancel purchase")}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        <PurchaseThermalReceipt purchase={purchase} />
        {dialog === "pay" && <PayPurchaseDialog purchase={purchase} companyName={purchase.company?.name} onClose={() => setDialog(null)} />}
        {(dialog === "return" || dialog === "cancel") && <ReturnPurchaseDialog purchase={purchase} mode={dialog} onClose={() => setDialog(null)} />}

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center text-lg">
                  <Package className="h-5 w-5 me-2 text-primary" />
                  {t("Purchase Item")}
                </CardTitle>
                <CardDescription>{t("Product included in this purchase")}</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader className="bg-gray-50/50 dark:bg-gray-900/40">
                    <TableRow>
                      <TableHead className="font-semibold text-gray-700 dark:text-gray-300">{t("Product")}</TableHead>
                      <TableHead className="text-center font-semibold text-gray-700 dark:text-gray-300">{t("Quantity")}</TableHead>
                      <TableHead className="text-center font-semibold text-gray-700 dark:text-gray-300">{t("Unit Price")}</TableHead>
                      <TableHead className="text-center font-semibold text-gray-700 dark:text-gray-300">{t("Discount")}</TableHead>
                      <TableHead className="text-end font-semibold text-gray-700 dark:text-gray-300">{t("Total")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow>
                      <TableCell className="font-medium text-gray-900 dark:text-gray-100">{purchase.productName}</TableCell>
                      <TableCell className="text-center text-gray-600 dark:text-gray-400">{purchase.quantity}</TableCell>
                      <TableCell className="text-center text-gray-600 dark:text-gray-400">${purchase.unitPrice.toFixed(2)}</TableCell>
                      <TableCell className="text-center text-amber-700">
                        {purchase.discount ? `-$${purchase.discount.toFixed(2)}` : "—"}
                      </TableCell>
                      <TableCell className="text-end font-medium text-gray-900 dark:text-gray-100">
                        ${(lineSubtotal - (purchase.discount || 0)).toFixed(2)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {purchase.returns?.length > 0 && (
              <Card className="shadow-sm border-gray-200 dark:border-gray-800">
                <CardHeader className="pb-4">
                  <CardTitle className="flex items-center text-lg">
                    <Undo2 className="h-5 w-5 me-2 text-primary" />
                    {purchase.cancelled ? t("Cancelled") : t("Returned to supplier")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="divide-y divide-gray-100 dark:divide-gray-800">
                  {purchase.returns.map((r, i) => (
                    <div key={i} className="flex items-start justify-between gap-3 py-3 text-sm">
                      <div>
                        <p className="font-medium text-gray-900 dark:text-gray-100">
                          <bdi dir="ltr">{r.quantity} × {purchase.productName}</bdi>
                        </p>
                        <p className="text-gray-500 dark:text-gray-400">
                          {format(new Date(r.at), "MMM d, yyyy HH:mm")}
                          {r.reason ? ` · ${r.reason}` : ""}
                        </p>
                      </div>
                      <div className="text-end">
                        <p className="font-medium text-gray-900 dark:text-gray-100"><bdi dir="ltr">-${r.total.toFixed(2)}</bdi></p>
                        {r.cashBack > 0 && <p className="text-xs text-gray-500 dark:text-gray-400">{t("{0} received back", { 0: `$${r.cashBack.toFixed(2)}` })}</p>}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>

          <div className="space-y-6">
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center text-lg">
                  <Building2 className="h-5 w-5 me-2 text-primary" />
                  {t("Supplier")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{t("Company")}</p>
                  <p className="text-gray-900 dark:text-gray-100">{purchase.company?.name || t("Unknown")}</p>
                </div>
                <Separator />
                <div>
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{t("Phone Number")}</p>
                  <p className="text-gray-900 dark:text-gray-100">{purchase.company?.phoneNumber || t("Not provided")}</p>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">{t("Payment Summary")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex justify-between items-center">
                  <span className="text-gray-600 dark:text-gray-400">{t("Subtotal")}</span>
                  <span className="font-medium text-gray-900 dark:text-gray-100">${lineSubtotal.toFixed(2)}</span>
                </div>
                {purchase.discount > 0 && (
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600 dark:text-gray-400">{t("Discount")}</span>
                    <span className="text-amber-700 font-medium">-${purchase.discount.toFixed(2)}</span>
                  </div>
                )}
                {purchase.taxAmount > 0 && (
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600 dark:text-gray-400">{t("Tax (")}{purchase.taxRate}%)</span>
                    <span className="text-gray-900 dark:text-gray-100 font-medium">+${purchase.taxAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2 border-t">
                  <span className="text-gray-600 dark:text-gray-400 font-medium">{t("Grand Total")}</span>
                  <span className="font-semibold text-gray-900 dark:text-gray-100">${purchase.total.toFixed(2)}</span>
                </div>
                {settings?.dollarRate > 0 && (
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-gray-400 dark:text-gray-500">≈</span>
                    <span className="text-gray-500 dark:text-gray-400">{formatLL(purchase.total, settings.dollarRate)}</span>
                  </div>
                )}
                {balanceRows(purchase).map(([label, value]) => (
                  <div key={label} className="flex justify-between items-center">
                    <span className="text-gray-600 dark:text-gray-400">{t(label)}</span>
                    <span className="ltr-text font-medium text-gray-900 dark:text-gray-100">{value}</span>
                  </div>
                ))}
                <Separator />
                <div className="flex justify-between items-center pt-2">
                  <span className="font-semibold text-gray-900 dark:text-gray-100">{t("Status")}</span>
                  <PurchaseStatusBadge purchase={purchase} />
                </div>
                {typeof purchase.company?.debt === "number" && (
                  <div className="flex justify-between items-center pt-2 border-t">
                    <span className="text-gray-600 dark:text-gray-400">{purchase.company.debt < 0 ? t("They owe you") : t("Supplier's Total Debt")}</span>
                    <span className={`font-semibold ${purchase.company.debt > 0 ? "text-red-600" : "text-gray-900 dark:text-gray-100"}`}>
                      ${Math.abs(purchase.company.debt).toFixed(2)}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-gray-200 dark:border-gray-800 text-center">
          <p className="text-gray-500 dark:text-gray-400 text-sm">{t("Powered by Invento")}</p>
        </div>
      </div>
    </div>
  );
}
