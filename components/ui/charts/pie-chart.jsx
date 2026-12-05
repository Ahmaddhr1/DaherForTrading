"use client";
import React from "react";
import { Cell, Pie, PieChart as RPieChart, Label } from "recharts";
import { ChartContainer, ChartTooltip, ChartLegend } from "../chart";
import { cn } from "@/core/shared/utils";
import { AvailableChartColors, resolveColor } from "./chart-utils";
import { makeTooltip, legendEl } from "./shared";

// data: [{ name, value }]. donut=true shows a ring with optional centre text.
export function PieChart({ data = [], colors = AvailableChartColors, valueFormatter = (v) => String(v), donut = false, centerLabel, centerValue, showLegend = true, className }) {
  const config = {};
  data.forEach((d, i) => { config[d.name] = { label: d.name, color: resolveColor(colors[i % colors.length], i) }; });
  return (
    <ChartContainer config={config} className={cn("aspect-auto h-64 w-full", className)}>
      <RPieChart>
        <ChartTooltip content={makeTooltip(valueFormatter)} />
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={donut ? "58%" : 0} outerRadius="85%" paddingAngle={donut ? 2 : 0} strokeWidth={2}>
          {data.map((d, i) => <Cell key={d.name} fill={resolveColor(colors[i % colors.length], i)} />)}
          {donut && centerValue !== undefined && (
            <Label
              content={({ viewBox }) => viewBox && "cx" in viewBox ? (
                <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                  <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-2xl font-bold">{centerValue}</tspan>
                  {centerLabel && <tspan x={viewBox.cx} y={(viewBox.cy || 0) + 22} className="fill-muted-foreground text-xs">{centerLabel}</tspan>}
                </text>
              ) : null}
            />
          )}
        </Pie>
        {showLegend && <ChartLegend content={legendEl} />}
      </RPieChart>
    </ChartContainer>
  );
}
