// components/dashboard/SalesTrendsChart.jsx
// Orders volume by day/month/year with the same period + custom date filter
// as the Business performance chart (sales/purchases/profit live there).
"use client";
import React from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { useT } from "@/core/shared/i18n/LangProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ShoppingCart } from "lucide-react";
import { BarChart } from "@/components/ui/charts/bar-chart";
import InfoTip from "./InfoTip";
import PeriodControls, { usePeriod } from "./PeriodControls";
import { periodLabel } from "./PerformanceChart";

export default function SalesTrendsChart({ range }) {
  const t = useT();
  const period = usePeriod(range);

  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-trends", period.params],
    queryFn: async () => (await axios.get("/api/dashboard/trends", { params: period.params })).data,
  });

  const orders = t("Orders");
  const trends = (data?.trends || []).map((row) => ({
    label: periodLabel(row.period, period.granularity),
    [orders]: row.ordersCount,
  }));

  return (
    <Card className="shadow-sm border-gray-200 dark:border-gray-800 mb-8">
      <CardHeader className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <CardTitle className="flex items-center gap-2 text-lg font-medium">
          <ShoppingCart className="h-5 w-5 text-blue-600" />
          {t("Orders Volume")}
          <InfoTip text={t("Number of finalized orders per day, month or year (drafts excluded).")} />
        </CardTitle>
        <PeriodControls period={period} />
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-72 rounded-lg" />
        ) : error ? (
          <div className="text-red-500 text-center py-10">{t("Failed to load trends")}</div>
        ) : trends.length === 0 ? (
          <div className="text-gray-500 dark:text-gray-400 text-center py-10">{t("No data yet for this range")}</div>
        ) : (
          <BarChart
            data={trends}
            index="label"
            categories={[orders]}
            colors={["blue"]}
            valueFormatter={(v) => v.toLocaleString()}
            showLegend={false}
            allowDecimals={false}
            className="h-72"
          />
        )}
      </CardContent>
    </Card>
  );
}
