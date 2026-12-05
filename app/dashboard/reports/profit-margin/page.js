"use client";
import { t, dateLocale } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import RangeFilter, { useRange } from "@/components/dashboard/RangeFilter";
import { BarChart } from "@/components/ui/charts/bar-chart";
import { PieChart } from "@/components/ui/charts/pie-chart";
import { LineChart } from "@/components/ui/charts/line-chart";
import { AvailableChartColors } from "@/components/ui/charts/chart-utils";
import { TrendingUp, Percent } from "lucide-react";

const TOP_CATEGORY_LIMIT = AvailableChartColors.length;

function formatMonth(monthKey) {
  const [year, month] = monthKey.split("-");
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString(dateLocale() || "en-US", {
    month: "short",
    year: "2-digit",
  });
}

const currencyFormatter = (value) => `$${value.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
const percentFormatter = (value) => `${value.toFixed(1)}%`;

export default function ProfitMarginPage() {
  const t = useT();
  const range = useRange(6);
  const [metric, setMetric] = useState("margin");
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["profit-margin-report", range.params],
    queryFn: async () => (await axios.get("/api/reports/profit-margin", { params: range.params })).data,
  });

  const byCategory = data?.byCategory || [];
  const byProduct = data?.byProduct || [];
  const byCategoryOverTime = data?.byCategoryOverTime || [];

  // Only the top N categories by total profit get a line (one per chart
  // color slot - see the dataviz skill's fixed-palette rule, no cycling).
  const topCategoryNames = useMemo(
    () => byCategory.slice(0, TOP_CATEGORY_LIMIT).map((c) => c.categoryName),
    [byCategory]
  );

  const shareData = byCategory.filter((c) => c.profit > 0).slice(0, 8).map((c) => ({ name: c.categoryName, value: Math.round(c.profit) }));
  const topProductData = byProduct.slice(0, 7).map((p) => ({ name: p.productName, [t("Profit")]: Math.round(p.profit) }));

  const chartData = useMemo(() => {
    const rowsByMonth = new Map();
    for (const entry of byCategoryOverTime) {
      if (!topCategoryNames.includes(entry.categoryName)) continue;
      if (!rowsByMonth.has(entry.month)) {
        rowsByMonth.set(entry.month, { month: entry.month, label: formatMonth(entry.month) });
      }
      rowsByMonth.get(entry.month)[entry.categoryName] =
        metric === "margin" ? Math.round(entry.marginPercent * 10) / 10 : Math.round(entry.profit);
    }
    return Array.from(rowsByMonth.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [byCategoryOverTime, topCategoryNames, metric]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
      <div className="container mx-auto px-4">
        <div className="mb-8 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-100 dark:bg-emerald-900/30 rounded-lg">
              <TrendingUp className="h-6 w-6 text-emerald-600" />
            </div>
            <div>
              <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">
                {t("Profit Margin Breakdown")}
              </h1>
              <p className="text-gray-600 dark:text-gray-400 text-sm sm:text-base">
                {t("Margin by category and product over time")}
              </p>
            </div>
          </div>
          <RangeFilter range={range} />
        </div>

        {error && (
          <div className="text-center py-12 text-red-600">
            {t("Failed to load the profit margin report.")}
            <Button
              onClick={() => queryClient.refetchQueries(["profit-margin-report"])}
              variant="outline"
              className="mt-4 mx-auto block"
            >
              {t("Try Again")}
            </Button>
          </div>
        )}

        {!error && (
          <>
            <Card className="mb-6 shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg font-medium">
                  <Percent className="h-5 w-5 text-emerald-600" />
                  {metric === "margin" ? t("Margin % by Category") : t("Profit by Category")}
                </CardTitle>
                <div className="inline-flex rounded-lg border p-0.5 text-sm w-fit mt-2">
                  {[["margin", "Margin %"], ["profit", "Profit $"]].map(([v, l]) => (
                    <button key={v} type="button" onClick={() => setMetric(v)} className={`px-3 py-1 rounded-md transition-colors ${metric === v ? "bg-primary text-white" : "hover:bg-muted"}`}>{t(l)}</button>
                  ))}
                </div>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <Skeleton className="h-72 rounded-lg" />
                ) : chartData.length === 0 ? (
                  <div className="text-gray-500 dark:text-gray-400 text-center py-10">
                    {t("No orders in this range yet")}
                  </div>
                ) : (
                  <LineChart
                    data={chartData}
                    index="label"
                    categories={topCategoryNames}
                    colors={AvailableChartColors.slice(0, topCategoryNames.length)}
                    valueFormatter={metric === "margin" ? percentFormatter : currencyFormatter}
                    className="h-72"
                  />
                )}
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
              <Card className="shadow-sm border-gray-200 dark:border-gray-800">
                <CardHeader><CardTitle className="text-lg font-medium">{t("Profit share by category")}</CardTitle></CardHeader>
                <CardContent>
                  {isLoading ? <Skeleton className="h-72 rounded-lg" /> : shareData.length === 0 ? (
                    <p className="text-gray-500 dark:text-gray-400 text-center py-10">{t("No data yet")}</p>
                  ) : (
                    <PieChart donut data={shareData} colors={AvailableChartColors} valueFormatter={currencyFormatter} centerValue={currencyFormatter(shareData.reduce((a, b) => a + b.value, 0))} centerLabel={t("Profit")} className="h-72" />
                  )}
                </CardContent>
              </Card>
              <Card className="shadow-sm border-gray-200 dark:border-gray-800">
                <CardHeader><CardTitle className="text-lg font-medium">{t("Top Products by Profit")}</CardTitle></CardHeader>
                <CardContent>
                  {isLoading ? <Skeleton className="h-72 rounded-lg" /> : topProductData.length === 0 ? (
                    <p className="text-gray-500 dark:text-gray-400 text-center py-10">{t("No data yet")}</p>
                  ) : (
                    <BarChart layout="vertical" data={topProductData} index="name" categories={[t("Profit")]} colors={["emerald"]} valueFormatter={currencyFormatter} showLegend={false} yAxisWidth={130} barCategoryGap="25%" className="h-72" />
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="shadow-sm border-gray-200 dark:border-gray-800 overflow-hidden">
                <CardHeader>
                  <CardTitle className="text-lg font-medium">{t("By Category")}</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {isLoading ? (
                    <div className="p-4"><Skeleton className="h-48 rounded-lg" /></div>
                  ) : byCategory.length === 0 ? (
                    <p className="text-gray-500 dark:text-gray-400 text-center py-8">{t("No data yet")}</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("Category")}</TableHead>
                          <TableHead className="text-end">{t("Revenue")}</TableHead>
                          <TableHead className="text-end">{t("Profit")}</TableHead>
                          <TableHead className="text-end">{t("Margin")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {byCategory.map((row) => (
                          <TableRow key={row.categoryKey}>
                            <TableCell className="font-medium text-gray-900 dark:text-gray-100">
                              {row.categoryName}
                            </TableCell>
                            <TableCell className="text-end">{currencyFormatter(row.revenue)}</TableCell>
                            <TableCell className={`text-end ${row.profit >= 0 ? "text-green-600" : "text-red-600"}`}>
                              {currencyFormatter(row.profit)}
                            </TableCell>
                            <TableCell className="text-end text-gray-600 dark:text-gray-400">
                              {percentFormatter(row.marginPercent)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              <Card className="shadow-sm border-gray-200 dark:border-gray-800 overflow-hidden">
                <CardHeader>
                  <CardTitle className="text-lg font-medium">{t("By Product")}</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {isLoading ? (
                    <div className="p-4"><Skeleton className="h-48 rounded-lg" /></div>
                  ) : byProduct.length === 0 ? (
                    <p className="text-gray-500 dark:text-gray-400 text-center py-8">{t("No data yet")}</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("Product")}</TableHead>
                          <TableHead className="text-end">{t("Revenue")}</TableHead>
                          <TableHead className="text-end">{t("Profit")}</TableHead>
                          <TableHead className="text-end">{t("Margin")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {byProduct.slice(0, 20).map((row) => (
                          <TableRow key={row.productKey}>
                            <TableCell>
                              <div className="font-medium text-gray-900 dark:text-gray-100 truncate max-w-[160px]">
                                {row.productName}
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">{row.categoryName}</div>
                            </TableCell>
                            <TableCell className="text-end">{currencyFormatter(row.revenue)}</TableCell>
                            <TableCell className={`text-end ${row.profit >= 0 ? "text-green-600" : "text-red-600"}`}>
                              {currencyFormatter(row.profit)}
                            </TableCell>
                            <TableCell className="text-end text-gray-600 dark:text-gray-400">
                              {percentFormatter(row.marginPercent)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
