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
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { formatLL } from "@/core/shared/currency";

const fetchPublicOrder = async (id) => {
  const res = await fetch(`/api/public/orders/${id}`);
  if (!res.ok) throw new Error("Failed to fetch order");
  return res.json();
};

// Public, unauthenticated, read-only invoice view meant for sharing (e.g.
// via a WhatsApp link). No sidebar, no links elsewhere in the app -
// intentionally a dead end.
export default function PublicInvoicePage() {
  const t = useT();
  const { id } = useParams();

  const { data: order, isLoading, isError } = useQuery({
    queryKey: ["public-order", id],
    queryFn: () => fetchPublicOrder(id),
    enabled: !!id,
  });

  const statusConfig = {
    paid: { label: "Paid", color: "bg-green-100 text-green-800" },
    partiallyPaid: { label: "Partially Paid", color: "bg-yellow-100 text-yellow-800" },
    pending: { label: "Pending", color: "bg-red-100 text-red-800" },
  };

  if (isLoading) {
    return (
      <div className="force-light min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (isError || !order) {
    return (
      <div className="force-light min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6 text-center">
            <p className="text-gray-600">{t("This invoice link is invalid or no longer available.")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const status = statusConfig[order.status] || statusConfig.pending;
  // Phones drop the Discount column when no line has one.
  const hasDiscount = order.products.some((p) => p.discount > 0);

  return (
    <div className="force-light min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-xl mx-auto">
        <BusinessHeading variant="banner" />
        <Card className="shadow-sm border-gray-200">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-xl">
                <Receipt className="h-5 w-5 text-primary" />
                {t("Invoice")}
              </CardTitle>
              <Badge className={status.color}>{t(status.label)}</Badge>
            </div>
            <p className="text-sm text-gray-500 flex items-center gap-1 mt-1">
              <Calendar className="h-3.5 w-3.5" />
              {format(new Date(order.createdAt), "MMMM d, yyyy 'at' h:mm a")}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-sm text-gray-500">{t("Billed To")}</p>
              <p className="font-medium text-gray-900">{order.customerName}</p>
            </div>

            <Separator />

            <div>
              <p className="text-sm font-medium text-gray-700 flex items-center gap-2 mb-2">
                <Package className="h-4 w-4" />
                {t("Items")}
              </p>
              <Table plain>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Product")}</TableHead>
                    <TableHead className="text-center">{t("Qty")}</TableHead>
                    <TableHead className={`text-center ${hasDiscount ? "" : "max-sm:hidden"}`}>{t("Discount")}</TableHead>
                    <TableHead className="text-end">{t("Total")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {order.products.map((item, index) => (
                    <TableRow key={index}>
                      <TableCell className="min-w-20 [overflow-wrap:anywhere] font-medium">{item.name}</TableCell>
                      <TableCell className="text-center">
                        {item.soldPieces ? `${item.soldPieces} ${t("pcs")} ${t("x $")}${(item.price / item.piecesPerBox).toFixed(2)}` : `${item.quantity} ${t("x $")}${item.price.toFixed(2)}`}
                      </TableCell>
                      <TableCell className={`text-center text-amber-700 ${hasDiscount ? "" : "max-sm:hidden"}`}>
                        {item.discount ? `-$${item.discount.toFixed(2)}` : "—"}
                      </TableCell>
                      <TableCell className="text-end">
                        ${(item.price * item.quantity - (item.discount || 0)).toFixed(2)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <Separator />

            <div className="space-y-2">
              {order.discountTotal > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-600">{t("Discount")}</span>
                  <span className="text-amber-700 font-medium">-${order.discountTotal.toFixed(2)}</span>
                </div>
              )}
              {order.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-600">{t("Tax (")}{order.taxRate}%)</span>
                  <span className="text-gray-900 font-medium">+${order.taxAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-600">{t("Total")}</span>
                <span className="font-semibold text-gray-900">${order.total.toFixed(2)}</span>
              </div>
              {order.dollarRate > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">≈</span>
                  <span className="text-gray-500">{formatLL(order.total, order.dollarRate)}</span>
                </div>
              )}
              {order.returnedTotal > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-600">{t("Returned")}</span>
                  <span className="text-gray-900">-${order.returnedTotal.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-600">{t("Paid")}</span>
                <span className="text-green-600 font-medium">${order.amountpaid.toFixed(2)}</span>
              </div>
              {order.creditUsed > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-600">{t("Credit used")}</span>
                  <span className="text-green-600 font-medium">${order.creditUsed.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-600">{order.creditUsed > 0 ? t("Left to pay") : t("Remaining")}</span>
                <span className={`font-medium ${order.remainingBalance > 0 ? "text-red-600" : "text-gray-900"}`}>
                  ${Number(order.remainingBalance ?? order.total).toFixed(2)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
