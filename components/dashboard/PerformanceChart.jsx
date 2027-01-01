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
import { LineChart } from "@/components/ui/charts/line-chart";
import InfoTip from "./InfoTip";
import PeriodControls, { usePeriod } from "./PeriodControls";

const money = (v) => `$${Number(v || 0).toLocaleString()}`;

export function periodLabel(period, g) {
  if (g === "year") return period;
  if (g === "month") {
    const [y, m] = period.split("-");
    return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString(dateLocale() || "en-US", { month: "short", year: "2-digit" });
  }
  return new Date(period).toLocaleDateString(dateLocale() || "en-US", { month: "short", day: "numeric" });
}

// key = field in /api/dashboard/trends rows
const METRICS = [
  { key: "salesTotal", label: "Sales", color: "blue" },
  { key: "purchasesTotal", label: "Purchases", color: "amber" },
  { key: "realProfit", label: "Profit", color: "emerald" },
  { key: "profit", label: "Sales − Purchases", color: "violet" },
];
const DOT = { blue: "#3b82f6", amber: "#f59e0b", emerald: "#10b981", violet: "#8b5cf6" };
const TYPES = [
  ["bar", "Bars"],
  ["line", "Line"],
  ["area", "Area"],
];

// One chart to answer "how much did I sell / buy / profit each month":
// pick any mix of metrics, the chart type, day/month/year, and a date range.
export default function PerformanceChart({ className = "", range }) {
  const t = useT();
  const period = usePeriod(range);
  const [selected, setSelected] = useState(["salesTotal", "purchasesTotal", "realProfit"]);
  const [type, setType] = useState("bar");

  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-trends", period.params],
    queryFn: async () => (await axios.get("/api/dashboard/trends", { params: period.params })).data,
  });

  const active = METRICS.filter((m) => selected.includes(m.key));
  const rows = (data?.trends || []).map((r) => {
    const row = { label: periodLabel(r.period, period.granularity) };
    active.forEach((m) => { row[t(m.label)] = r[m.key] || 0; });
    return row;
  });
  const totals = active.map((m) => ({
    ...m,
    total: (data?.trends || []).reduce((a, r) => a + (r[m.key] || 0), 0),
  }));
  const categories = active.map((m) => t(m.label));
  const colors = active.map((m) => m.color);

  const toggle = (k) =>
    setSelected((cur) => (cur.includes(k) ? (cur.length > 1 ? cur.filter((x) => x !== k) : cur) : [...cur, k]));

  const chartProps = { data: rows, index: "label", categories, colors, valueFormatter: money, className: "h-80" };

  return (
    <Card className={`shadow-sm ${className}`}>
      <CardHeader className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div>
            <CardTitle className="text-lg font-medium flex items-center gap-2">{t("Business performance")}<InfoTip text={t("Grouped by day, month or year. Sales = finalized orders. Purchases = purchases recorded. Profit = selling price minus cost on those sales. Sales − Purchases = sales minus purchases for that period.")} /></CardTitle>
            <p className="text-sm text-muted-foreground mt-1">{t("Sales, purchases and profit by period")}</p>
          </div>
          <PeriodControls period={period} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {METRICS.map((m) => {
              const on = selected.includes(m.key);
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => toggle(m.key)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm transition-colors ${on ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/60"}`}
                >
                  <span className="h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: DOT[m.color], backgroundColor: on ? DOT[m.color] : "transparent" }} />
                  {t(m.label)}
                </button>
              );
            })}
          </div>
          <div className="inline-flex rounded-lg border p-0.5 text-sm">
            {TYPES.map(([v, l]) => (
              <button
                key={v}
                type="button"
                onClick={() => setType(v)}
                className={`px-3 py-1 rounded-md transition-colors ${type === v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                {t(l)}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-80 rounded-lg" />
        ) : error ? (
          <div className="text-red-500 text-center py-10">{t("Failed to load trends")}</div>
        ) : rows.length === 0 ? (
          <div className="text-muted-foreground text-center py-16">{t("No data yet for this range")}</div>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-6 gap-y-1 mb-3 text-sm text-muted-foreground">
              {totals.map((m) => (
                <span key={m.key}>
                  {t(m.label)}: <span className="font-semibold text-foreground">{money(m.total)}</span>
                </span>
              ))}
            </div>
            {type === "bar" && <BarChart {...chartProps} />}
            {type === "line" && <LineChart {...chartProps} />}
            {type === "area" && <AreaChart {...chartProps} />}
          </>
        )}
      </CardContent>
    </Card>
  );
}
