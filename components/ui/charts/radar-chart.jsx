"use client";
import React from "react";
import { PolarAngleAxis, PolarGrid, Radar, RadarChart as RRadarChart } from "recharts";
import { ChartContainer, ChartTooltip, ChartLegend } from "../chart";
import { cn } from "@/core/shared/utils";
import { AvailableChartColors, resolveColor } from "./chart-utils";
import { buildConfig, makeTooltip, legendEl } from "./shared";

export function RadarChart({ data = [], index, categories = [], colors = AvailableChartColors, valueFormatter = (v) => String(v), showLegend = true, className }) {
  const config = buildConfig(categories, colors);
  return (
    <ChartContainer config={config} className={cn("aspect-auto h-64 w-full", className)}>
      <RRadarChart data={data}>
        <ChartTooltip content={makeTooltip(valueFormatter)} />
        <PolarAngleAxis dataKey={index} />
        <PolarGrid />
        {categories.map((c, i) => {
          const col = resolveColor(colors[i % colors.length], i);
          return <Radar key={c} dataKey={c} stroke={col} fill={col} fillOpacity={0.35} />;
        })}
        {showLegend && categories.length > 1 && <ChartLegend content={legendEl} />}
      </RRadarChart>
    </ChartContainer>
  );
}
