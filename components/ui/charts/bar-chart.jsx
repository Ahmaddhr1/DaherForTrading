"use client";
// shadcn bar chart (Recharts + ChartContainer). Same props as the old Tremor one.
import React from "react";
import { Bar, BarChart as RBarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartLegend } from "../chart";
import { cn } from "@/core/shared/utils";
import { AvailableChartColors, resolveColor } from "./chart-utils";
import { buildConfig, makeTooltip, legendEl } from "./shared";

export const BarChart = React.forwardRef(function BarChart(
  {
    data = [],
    index,
    categories = [],
    colors = AvailableChartColors,
    valueFormatter = (v) => String(v),
    showLegend = true,
    showXAxis = true,
    showYAxis = true,
    showGridLines = true,
    allowDecimals = true,
    yAxisWidth = 56,
    layout = "horizontal",
    barCategoryGap,
    type = "default",
    className,
  },
  ref
) {
  const config = buildConfig(categories, colors);
  const vertical = layout === "vertical";
  const stacked = type === "stacked" || type === "percent";
  const nameAxis = (
    <XAxis
      dataKey={vertical ? undefined : index}
      type={vertical ? "number" : "category"}
      hide={!showXAxis}
      tickLine={false}
      axisLine={false}
      tickMargin={8}
      minTickGap={16}
      allowDecimals={allowDecimals}
      tickFormatter={vertical ? valueFormatter : undefined}
    />
  );
  return (
    <ChartContainer config={config} className={cn("aspect-auto h-64 w-full", className)}>
      <RBarChart
        data={data}
        layout={layout}
        barCategoryGap={barCategoryGap}
        stackOffset={type === "percent" ? "expand" : undefined}
        margin={{ left: 4, right: 8, top: 8 }}
      >
        {showGridLines && <CartesianGrid vertical={vertical} horizontal={!vertical} strokeDasharray="3 3" />}
        {nameAxis}
        <YAxis
          dataKey={vertical ? index : undefined}
          type={vertical ? "category" : "number"}
          hide={!showYAxis}
          tickLine={false}
          axisLine={false}
          width={yAxisWidth}
          allowDecimals={allowDecimals}
          tickFormatter={vertical ? undefined : valueFormatter}
        />
        <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.4 }} content={makeTooltip(valueFormatter)} />
        {showLegend && categories.length > 1 && <ChartLegend content={legendEl} />}
        {categories.map((c, i) => (
          <Bar
            key={c}
            dataKey={c}
            fill={resolveColor(colors[i % colors.length], i)}
            radius={stacked ? 0 : 4}
            stackId={stacked ? "a" : undefined}
            maxBarSize={48}
          />
        ))}
      </RBarChart>
    </ChartContainer>
  );
});
