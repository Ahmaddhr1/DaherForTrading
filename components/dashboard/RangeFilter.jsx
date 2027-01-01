"use client";
import React, { useState } from "react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { localDayStartISO, localDayEndISO } from "@/core/shared/dateUtils";

// Preset buttons (e.g. last 3/6/12 months) plus a Custom date range.
// `params` carries { months } for a preset, or { startDate, endDate } (ISO
// instants in the browser's local days) for a custom range.
export function useRange(defaultMonths = 6) {
  const [months, setMonths] = useState(defaultMonths);
  const [custom, setCustom] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const useDates = custom && (startDate || endDate);
  const params = useDates
    ? {
        startDate: startDate ? localDayStartISO(startDate) : undefined,
        endDate: endDate ? localDayEndISO(endDate) : undefined,
      }
    : { months };
  return { months, setMonths, custom, setCustom, startDate, setStartDate, endDate, setEndDate, params };
}

const field = "border rounded-md text-sm px-2 py-1.5 bg-background focus:outline-none focus:ring-2 focus:ring-primary";

export default function RangeFilter({ range, presets = [3, 6, 12], showPresets = true }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {showPresets && (
        <div className="inline-flex rounded-lg border p-0.5 text-sm">
          {presets.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => { range.setCustom(false); range.setMonths(m); }}
              className={`px-3 py-1 rounded-md transition-colors ${!range.custom && range.months === m ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {t("Last")} {m}{t("mo")}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={() => range.setCustom(!range.custom)}
        className={`text-sm px-2.5 py-1.5 rounded-md border transition-colors ${range.custom ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}
      >
        {t("Custom Range")}
      </button>
      {range.custom && (
        <>
          <input type="date" value={range.startDate} onChange={(e) => range.setStartDate(e.target.value)} className={field} />
          <span className="text-muted-foreground text-sm">{t("to")}</span>
          <input type="date" value={range.endDate} onChange={(e) => range.setEndDate(e.target.value)} className={field} />
        </>
      )}
    </div>
  );
}
