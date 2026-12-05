"use client";
// shadcn line chart (Recharts + ChartContainer). Same props as the old Tremor one.
import React from "react";
import { CartesianGrid, Line, LineChart as RLineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartLegend } from "../chart";
import { cn } from "@/core/shared/utils";
import { AvailableChartColors, resolveColor } from "./chart-utils";
import { buildConfig, makeTooltip, legendEl } from "./shared";

export const LineChart = React.forwardRef(function LineChart(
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
    connectNulls = false,
    className,
  },
  ref
) {
  const config = buildConfig(categories, colors);
  return (
    <ChartContainer config={config} className={cn("aspect-auto h-64 w-full", className)}>
      <RLineChart data={data} margin={{ left: 4, right: 12, top: 8 }}>
        {showGridLines && <CartesianGrid vertical={false} strokeDasharray="3 3" />}
        <XAxis dataKey={index} hide={!showXAxis} tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
        <YAxis hide={!showYAxis} tickLine={false} axisLine={false} width={yAxisWidth} allowDecimals={allowDecimals} tickFormatter={valueFormatter} />
        <ChartTooltip cursor={{ strokeDasharray: "3 3" }} content={makeTooltip(valueFormatter)} />
        {showLegend && categories.length > 1 && <ChartLegend content={legendEl} />}
        {categories.map((c, i) => {
          const col = resolveColor(colors[i % colors.length], i);
          return (
            <Line key={c} dataKey={c} type="monotone" stroke={col} strokeWidth={2.5} dot={{ r: 3, fill: col, strokeWidth: 0 }} activeDot={{ r: 5 }} connectNulls={connectNulls} />
          );
        })}
      </RLineChart>
    </ChartContainer>
  );
});
