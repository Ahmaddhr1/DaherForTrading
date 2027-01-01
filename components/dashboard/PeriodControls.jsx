"use client";
import React, { useState } from "react";
import { browserTimeZone } from "@/core/shared/timezone";
import { useT } from "@/core/shared/i18n/LangProvider";

const GRANULARITIES = [
  ["day", "Daily"],
  ["month", "Monthly"],
  ["year", "Yearly"],
];
const LIMITS = [6, 12, 24];

// Shared state for "by day/month/year". The date range itself comes from the
// dashboard's global filter (`range` = { startISO, endISO, days }); with no range
// (All Time) it shows the last N periods instead.
export function usePeriod(range = {}) {
  const [userGranularity, setGranularity] = useState(null);
  const [limit, setLimit] = useState(12);
  const hasRange = !!(range.startISO || range.endISO);
  // Pick a sensible default grain for the chosen range; the user can override.
  const auto = !hasRange ? "month" : range.days && range.days <= 45 ? "day" : range.days && range.days <= 800 ? "month" : "year";
  const granularity = userGranularity || auto;
  const params = {
    granularity,
    limit: hasRange ? undefined : limit,
    startDate: range.startISO,
    endDate: range.endISO,
    tz: browserTimeZone(),
  };
  return { granularity, setGranularity, limit, setLimit, hasRange, params };
}

const field = "border rounded-md text-sm px-2 py-1.5 bg-background focus:outline-none focus:ring-2 focus:ring-primary";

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
              className={`px-3 py-1 rounded-md transition-colors ${p.granularity === v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {t(l)}
            </button>
          ))}
        </div>
        {!p.hasRange && (
          <select value={p.limit} onChange={(e) => p.setLimit(parseInt(e.target.value))} className={field}>
            {LIMITS.map((n) => (
              <option key={n} value={n}>{t("Last")} {n}</option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
