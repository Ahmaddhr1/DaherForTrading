"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";
import BusinessHeading from "@/components/BusinessHeading";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { format } from "@/core/shared/i18n/date";
import { Package, Calendar, Loader2, Receipt } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import PurchaseStatusBadge from "@/components/purchases/PurchaseStatusBadge";
import { balanceRows } from "@/core/suppliers/purchaseBalance";
import { Separator } from "@/components/ui/separator";

const fetchPublicPurchase = async (id) => {
  const res = await fetch(`/api/public/purchases/${id}`);
  if (!res.ok) throw new Error("Failed to fetch purchase");
  return res.json();
};

// Public, unauthenticated, read-only purchase receipt meant for sharing
// with a supplier (e.g. via a WhatsApp link). No sidebar, no links
// elsewhere in the app - intentionally a dead end, mirroring
// app/invoice/[id]/page.js.
export default function PublicPurchaseReceiptPage() {
  const t = useT();
  const { id } = useParams();

  const { data: purchase, isLoading, isError } = useQuery({
    queryKey: ["public-purchase", id],
    queryFn: () => fetchPublicPurchase(id),
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div className="force-light min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (isError || !purchase) {
    return (
      <div className="force-light min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6 text-center">
            <p className="text-gray-600">{t("This receipt link is invalid or no longer available.")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const lineSubtotal = purchase.unitPrice * purchase.quantity;

  return (
    <div className="force-light min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-xl mx-auto">
        <BusinessHeading variant="banner" />
        <Card className="shadow-sm border-gray-200">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-xl">
                <Receipt className="h-5 w-5 text-primary" />
                {t("Purchase Receipt")}
              </CardTitle>
              <PurchaseStatusBadge purchase={purchase} />
            </div>
            <p className="text-sm text-gray-500 flex items-center gap-1 mt-1">
              <Calendar className="h-3.5 w-3.5" />
              {format(new Date(purchase.createdAt), "MMMM d, yyyy 'at' h:mm a")}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-sm text-gray-500">{t("Supplier")}</p>
              <p className="font-medium text-gray-900">{purchase.companyName}</p>
            </div>

            <Separator />

            <div>
              <p className="text-sm font-medium text-gray-700 flex items-center gap-2 mb-2">
                <Package className="h-4 w-4" />
                {t("Item")}
              </p>
              <Table plain>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Product")}</TableHead>
                    <TableHead className="text-center">{t("Qty")}</TableHead>
                    <TableHead className="text-center">{t("Discount")}</TableHead>
                    <TableHead className="text-end">{t("Total")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-medium">{purchase.productName}</TableCell>
                    <TableCell className="text-center">
                      {purchase.quantity} {t("x $")}{purchase.unitPrice.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-center text-amber-700">
                      {purchase.discount ? `-$${purchase.discount.toFixed(2)}` : "—"}
                    </TableCell>
                    <TableCell className="text-end">
                      ${(lineSubtotal - (purchase.discount || 0)).toFixed(2)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>

            <Separator />

            <div className="space-y-2">
              {purchase.discount > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-600">{t("Discount")}</span>
                  <span className="text-amber-700 font-medium">-${purchase.discount.toFixed(2)}</span>
                </div>
              )}
              {purchase.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-600">{t("Tax (")}{purchase.taxRate}%)</span>
                  <span className="text-gray-900 font-medium">+${purchase.taxAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-600">{t("Total")}</span>
                <span className="font-semibold text-gray-900">${purchase.total.toFixed(2)}</span>
              </div>
              {balanceRows(purchase).map(([label, value]) => (
                <div key={label} className="flex justify-between">
                  <span className="text-gray-600">{t(label)}</span>
                  <span className="ltr-text font-medium text-gray-900">{value}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
