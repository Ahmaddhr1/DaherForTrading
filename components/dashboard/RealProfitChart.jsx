// components/dashboard/RealProfitChart.jsx
"use client";
import { t, dateLocale } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import InfoTip from "@/components/dashboard/InfoTip";
import { Skeleton } from "@/components/ui/skeleton";
import { TrendingUp } from "lucide-react";
import { localDayStartISO, localDayEndISO } from "@/core/shared/dateUtils";
import PeriodControls, { usePeriod } from "./PeriodControls";
import { LineChart } from "@/components/ui/charts/line-chart";

const GRANULARITY_OPTIONS = [
  { value: "day", label: "Daily" },
  { value: "month", label: "Monthly" },
  { value: "year", label: "Yearly" },
];

const LIMIT_OPTIONS = [6, 12, 24];

function formatPeriodLabel(period, granularity) {
  if (granularity === "year") return period;
  if (granularity === "month") {
    const [year, month] = period.split("-");
    const date = new Date(Number(year), Number(month) - 1, 1);
    return date.toLocaleDateString(dateLocale() || "en-US", { month: "short", year: "2-digit" });
  }
  const date = new Date(period);
  return date.toLocaleDateString(dateLocale() || "en-US", { month: "short", day: "numeric" });
}

const currencyFormatter = (value) => `$${value.toLocaleString()}`;

export default function RealProfitChart({ range }) {
  const t = useT();
  const period = usePeriod(range);
  const granularity = period.granularity;

  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-real-profit", period.params],
    queryFn: async () => (await axios.get("/api/dashboard/real-profit", { params: period.params })).data,
  });

  const trends = (data?.trends || []).map((row) => ({
    ...row,
    label: formatPeriodLabel(row.period, granularity),
    [t("Profit")]: row.realProfit,
  }));
  const totalProfit = trends.reduce((sum, row) => sum + row.realProfit, 0);

  return (
    <Card className="shadow-sm border-gray-200 dark:border-gray-800">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <CardTitle className="flex items-center gap-2 text-lg font-medium">
          <TrendingUp className="h-5 w-5 text-green-600" />
          {t("Profit")}
          <InfoTip text={t("Profit per period: for every finalized order, selling price minus its cost at the time of sale, grouped by day, month or year.")} />
        </CardTitle>
        <PeriodControls period={period} />
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-72 rounded-lg" />
        ) : error ? (
          <div className="text-red-500 text-center py-10">{t("Failed to load real profit")}</div>
        ) : trends.length === 0 ? (
          <div className="text-gray-500 dark:text-gray-400 text-center py-10">{t("No data yet for this range")}</div>
        ) : (
          <>
            <div className="mb-3 text-sm text-gray-600 dark:text-gray-400">
              {t("Total for this range:")}{" "}
              <span className={`font-bold ${totalProfit >= 0 ? "text-green-600" : "text-red-600"}`}>
                ${totalProfit.toLocaleString()}
              </span>
            </div>
            <LineChart
              data={trends}
              index="label"
              categories={[t("Profit")]}
              colors={["emerald"]}
              valueFormatter={currencyFormatter}
              showLegend={false}
              className="h-72"
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}
