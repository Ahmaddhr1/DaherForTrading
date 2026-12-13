"use client";
import { useT } from "@/core/shared/i18n/LangProvider";

import { useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";

// A select box where several options can be ticked. Closed it is one line
// showing a summary; open, it expands in place (not a floating popover, so it
// also works inside a scrolling modal) with a search box, All / Clear and a
// scrollable checklist.
//
// options: [{ id, label, hint?, checked?, disabled? }]  - `checked` overrides
//          the selected set for a row (used for rows implied by another pick)
// selected: Set of ids; onToggle(id); onAll(); onClear()
export function MultiSelect({ options, selected, onToggle, onAll, onClear, summary, searchable = true, listHeight = "max-h-56" }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label?.toLowerCase().includes(q)) : options;
  }, [options, query]);

  return (
    <div className="rounded-md border bg-background">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex h-10 w-full items-center justify-between gap-2 px-3 text-sm"
      >
        <span className="truncate text-start text-gray-900 dark:text-gray-100">{summary}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="border-t p-2">
          <div className="mb-2 flex items-center gap-2">
            {searchable && (
              <div className="relative min-w-0 flex-1">
                <Search className="absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("Search...")}
                  className="h-9 w-full rounded-md border bg-background ps-8 pe-2 text-sm"
                />
              </div>
            )}
            <div className="ms-auto flex shrink-0 gap-3 text-xs text-primary">
              {onAll && <button type="button" onClick={onAll}>{t("All")}</button>}
              {onClear && <button type="button" onClick={onClear}>{t("Clear")}</button>}
            </div>
          </div>
          <div className={`${listHeight} overflow-y-auto`}>
            {shown.map((o) => (
              <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-800/60">
                <input
                  type="checkbox"
                  checked={o.checked ?? selected.has(o.id)}
                  disabled={o.disabled}
                  onChange={() => onToggle(o.id)}
                  className="h-4 w-4 rounded border-gray-300 dark:border-gray-700"
                />
                <span className="min-w-0 flex-1 truncate text-sm text-gray-900 dark:text-gray-100">{o.label}</span>
                {o.hint && <span className="shrink-0 text-xs text-gray-400">{o.hint}</span>}
              </label>
            ))}
            {shown.length === 0 && <p className="p-3 text-center text-sm text-gray-500">{t("No matches")}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
