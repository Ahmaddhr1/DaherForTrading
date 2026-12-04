"use client";
// Sizes report: for one option (Size, Color, Fabric...), units sold, revenue,
// what's still in stock and the sell-through rate - which sizes to reorder
// and which sit on the shelf.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { BarChart3, Loader2 } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useOptionLists, Swatch } from "@/modules/ui/lists";
import { PhoneCards } from "@/components/ui/table";

const RANGES = [
  [30, "Last 30 days"],
  [90, "Last 90 days"],
  [365, "Last 12 months"],
  [0, "All time"],
];

export default function OptionReport() {
  const t = useT();
  const { lists, byKey } = useOptionLists();
  const variantLists = lists.filter((l) => l.kind === "variant");
  const [list, setList] = useState("");
  const [days, setDays] = useState(90);
  const preferred = ["size", "furniture-size", "storage", "shoe-size"].find((k) => variantLists.some((l) => l.key === k));
  const active = list || preferred || variantLists.find((l) => l.key !== "color")?.key || variantLists[0]?.key || "";
  const from = useMemo(() => (days ? new Date(Date.now() - days * 864e5).toISOString() : undefined), [days]);
  const { data, isLoading } = useQuery({
    queryKey: ["styles", "report", active, days],
    queryFn: async () => (await axios.get("/api/modules/styles/report", { params: { list: active, from } })).data,
    enabled: !!active,
  });
  const rows = data?.rows || [];
  const maxSold = Math.max(1, ...rows.map((r) => r.sold));
  const hex = (v) => byKey(active)?.values.find((x) => x.value === v)?.hex;
  const totals = rows.reduce((a, r) => ({ sold: a.sold + r.sold, stock: a.stock + r.stock, revenue: a.revenue + r.revenue }), { sold: 0, stock: 0, revenue: 0 });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl sm:text-2xl font-bold">
          <BarChart3 className="h-6 w-6" /> {t("Sizes report")}
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">{t("Which sizes and colors sell, and which sit on the shelf - across every style. Returns are subtracted.")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <select value={active} onChange={(e) => setList(e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30" aria-label={t("Option")}>
          {variantLists.map((l) => (
            <option key={l.key} value={l.key}>
              {t(l.optionName || l.name)}
            </option>
          ))}
        </select>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30" aria-label={t("Period")}>
          {RANGES.map(([d, label]) => (
            <option key={d} value={d}>
              {t(label)}
            </option>
          ))}
        </select>
      </div>
      <Card className="shadow-sm border-gray-200 dark:border-gray-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">{t(data?.name || "")}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
          ) : !rows.length ? (
            <p className="py-6 text-center text-sm text-gray-500">{t("No styles use this option yet.")}</p>
          ) : (
            <div className="overflow-x-auto">
              <PhoneCards><table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 text-xs text-gray-500">
                    <th className="p-2 text-start">{t(data?.name || "")}</th>
                    <th className="p-2 text-start">{t("Sold")}</th>
                    <th className="w-1/3 p-2" />
                    <th className="p-2 text-end">{t("Revenue")}</th>
                    <th className="p-2 text-end">{t("In stock")}</th>
                    <th className="p-2 text-end">{t("Sell-through")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.value} className="border-b border-gray-100 dark:border-gray-800">
                      <td className="p-2 font-medium">
                        <span className="inline-flex items-center gap-1.5">
                          <Swatch hex={hex(r.value)} className="h-3.5 w-3.5" />
                          {t(r.value)}
                        </span>
                      </td>
                      <td className="p-2 font-semibold">{r.sold}</td>
                      <td className="p-2">
                        <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-800">
                          <div className="h-2 rounded-full bg-blue-600" style={{ width: `${(r.sold / maxSold) * 100}%` }} />
                        </div>
                      </td>
                      <td className="p-2 text-end ltr-text">${r.revenue.toFixed(2)}</td>
                      <td className={`p-2 text-end ${r.stock === 0 && r.sold > 0 ? "font-semibold text-red-600" : ""}`}>{r.stock}</td>
                      <td className="p-2 text-end">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.sellThrough >= 60 ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" : r.sellThrough >= 25 ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300"}`}>
                          {r.sellThrough}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="text-sm font-semibold">
                    <td className="p-2">{t("Total")}</td>
                    <td className="p-2">{totals.sold}</td>
                    <td />
                    <td className="p-2 text-end ltr-text">${totals.revenue.toFixed(2)}</td>
                    <td className="p-2 text-end">{totals.stock}</td>
                    <td />
                  </tr>
                </tfoot>
              </table></PhoneCards>
              <p className="mt-3 text-xs text-gray-500">{t("Sell-through = sold ÷ (sold + in stock). High: reorder that size. Low: discount it or order less next time.")}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
