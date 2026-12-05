"use client";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { dateLocale } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AreaChart } from "@/components/ui/charts/area-chart";
import { BarChart } from "@/components/ui/charts/bar-chart";
import { PieChart } from "@/components/ui/charts/pie-chart";
import { RadialChart } from "@/components/ui/charts/radial-chart";

const money = (v) => `$${Number(v || 0).toLocaleString()}`;

function periodLabel(period, g) {
  if (g === "year") return period;
  if (g === "month") {
    const [y, m] = period.split("-");
    return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString(dateLocale() || "en-US", { month: "short", year: "2-digit" });
  }
  return new Date(period).toLocaleDateString(dateLocale() || "en-US", { month: "short", day: "numeric" });
}

const Sub = ({ children }) => <p className="text-sm text-muted-foreground mt-1">{children}</p>;

export default function OverviewCharts({ range, startDate, endDate }) {
  const t = useT();
  const [g, setG] = useState("month");

  const trendsQ = useQuery({
    queryKey: ["ov-trends", g],
    queryFn: async () => (await axios.get("/api/dashboard/trends", { params: { granularity: g, limit: 12 } })).data,
  });
  const profitQ = useQuery({
    queryKey: ["dashboard-summary", range, startDate, endDate],
    queryFn: async () =>
      (await axios.get("/api/dashboard/profit", { params: { range, startDate: startDate || undefined, endDate: endDate || undefined } })).data,
  });
  const topQ = useQuery({
    queryKey: ["ov-top-products"],
    queryFn: async () => (await axios.get("/api/dashboard/top-products", { params: { limit: 6, sort: "profit" } })).data,
  });

  const sales = t("Sales");
  const purchases = t("Purchases");
  const trends = (trendsQ.data?.trends || []).map((r) => ({
    label: periodLabel(r.period, g),
    [sales]: r.salesTotal,
    [purchases]: r.purchasesTotal,
  }));

  const s = profitQ.data?.data?.selected || {};
  const statuses = [
    { name: t("Paid Orders"), value: s.paidOrdersCount || 0 },
    { name: t("Pending Orders"), value: s.pendingOrdersCount || 0 },
    { name: t("Partial Orders"), value: s.partialOrdersCount || 0 },
  ];
  const totalOrders = statuses.reduce((a, b) => a + b.value, 0);
  const revenue = s.totalAllOrdersValue || 0;
  const margin = revenue > 0 ? Math.max(0, Math.min(100, Math.round(((s.realProfit || 0) / revenue) * 100))) : 0;

  const profitLabel = t("Profit");
  const top = (topQ.data?.topProducts || []).map((p) => ({ name: p.name, [profitLabel]: Math.round(p.totalProfit || 0) }));

  const sk = (h) => <Skeleton className={`${h} rounded-lg`} />;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-8">
      <Card className="xl:col-span-2 shadow-sm">
        <CardHeader className="flex flex-row items-start justify-between gap-3 flex-wrap">
          <div>
            <CardTitle className="text-lg font-medium">{t("Sales vs Purchases")}</CardTitle>
            <Sub>{t("Last 12 periods")}</Sub>
          </div>
          <div className="inline-flex rounded-lg border p-0.5 text-sm">
            {[["day", "Daily"], ["month", "Monthly"], ["year", "Yearly"]].map(([v, l]) => (
              <button
                key={v}
                onClick={() => setG(v)}
                className={`px-3 py-1 rounded-md transition-colors ${g === v ? "bg-primary text-white" : "hover:bg-muted"}`}
              >
                {t(l)}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {trendsQ.isLoading ? sk("h-72") : (
            <AreaChart data={trends} index="label" categories={[sales, purchases]} colors={["blue", "amber"]} valueFormatter={money} className="h-72" />
          )}
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg font-medium">{t("Orders by status")}</CardTitle>
          <Sub>{t("Selected range")}</Sub>
        </CardHeader>
        <CardContent>
          {profitQ.isLoading ? sk("h-72") : (
            <PieChart
              donut
              data={statuses}
              colors={["emerald", "amber", "blue"]}
              centerValue={totalOrders.toLocaleString()}
              centerLabel={t("Orders")}
              valueFormatter={(v) => v.toLocaleString()}
              className="h-72"
            />
          )}
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg font-medium">{t("Profit margin")}</CardTitle>
          <Sub>{t("Real profit / revenue")}</Sub>
        </CardHeader>
        <CardContent>
          {profitQ.isLoading ? sk("h-56") : (
            <>
              <RadialChart value={margin} label={t("Margin")} color="emerald" />
              <div className="grid grid-cols-2 gap-3 text-center text-sm mt-2">
                <div>
                  <div className="text-muted-foreground">{t("Revenue")}</div>
                  <div className="font-semibold">{money(revenue)}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">{t("Real Profit")}</div>
                  <div className="font-semibold">{money(s.realProfit)}</div>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="xl:col-span-2 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg font-medium">{t("Most profitable products")}</CardTitle>
          <Sub>{t("Top 6 by total profit")}</Sub>
        </CardHeader>
        <CardContent>
          {topQ.isLoading ? sk("h-64") : top.length === 0 ? (
            <div className="text-center text-muted-foreground py-16">{t("No data yet")}</div>
          ) : (
            <BarChart
              layout="vertical"
              data={top}
              index="name"
              categories={[profitLabel]}
              colors={["violet"]}
              valueFormatter={money}
              showLegend={false}
              yAxisWidth={140}
              barCategoryGap="25%"
              className="h-64"
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
