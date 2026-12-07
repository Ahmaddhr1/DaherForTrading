"use client";
// One date filter for the whole dashboard: quick presets + custom dates, always
// visible at the top. `useGlobalRange()` also works out the "previous period"
// (same length, same point in the cycle) so cards can show a comparison.
import React, { useMemo, useState } from "react";
import { CalendarRange } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { dateLocale } from "@/core/shared/i18n";
import { getTodayDateString, localDayStartISO, localDayEndISO } from "@/core/shared/dateUtils";

const PRESETS = [
  ["today", "Today"],
  ["week", "This Week"],
  ["month", "This Month"],
  ["lastMonth", "Last Month"],
  ["year", "This Year"],
  ["all", "All Time"],
  ["custom", "Custom Range"],
];

const pad = (n) => String(n).padStart(2, "0");
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => new Date(`${s}T00:00:00`);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d, n) => {
  const first = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last));
};
const minDate = (a, b) => (a < b ? a : b);

// -> { from, to, prevFrom, prevTo } as "YYYY-MM-DD" ("" = no limit / no comparison)
export function resolvePreset(preset, customFrom, customTo, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let from, to, prevFrom, prevTo;
  switch (preset) {
    case "today":
      from = to = today;
      prevFrom = prevTo = addDays(today, -1);
      break;
    case "week": {
      const diff = (today.getDay() === 0 ? -6 : 1) - today.getDay();
      from = addDays(today, diff);
      to = addDays(from, 6);
      prevFrom = addDays(from, -7);
      prevTo = addDays(minDate(to, today), -7);
      break;
    }
    case "month":
      from = new Date(today.getFullYear(), today.getMonth(), 1);
      to = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      prevFrom = addMonths(from, -1);
      prevTo = addMonths(minDate(to, today), -1);
      break;
    case "lastMonth":
      from = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      to = new Date(today.getFullYear(), today.getMonth(), 0);
      prevFrom = addMonths(from, -1);
      prevTo = new Date(from.getFullYear(), from.getMonth(), 0);
      break;
    case "year":
      from = new Date(today.getFullYear(), 0, 1);
      to = new Date(today.getFullYear(), 11, 31);
      prevFrom = addMonths(from, -12);
      prevTo = addMonths(minDate(to, today), -12);
      break;
    case "custom": {
      if (!customFrom || !customTo) return { from: customFrom || "", to: customTo || "", prevFrom: "", prevTo: "" };
      from = parse(customFrom);
      to = parse(customTo);
      const len = Math.round((to - from) / 864e5) + 1;
      if (len < 1) return { from: customFrom, to: customTo, prevFrom: "", prevTo: "" };
      prevFrom = addDays(from, -len);
      prevTo = addDays(from, -1);
      break;
    }
    default:
      return { from: "", to: "", prevFrom: "", prevTo: "" };
  }
  return { from: fmt(from), to: fmt(to), prevFrom: fmt(prevFrom), prevTo: fmt(prevTo) };
}

export function useGlobalRange(initial = "all") {
  const [preset, setPreset] = useState(initial);
  const [customFrom, setCustomFrom] = useState(getTodayDateString());
  const [customTo, setCustomTo] = useState(getTodayDateString());
  const r = useMemo(() => resolvePreset(preset, customFrom, customTo), [preset, customFrom, customTo]);
  const limited = preset !== "all" && (r.from || r.to);
  return {
    preset, setPreset, customFrom, setCustomFrom, customTo, setCustomTo,
    ...r,
    // Server-facing: "all" = no limit, otherwise exact local-day instants.
    range: limited ? "custom" : "all",
    startISO: limited && r.from ? localDayStartISO(r.from) : undefined,
    endISO: limited && r.to ? localDayEndISO(r.to) : undefined,
    prev: limited && r.prevFrom ? { startISO: localDayStartISO(r.prevFrom), endISO: localDayEndISO(r.prevTo) } : null,
    days: limited && r.from && r.to ? Math.round((parse(r.to) - parse(r.from)) / 864e5) + 1 : null,
  };
}

const chip = "whitespace-nowrap px-3 py-1.5 rounded-full border text-sm transition-colors";

export default function GlobalRange({ g }) {
  const t = useT();
  const loc = dateLocale() || "en-US";
  const todayStr = getTodayDateString();
  const partial = g.range !== "all" && g.to > todayStr && g.from <= todayStr;
  const shownTo = partial ? todayStr : g.to;
  const show = (s) => parse(s).toLocaleDateString(loc, { day: "numeric", month: "short", year: "numeric" });
  return (
    <div className="mb-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 shadow-sm">
      <div className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
        <CalendarRange className="h-4 w-4 text-blue-600" />
        {t("Date Range")}
      </div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" style={{ scrollbarWidth: "none" }}>
        {PRESETS.map(([v, l]) => (
          <button
            key={v}
            type="button"
            onClick={() => g.setPreset(v)}
            className={`${chip} ${g.preset === v ? "bg-primary text-white border-primary" : "hover:bg-muted"}`}
          >
            {t(l)}
          </button>
        ))}
      </div>
      {g.preset === "custom" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input type="date" value={g.customFrom} max={g.customTo || undefined} onChange={(e) => g.setCustomFrom(e.target.value)} className="border rounded-md text-sm px-2 py-1.5 bg-background" />
          <span className="text-gray-400 text-sm">{t("to")}</span>
          <input type="date" value={g.customTo} min={g.customFrom || undefined} onChange={(e) => g.setCustomTo(e.target.value)} className="border rounded-md text-sm px-2 py-1.5 bg-background" />
        </div>
      )}
      <div className="mt-3 flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:gap-x-6 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">{t("Showing")}</span>
          <span className="font-medium text-gray-800 dark:text-gray-100">
            {g.range === "all"
              ? t("Showing all your data")
              : g.from === shownTo
                ? show(g.from)
                : `${g.from ? show(g.from) : ""} – ${shownTo ? show(shownTo) : ""}`}
            {partial && <span className="ms-1 text-xs font-normal text-gray-500">({t("so far")})</span>}
          </span>
        </div>
        {g.prev && g.prevFrom && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-gray-100 dark:bg-gray-800 px-2.5 py-0.5 text-xs font-semibold text-gray-600 dark:text-gray-300">{t("Compared with")}</span>
            <span className="font-medium text-gray-800 dark:text-gray-100">
              {g.prevFrom === g.prevTo ? show(g.prevFrom) : `${show(g.prevFrom)} – ${show(g.prevTo)}`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
