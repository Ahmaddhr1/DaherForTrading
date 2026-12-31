"use client";
import React from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { useT } from "@/core/shared/i18n/LangProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import InfoTip from "./InfoTip";
import PerformanceChart from "./PerformanceChart";
import { BarChart } from "@/components/ui/charts/bar-chart";
import { PieChart } from "@/components/ui/charts/pie-chart";
import { RadialChart } from "@/components/ui/charts/radial-chart";

const money = (v) => `$${Number(v || 0).toLocaleString()}`;

const Sub = ({ children }) => <p className="text-sm text-muted-foreground mt-1">{children}</p>;

export default function OverviewCharts({ range, startDate, endDate, g }) {
  const t = useT();

  const profitQ = useQuery({
    queryKey: ["dashboard-summary", range, startDate, endDate],
    queryFn: async () =>
      (await axios.get("/api/dashboard/profit", { params: { range, startDate: startDate || undefined, endDate: endDate || undefined } })).data,
  });
  const topQ = useQuery({
    queryKey: ["ov-top-products", range, startDate, endDate],
    queryFn: async () =>
      (await axios.get("/api/dashboard/top-products", { params: { limit: 6, sort: "profit", range, startDate: startDate || undefined, endDate: endDate || undefined } })).data,
  });

  const s = profitQ.data?.data?.selected || {};
  const statuses = [
    { name: t("Paid Orders"), value: s.paidOrdersCount || 0 },
    { name: t("Pending Orders"), value: s.pendingOrdersCount || 0 },
    { name: t("Partial Orders"), value: s.partialOrdersCount || 0 },
  ];
  const totalOrders = statuses.reduce((a, b) => a + b.value, 0);
  const revenue = s.totalAllOrdersValue || 0;
  const totalProfit = (s.realProfit || 0) + (s.expectedProfit || 0);
  const margin = revenue > 0 ? Math.max(0, Math.min(100, Math.round((totalProfit / revenue) * 100))) : 0;

  const profitLabel = t("Profit");
  const top = (topQ.data?.topProducts || []).map((p) => ({ name: p.name, [profitLabel]: Math.round(p.totalProfit || 0) }));

  const sk = (h) => <Skeleton className={`${h} rounded-lg`} />;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 mb-8">
      <PerformanceChart className="md:col-span-2 xl:col-span-4" range={g} />

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg font-medium flex items-center gap-2">{t("Orders by status")}<InfoTip text={t("Count of orders in the selected range by payment status: paid, pending (nothing paid) and partly paid.")} /></CardTitle>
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
          <CardTitle className="text-lg font-medium flex items-center gap-2">{t("Profit margin")}<InfoTip text={t("Total profit (realized + expected) divided by total sales in the selected range. Profit per order is selling price minus its cost at the time of sale.")} /></CardTitle>
          <Sub>{t("Profit / sales")}</Sub>
        </CardHeader>
        <CardContent>
          {profitQ.isLoading ? sk("h-56") : (
            <>
              <RadialChart value={margin} label={t("Margin")} color="emerald" />
              <div className="grid grid-cols-2 gap-3 text-center text-sm mt-2">
                <div>
                  <div className="text-muted-foreground">{t("Total Sales")}</div>
                  <div className="font-semibold">{money(revenue)}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">{t("Profit")}</div>
                  <div className="font-semibold">{money(totalProfit)}</div>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="md:col-span-2 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg font-medium flex items-center gap-2">{t("Most profitable products")}<InfoTip text={t("Products ranked by profit from their actual order lines in the selected range: price charged minus discount minus cost at the time of sale.")} /></CardTitle>
          <Sub>{t("Top 6 by profit in the selected range")}</Sub>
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
