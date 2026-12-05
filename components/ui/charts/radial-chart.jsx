"use client";
import React from "react";
import { PolarAngleAxis, RadialBar, RadialBarChart } from "recharts";
import { ChartContainer, ChartTooltip } from "../chart";
import { cn } from "@/core/shared/utils";
import { resolveColor } from "./chart-utils";
import { makeTooltip } from "./shared";

// Gauge for a single value (e.g. margin %). value/max.
export function RadialChart({ value = 0, max = 100, color = "emerald", label, valueFormatter = (v) => `${v}%`, className }) {
  const col = resolveColor(color);
  const config = { value: { label: label || "Value", color: col } };
  return (
    <ChartContainer config={config} className={cn("mx-auto aspect-square h-56", className)}>
      <RadialBarChart data={[{ name: label || "Value", value, fill: col }]} startAngle={90} endAngle={-270} innerRadius="72%" outerRadius="100%">
        <PolarAngleAxis type="number" domain={[0, max]} tick={false} />
        <ChartTooltip content={makeTooltip(valueFormatter)} />
        <RadialBar dataKey="value" background cornerRadius={10} />
        <text x="50%" y="50%" textAnchor="middle" dominantBaseline="middle" className="fill-foreground text-3xl font-bold">{valueFormatter(value)}</text>
      </RadialBarChart>
    </ChartContainer>
  );
}
