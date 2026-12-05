"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart } from "@/components/ui/charts/bar-chart";
import { LineChart } from "@/components/ui/charts/line-chart";
import { AreaChart } from "@/components/ui/charts/area-chart";
import { PieChart } from "@/components/ui/charts/pie-chart";
import { RadarChart } from "@/components/ui/charts/radar-chart";
import { RadialChart } from "@/components/ui/charts/radial-chart";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul"];
const trend = months.map((m, i) => ({ m, Sales: [4200, 5100, 4800, 6300, 7200, 6900, 8400][i], Purchases: [3100, 3600, 3900, 4200, 5000, 4700, 5600][i] }));
const share = [
  { name: "Clothes", value: 420 },
  { name: "Shoes", value: 260 },
  { name: "Bags", value: 180 },
  { name: "Accessories", value: 140 },
];
const radar = ["Clothes", "Shoes", "Bags", "Perfume", "Kids", "Sport"].map((c, i) => ({ c, Margin: [38, 32, 45, 52, 28, 35][i], Turnover: [60, 45, 30, 25, 55, 40][i] }));
const money = (v) => `$${Number(v).toLocaleString()}`;

const Box = ({ title, children }) => (
  <Card className="shadow-sm">
    <CardHeader><CardTitle className="text-base font-medium">{title}</CardTitle></CardHeader>
    <CardContent>{children}</CardContent>
  </Card>
);

export default function ChartExamples() {
  return (
    <div className="p-4 md:p-6 space-y-6">
      <h1 className="text-2xl font-semibold">Chart examples</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <Box title="Bar chart"><BarChart data={trend} index="m" categories={["Sales", "Purchases"]} colors={["blue", "amber"]} valueFormatter={money} /></Box>
        <Box title="Line chart"><LineChart data={trend} index="m" categories={["Sales", "Purchases"]} colors={["emerald", "violet"]} valueFormatter={money} /></Box>
        <Box title="Area chart"><AreaChart data={trend} index="m" categories={["Sales", "Purchases"]} colors={["blue", "emerald"]} valueFormatter={money} /></Box>
        <Box title="Stacked bar"><BarChart type="stacked" data={trend} index="m" categories={["Sales", "Purchases"]} colors={["blue", "amber"]} valueFormatter={money} /></Box>
        <Box title="Pie chart"><PieChart data={share} colors={["blue", "emerald", "amber", "violet"]} valueFormatter={(v) => `${v} pcs`} /></Box>
        <Box title="Donut chart"><PieChart donut centerValue="1,000" centerLabel="Items" data={share} colors={["blue", "emerald", "amber", "violet"]} valueFormatter={(v) => `${v} pcs`} /></Box>
        <Box title="Radar chart"><RadarChart data={radar} index="c" categories={["Margin", "Turnover"]} colors={["emerald", "blue"]} valueFormatter={(v) => `${v}%`} /></Box>
        <Box title="Radial gauge (profit margin)"><RadialChart value={38} label="Margin" /></Box>
        <Box title="Horizontal bar (top customers)"><BarChart layout="vertical" yAxisWidth={90} data={share} index="name" categories={["value"]} colors={["violet"]} showLegend={false} /></Box>
      </div>
    </div>
  );
}
