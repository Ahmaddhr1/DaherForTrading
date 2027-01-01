"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { format } from "@/core/shared/i18n/date";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableSkeleton } from "@/components/ui/skeleton-patterns";
import {
  History,
  ShoppingCart,
  Truck,
  Wrench,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { localDayStartISO, localDayEndISO } from "@/core/shared/dateUtils";

const ADJUSTMENT_LABELS = {
  damaged: "Damaged",
  lost: "Lost",
  expired: "Expired",
  correction: "Correction",
  other: "Other",
  returned: "Customer Return",
  supplierReturn: "Returned to supplier",
};

export default function ProductStockHistoryPage() {
  const t = useT();
  const { id } = useParams();

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const { data, isLoading, isError } = useQuery({
    queryKey: ["product-ledger", id, startDate, endDate, page],
    queryFn: async () => {
      const res = await axios.get(`/api/products/${id}/ledger`, {
        params: {
          startDate: localDayStartISO(startDate),
          endDate: localDayEndISO(endDate),
          page,
          limit: pageSize,
        },
      });
      return res.data;
    },
    enabled: !!id,
  });

  const product = data?.product;
  const events = data?.events || [];
  const totalPages = data?.totalPages || 1;
  const hasDateFilter = startDate || endDate;

  const clearFilter = () => {
    setStartDate("");
    setEndDate("");
    setPage(1);
  };

  const typeBadge = (type) => {
    if (type === "purchase") {
      return (
        <Badge className="bg-orange-100 dark:bg-orange-900/30 text-orange-800 dark:text-orange-400 flex items-center gap-1 w-fit">
          <Truck className="h-3 w-3" /> {t("Purchase")}
        </Badge>
      );
    }
    if (type === "sale") {
      return (
        <Badge className="bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400 flex items-center gap-1 w-fit">
          <ShoppingCart className="h-3 w-3" /> {t("Sale")}
        </Badge>
      );
    }
    return (
      <Badge className="bg-primary/10 text-gray-800 dark:text-gray-200 flex items-center gap-1 w-fit">
        <Wrench className="h-3 w-3" /> {t("Adjustment")}
      </Badge>
    );
  };

  const detail = (e) => {
    const unit = product?.unit || "pcs";
    if (e.type === "purchase") {
      return (
        <div>
          <div>
            {e.quantity} {t(unit)} @ ${e.unitPrice.toFixed(2)}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            {t("Total $")}{e.total.toFixed(2)}
            {e.company ? t(" · from {0}", {
              0: e.company
            }) : ""}
          </div>
        </div>
      );
    }
    if (e.type === "sale") {
      return (
        <div>
          <div>
            {e.quantity} {t(unit)} @ ${e.price.toFixed(2)}
            {e.free && (
              <Badge variant="outline" className="ms-1.5 text-[10px] px-1.5 py-0">
                {t("FREE")}
              </Badge>
            )}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">{t("to")} {e.customer}</div>
        </div>
      );
    }
    return (
      <div>
        <div>
          {e.delta > 0 ? "+" : ""}
          {e.delta} {t(unit)} ({t(ADJUSTMENT_LABELS[e.adjustmentType] || e.adjustmentType)})
        </div>
        <div className="text-xs text-gray-500 dark:text-gray-400">
          {e.reason ? `${e.reason} · ` : ""}
          {e.adminName || t("unknown")}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
      <div className="container mx-auto px-4">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2 bg-primary text-primary-foreground rounded-lg">
            <History className="h-6 w-6 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100">
              {t("Stock History")}{product ? ` — ${product.name}` : ""}
            </h1>
            <p className="text-gray-600 dark:text-gray-400">
              {t(
                "Every purchase, sale, and stock adjustment, in order, with the stock level before and after each one"
              )}
            </p>
          </div>
        </div>

        <Card className="shadow-sm border-gray-200 dark:border-gray-800 mb-6">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{t("From")}</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="w-full sm:w-auto border rounded-md text-sm px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{t("To")}</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="w-full sm:w-auto border rounded-md text-sm px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            {hasDateFilter && (
              <Button variant="ghost" size="sm" onClick={clearFilter} className="text-gray-500 dark:text-gray-400 self-start sm:self-auto">
                {t("Clear")}
              </Button>
            )}
            {product && (
              <div className="sm:ms-auto text-sm text-gray-600 dark:text-gray-400">
                {t("Current stock:")} <span className="font-semibold text-gray-900 dark:text-gray-100">{product.quantity} {t(product.unit)}</span>
              </div>
            )}
          </CardContent>
        </Card>

        {isLoading ? (
          <TableSkeleton rows={pageSize} cols={4} />
        ) : isError ? (
          <div className="text-center py-12 text-red-600">{t("Failed to load stock history.")}</div>
        ) : events.length === 0 ? (
          <div className="text-center py-12 text-gray-500 dark:text-gray-400">
            <History className="h-12 w-12 mx-auto mb-3" />
            <p>{t("No stock movements found")}{hasDateFilter ? t(" in this date range") : ""}</p>
          </div>
        ) : (
          <>
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <Table>
                <TableCaption>
                  {t("Starting stock before the earliest recorded event:")} {data.startingStock} {product?.unit || ""}
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Date")}</TableHead>
                    <TableHead>{t("Type")}</TableHead>
                    <TableHead>{t("Details")}</TableHead>
                    <TableHead className="text-center">{t("Stock Before")}</TableHead>
                    <TableHead className="text-center">{t("Stock After")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.map((e) => (
                    <TableRow key={`${e.type}-${e.sourceId}`} className="hover:bg-gray-50 dark:hover:bg-gray-800/60">
                      <TableCell className="text-gray-500 dark:text-gray-400 text-sm whitespace-nowrap">
                        {format(new Date(e.date), "MMM d, yyyy")}
                      </TableCell>
                      <TableCell>{typeBadge(e.type)}</TableCell>
                      <TableCell className="text-sm">{detail(e)}</TableCell>
                      <TableCell className="text-center text-gray-600 dark:text-gray-400">{e.stockBefore}</TableCell>
                      <TableCell className="text-center font-medium text-gray-900 dark:text-gray-100">{e.stockAfter}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-4 pt-4">
                <Button
                  onClick={() => setPage((p) => p - 1)}
                  disabled={page === 1}
                  variant="outline"
                  size="sm"
                  className="flex items-center gap-2"
                >
                  <ChevronLeft className="rtl-flip h-4 w-4" />
                  {t("Previous")}
                </Button>
                <span className="text-sm text-gray-600 dark:text-gray-400">
                  {t("Page")} {page} {t("of")} {totalPages}
                </span>
                <Button
                  onClick={() => setPage((p) => p + 1)}
                  disabled={page === totalPages}
                  variant="outline"
                  size="sm"
                  className="flex items-center gap-2"
                >
                  {t("Next")}
                  <ChevronRight className="rtl-flip h-4 w-4" />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
