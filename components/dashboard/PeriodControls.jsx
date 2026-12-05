"use client";
import React, { useState } from "react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { localDayStartISO, localDayEndISO } from "@/core/shared/dateUtils";

const GRANULARITIES = [
  ["day", "Daily"],
  ["month", "Monthly"],
  ["year", "Yearly"],
];
const LIMITS = [6, 12, 24];

// Shared state for "by day/month/year" + "last N" or a custom date range.
// `params` is ready to send to /api/dashboard/trends (or real-profit).
export function usePeriod(initial = {}) {
  const [granularity, setGranularity] = useState(initial.granularity || "month");
  const [limit, setLimit] = useState(initial.limit || 12);
  const [custom, setCustom] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const hasRange = custom && (startDate || endDate);
  const params = {
    granularity,
    limit: custom ? undefined : limit,
    startDate: hasRange && startDate ? localDayStartISO(startDate) : undefined,
    endDate: hasRange && endDate ? localDayEndISO(endDate) : undefined,
  };
  return {
    granularity, setGranularity, limit, setLimit, custom, setCustom,
    startDate, setStartDate, endDate, setEndDate, params,
  };
}

const field = "border rounded-md text-sm px-2 py-1.5 bg-background focus:outline-none focus:ring-2 focus:ring-blue-500";

export default function PeriodControls({ period }) {
  const t = useT();
  const p = period;
  return (
    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border p-0.5 text-sm">
          {GRANULARITIES.map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => p.setGranularity(v)}
              className={`px-3 py-1 rounded-md transition-colors ${p.granularity === v ? "bg-primary text-white" : "hover:bg-muted"}`}
            >
              {t(l)}
            </button>
          ))}
        </div>
        {!p.custom && (
          <select value={p.limit} onChange={(e) => p.setLimit(parseInt(e.target.value))} className={field}>
            {LIMITS.map((n) => (
              <option key={n} value={n}>{t("Last")} {n}</option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={() => p.setCustom(!p.custom)}
          className={`text-sm px-2.5 py-1.5 rounded-md border transition-colors ${p.custom ? "bg-primary text-white border-primary" : "hover:bg-muted"}`}
        >
          {t("Custom Range")}
        </button>
      </div>
      {p.custom && (
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={p.startDate} onChange={(e) => p.setStartDate(e.target.value)} className={field} />
          <span className="text-muted-foreground text-sm">{t("to")}</span>
          <input type="date" value={p.endDate} onChange={(e) => p.setEndDate(e.target.value)} className={field} />
        </div>
      )}
    </div>
  );
}
