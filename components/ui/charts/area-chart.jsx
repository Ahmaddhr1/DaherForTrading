"use client";
import React from "react";
import { Area, AreaChart as RAreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartLegend } from "../chart";
import { cn } from "@/core/shared/utils";
import { AvailableChartColors, resolveColor } from "./chart-utils";
import { buildConfig, makeTooltip, legendEl } from "./shared";

export function AreaChart({ data = [], index, categories = [], colors = AvailableChartColors, valueFormatter = (v) => String(v), showLegend = true, stacked = false, yAxisWidth = 56, className }) {
  const config = buildConfig(categories, colors);
  const uid = React.useId().replace(/:/g, "");
  return (
    <ChartContainer config={config} className={cn("aspect-auto h-64 w-full", className)}>
      <RAreaChart data={data} margin={{ left: 4, right: 12, top: 8 }}>
        <defs>
          {categories.map((c, i) => {
            const col = resolveColor(colors[i % colors.length], i);
            return (
              <linearGradient key={c} id={`${uid}-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={col} stopOpacity={0.5} />
                <stop offset="95%" stopColor={col} stopOpacity={0.04} />
              </linearGradient>
            );
          })}
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey={index} tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} width={yAxisWidth} tickFormatter={valueFormatter} />
        <ChartTooltip cursor={false} content={makeTooltip(valueFormatter)} />
        {showLegend && categories.length > 1 && <ChartLegend content={legendEl} />}
        {categories.map((c, i) => (
          <Area key={c} dataKey={c} type="monotone" stroke={resolveColor(colors[i % colors.length], i)} strokeWidth={2} fill={`url(#${uid}-${i})`} stackId={stacked ? "a" : undefined} />
        ))}
      </RAreaChart>
    </ChartContainer>
  );
}
