"use client";
// Product picker for order / purchase lines: looks like a select box; open
// it and type to search. Searching waits until typing pauses (300 ms) and
// asks the server for the best matches (name, brand, barcode), so it stays
// quick with thousands of products. Opened empty, it shows the best sellers.
// Arrow keys + Enter work, Escape closes.
//
// Props:
//   value        - selected product id
//   selected     - the selected product (for its name), if known
//   onSelect(p)  - called with the full product object
//   renderMeta(p)- small line under the name (price, stock...)
//   load(params) - fetches products (useProductCache().load)
import { useEffect, useRef, useState } from "react";
import { ChevronsUpDown, Loader2, Search, Package, X } from "lucide-react";
import { useProductCache } from "@/core/products/useProductCache";
import { useT } from "@/core/shared/i18n/LangProvider";

const DEBOUNCE = 300;

export function ProductSelect({ id, value, selected, onSelect, onClear, renderMeta, load, placeholder, disabled, className = "", excludeIds }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef(null);
  const input = useRef(null);
  const seq = useRef(0);

  // Debounced search while open.
  useEffect(() => {
    if (!open) return;
    const mine = ++seq.current;
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const list = await load({ q: query.trim(), limit: 20 });
        if (mine === seq.current) {
          setResults(list);
          setHi(0);
        }
      } catch {
        if (mine === seq.current) setResults([]);
      } finally {
        if (mine === seq.current) setBusy(false);
      }
    }, query ? DEBOUNCE : 0);
    return () => clearTimeout(timer);
  }, [query, open, load]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const choose = (p) => {
    onSelect(p);
    setOpen(false);
    setQuery("");
  };
  const onKey = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) return setOpen(true);
      setHi((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open && results[hi]) choose(results[hi]);
    } else if (e.key === "Escape") {
      setOpen(false);
      input.current?.blur();
    }
  };

  return (
    <div ref={box} className={`relative ${className}`}>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          id={id}
          ref={input}
          type="text"
          autoComplete="off"
          disabled={disabled}
          value={open ? query : selected?.name || ""}
          placeholder={open ? t("Type a name, brand or barcode...") : placeholder || t("Select a product")}
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKey}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          className="h-10 w-full rounded-md border border-input bg-transparent ps-9 pe-9 text-sm shadow-xs outline-none placeholder:text-gray-400 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30"
        />
        {onClear && selected && !open ? (
          <button type="button" onClick={onClear} className="absolute end-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800" aria-label={t("Clear")}>
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-gray-400">
            {busy && open ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronsUpDown className="h-4 w-4" />}
          </span>
        )}
      </div>
      {open && (
        <div role="listbox" className="absolute z-50 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-800 dark:bg-gray-950">
          {!query && results.length > 0 && <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t("Best sellers")}</p>}
          {(excludeIds ? results.filter((p) => !excludeIds.includes(p._id)) : results).map((p, i) => (
            <button
              key={p._id}
              type="button"
              role="option"
              aria-selected={p._id === value}
              onMouseEnter={() => setHi(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
              className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start ${i === hi ? "bg-gray-100 dark:bg-gray-800" : ""} ${p._id === value ? "font-semibold" : ""}`}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-md bg-gray-100 dark:bg-gray-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.img?.[0] ? <img src={p.img[0]} alt="" className="h-full w-full object-cover" /> : <Package className="h-4 w-4 text-gray-400" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{p.name}</span>
                {renderMeta && <span className="block truncate text-xs font-normal text-gray-500 dark:text-gray-400">{renderMeta(p)}</span>}
              </span>
            </button>
          ))}
          {!busy && results.length === 0 && <p className="px-3 py-4 text-center text-sm text-gray-500">{query ? t("No products match \"{0}\"", { 0: query }) : t("No products yet")}</p>}
          {busy && results.length === 0 && <p className="px-3 py-4 text-center text-sm text-gray-500">{t("Searching...")}</p>}
        </div>
      )}
    </div>
  );
}

// The products behind a list of ids (names, photos), fetched once - for
// showing saved choices without loading the whole catalog.
export function useProductsByIds(ids = []) {
  const cache = useProductCache();
  const key = [...new Set(ids.map(String))].sort().join(",");
  useEffect(() => {
    const missing = key ? key.split(",").filter((id) => !cache.get(id)) : [];
    if (missing.length) cache.load({ ids: missing.join(",") }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return cache;
}

// Several products (featured, hidden, on sale, "goes well with"...): the
// chosen ones as chips, plus a search box to add more.
export function ProductMultiSelect({ value = [], onChange, max = 60, placeholder, emptyText }) {
  const t = useT();
  const cache = useProductsByIds(value);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((id) => {
          const p = cache.get(id);
          return (
            <span key={id} className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 py-0.5 ps-1 pe-2 text-xs dark:border-gray-700">
              {p?.img?.[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.img[0]} alt="" className="h-5 w-5 rounded-full object-cover" />
              ) : null}
              {p?.name || (cache.list.length ? t("Removed product") : "...")}
              <button type="button" onClick={() => onChange(value.filter((x) => x !== id))} aria-label={t("Remove")} className="text-gray-500 hover:text-red-600">
                <X className="h-3 w-3" />
              </button>
            </span>
          );
        })}
        {!value.length && emptyText && <span className="text-xs text-gray-500">{emptyText}</span>}
      </div>
      {value.length < max && (
        <ProductSelect
          value=""
          load={cache.load}
          excludeIds={value}
          onSelect={(p) => {
            cache.add(p);
            if (!value.includes(p._id)) onChange([...value, p._id]);
          }}
          placeholder={placeholder || t("Add a product...")}
          renderMeta={(p) => `$${Number(p.price || 0).toFixed(2)} · ${t("stock")} ${p.quantity ?? 0}`}
        />
      )}
    </div>
  );
}
