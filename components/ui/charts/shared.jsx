"use client";
import React from "react";
import { ChartTooltipContent, ChartLegendContent } from "../chart";
import { resolveColor } from "./chart-utils";

export function buildConfig(categories, colors) {
  const cfg = {};
  categories.forEach((c, i) => {
    cfg[c] = { label: c, color: resolveColor(colors[i % colors.length], i) };
  });
  return cfg;
}

export const makeTooltip = (valueFormatter) => (
  <ChartTooltipContent
    formatter={(value, name, item) => (
      <div className="flex w-full items-center gap-2">
        <div className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: item.color || item.payload?.fill }} />
        <span className="text-muted-foreground">{name}</span>
        <span className="ms-auto font-mono font-medium tabular-nums text-foreground">
          {valueFormatter ? valueFormatter(value) : value}
        </span>
      </div>
    )}
  />
);

export const legendEl = <ChartLegendContent />;
