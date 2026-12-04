"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import JsBarcode from "jsbarcode";
import { ArrowLeft, Printer, Loader2, Tag, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/core/shared/i18n/LangProvider";
import DirectPrintButton, { useDirectPrint } from "@/components/DirectPrintButton";
import { labelChannel } from "@/core/printing/escposPrinter";
import { labelsToCommands, LABEL_LANGUAGES } from "@/core/printing/labelCommands";

// Printable barcode labels: /print/labels?ids=a,b,c (one label each) or
// /print/labels?items=a:3,b:5 (how many of each - e.g. what a purchase
// brought in). The counts can be changed on the page before printing. Laid
// out on A4 sticker sheets or one label
// per page for thermal label printers (40x30, 50x30, 50x25, 58x40 mm or a
// custom size). Products without a barcode are listed so they can be fixed.
const SIZES = [
  { key: "auto", label: "Printer default paper" },
  { key: "a4", label: "A4 sheet" },
  { key: "a5", label: "A5 sheet" },
  { key: "letter", label: "Letter sheet" },
  { key: "76x32", w: 76, h: 32 },
  { key: "40x30", w: 40, h: 30 },
  { key: "50x30", w: 50, h: 30 },
  { key: "50x25", w: 50, h: 25 },
  { key: "58x40", w: 58, h: 40 },
  { key: "custom", label: "Custom size" },
];
const SIZE_KEY = "invento.labelSize";
function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(SIZE_KEY) || "null");
  } catch {
    return null;
  }
}
function BarcodeSvg({ code, height = 42, fontSize = 12, width = 1.6, className = "mx-auto max-w-full" }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return;
    try {
      JsBarcode(ref.current, code, { format: "CODE128", width, height, fontSize, margin: 0, displayValue: true });
    } catch {}
  }, [code, height, fontSize, width]);
  return <svg ref={ref} className={className} />;
}

// "Was" price from the catalog add-on, shown crossed out when it's higher.
const oldPrice = (p) => {
  const v = Number(p.extra?.catalog?.compareAtPrice);
  return v > Number(p.price || 0) ? v : null;
};

function Labels() {
  const t = useT();
  const router = useRouter();
  const sp = useSearchParams();
  // items=id:qty,... wins over ids=... (one each)
  const wanted = (sp.get("items") || sp.get("ids") || "")
    .split(",")
    .filter(Boolean)
    .map((x) => {
      const [id, n] = x.split(":");
      return { id, n: Math.max(0, Math.min(500, parseInt(n, 10) || (n === "0" ? 0 : 1))) };
    });
  const ids = wanted.map((w) => w.id);
  const [counts, setCounts] = useState(() => Object.fromEntries(wanted.map((w) => [w.id, w.n])));
  const countOf = (id) => counts[id] ?? 1;
  const setCount = (id, n) => setCounts((c) => ({ ...c, [id]: Math.max(0, Math.min(500, parseInt(n, 10) || 0)) }));
  const [size, setSize] = useState("auto");
  const [custom, setCustom] = useState({ w: 50, h: 30 });
  const [language, setLanguage] = useState("escpos");
  const [invert, setInvert] = useState(false);
  const [perRow, setPerRow] = useState(1);
  const [thermalPick, setThermalPick] = useState("76x32"); // the label size "Thermal Label" switches to
  const directPrint = useDirectPrint();
  useEffect(() => {
    const saved = readSaved();
    if (saved?.size) setSize(saved.size);
    if (saved?.custom) setCustom(saved.custom);
    if (saved?.language && saved?.langV === 2) setLanguage(saved.language);
    if (saved?.invert) setInvert(true);
    if (saved?.perRow) setPerRow(saved.perRow);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(SIZE_KEY, JSON.stringify({ langV: 2, size, custom, language, invert, perRow }));
    } catch {}
  }, [size, custom, language, invert, perRow]);
  // Forget every saved print setting (a label size picked once is remembered, and a forced
  // paper size is what hides the printer's normal paper sizes in the print window).
  const resetPrint = () => {
    try { localStorage.removeItem(SIZE_KEY); } catch {}
    setSize("auto"); setCustom({ w: 50, h: 30 }); setLanguage("tspl"); setInvert(false); setPerRow(1);
  };
  useEffect(() => { if (!["auto", "a4", "a5", "letter"].includes(size)) setThermalPick(size); }, [size]);
  const preset = SIZES.find((x) => x.key === size) || SIZES[0];
  const SHEETS = { auto: "", a4: "A4 portrait", a5: "A5 portrait", letter: "letter portrait" };
  const thermal = !(size in SHEETS);
  const dim = size === "custom" ? { w: Math.max(20, Math.min(120, Number(custom.w) || 50)), h: Math.max(15, Math.min(120, Number(custom.h) || 30)) } : { w: preset.w, h: preset.h };

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["label-products", ids.join(",")],
    queryFn: async () => (await Promise.all(ids.map((id) => axios.get(`/api/products/${id}`).then((r) => r.data)))).filter(Boolean),
    enabled: ids.length > 0,
  });

  useEffect(() => {
    const style = document.createElement("style");
    // "auto" sets no paper size at all, so the print window offers the chosen printer's own paper sizes.
    style.textContent = thermal ? `@page { size: ${dim.w}mm ${dim.h}mm; margin: 0; }` : `@page { ${SHEETS[size] ? `size: ${SHEETS[size]}; ` : ""}margin: 8mm; }`;
    document.head.appendChild(style);
    document.body.classList.add("print-doc-page");
    return () => {
      style.remove();
      document.body.classList.remove("print-doc-page");
    };
  }, [thermal, size, dim.w, dim.h]);

  // Text and barcode scale with the label, so a bigger label gets bigger print.
  const MM = 96 / 25.4;
  const nameFs = Math.max(7, Math.min(13, dim.h * 0.3));
  const priceFs = Math.max(9, Math.min(18, dim.h * 0.42));
  const barHeight = Math.round(dim.h * 1.7);
  const barText = Math.round(Math.max(10, Math.min(16, dim.h * 0.42)));
  const barWidth = (code) => Math.max(0.9, Math.min(3, ((dim.w - 4) * MM) / (11 * (String(code).length + 2) + 13)));
  const withCode = products.filter((p) => p.barcode);
  const missing = products.filter((p) => !p.barcode);
  const labels = withCode.flatMap((p) => Array.from({ length: countOf(p._id) }, (_, i) => ({ p, key: `${p._id}-${i}` })));
  const total = labels.length;
  const setAll = (fn) => setCounts(Object.fromEntries(products.map((p) => [p._id, fn(p)])));

  return (
    <div className="force-light min-h-screen bg-white text-gray-900">
      <div className="print:hidden sticky top-0 z-10 flex flex-wrap items-end justify-between gap-3 border-b bg-white p-3">
        <Button variant="outline" size="sm" onClick={() => router.back()} className="flex items-center gap-1" data-keep-label>
          <ArrowLeft className="rtl-flip h-4 w-4" />
          {t("Back")}
        </Button>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="labelSize" className="text-xs">{t("Label size")}</Label>
            <select id="labelSize" value={size} onChange={(e) => setSize(e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-sm">
              {SIZES.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label ? t(x.label) : `${x.w} × ${x.h} mm`}
                </option>
              ))}
            </select>
          </div>
          {!thermal && (
            <div className="space-y-1">
              <Label htmlFor="perRow" className="text-xs">{t("Labels per row")}</Label>
              <select id="perRow" value={perRow} onChange={(e) => setPerRow(Number(e.target.value))} className="h-8 rounded-md border border-input bg-transparent px-2 text-sm">
                {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          )}
          {size === "custom" && (
            <div className="flex items-end gap-1">
              <Input type="number" min="20" max="120" value={custom.w} onChange={(e) => setCustom((c) => ({ ...c, w: e.target.value }))} className="h-8 w-16" aria-label={t("Width (mm)")} />
              <span className="pb-1.5 text-xs">×</span>
              <Input type="number" min="15" max="120" value={custom.h} onChange={(e) => setCustom((c) => ({ ...c, h: e.target.value }))} className="h-8 w-16" aria-label={t("Height (mm)")} />
              <span className="pb-1.5 text-xs">mm</span>
            </div>
          )}
          <p className="pb-1.5 text-xs text-gray-600" data-keep>
            {t("Paper")}: <b>{size === "auto" ? t("Printer default") : size === "custom" ? `${dim.w} × ${dim.h} mm` : preset.label ? t(preset.label) : `${dim.w} × ${dim.h} mm`}</b>
          </p>
          {thermal ? (
            <Button size="sm" variant="outline" data-keep-label onClick={() => setSize("auto")} className="flex items-center gap-1" title={t("Back to a normal page layout")}>
              <FileText className="h-4 w-4" />
              {t("Normal Page")}
            </Button>
          ) : (
            <Button size="sm" variant="outline" data-keep-label onClick={() => setSize(thermalPick)} className="flex items-center gap-1" title={t("Print at the label size, or directly to a label printer")}>
              <Tag className="h-4 w-4" />
              {t("Thermal Label")}
            </Button>
          )}
          <Button size="sm" variant="outline" data-keep-label onClick={resetPrint} title={t("Back to the default: the print window decides the paper")}>
            {t("Reset")}
          </Button>
          <Button size="sm" variant={thermal && directPrint ? "outline" : "default"} onClick={() => window.print()} disabled={!labels.length} className="flex items-center gap-1" data-keep-label>
            <Printer className="h-4 w-4" />
            {t("Print")} {total > 0 && `(${total})`}
          </Button>
        </div>
        {thermal && directPrint && (
          <div className="flex w-full flex-wrap items-end justify-end gap-2 border-t pt-3">
            <div className="space-y-1">
              <Label htmlFor="labelLang" className="text-xs">{t("Printer language")}</Label>
              <select id="labelLang" value={language} onChange={(e) => setLanguage(e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-sm">
                {LABEL_LANGUAGES.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex h-8 items-center gap-1.5 text-xs">
              <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} />
              {t("Labels come out inverted (black/white swapped)")}
            </label>
            <DirectPrintButton
              label="Print directly"
              align="end"
              channel={labelChannel}
              disabled={!withCode.length}
              onPrint={(printer) =>
                labelChannel.print(printer, () =>
                  labelsToCommands([...document.querySelectorAll('.thermal-label[data-copy="0"]')], { language, widthMm: dim.w, heightMm: dim.h, copies: 1, invert })
                )
              }
            />
          </div>
        )}
      </div>

      {isLoading && (
        <div className="flex justify-center p-10 text-gray-500">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      )}
      {withCode.length > 0 && (
        <div className="print:hidden mx-4 mt-3 rounded-lg border border-gray-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
            <p className="text-sm font-semibold">{t("How many labels")} <span className="font-normal text-gray-500">· {t("{0} in total", { 0: total })}</span></p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" className="h-7 text-xs" data-keep-label onClick={() => setAll(() => 1)}>{t("One each")}</Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" data-keep-label onClick={() => setAll((p) => Math.max(0, p.quantity || 0))}>{t("As many as in stock")}</Button>
            </div>
          </div>
          <div className="grid max-h-60 gap-x-6 overflow-y-auto px-3 py-1 sm:grid-cols-2">
            {withCode.map((p) => (
              <div key={p._id} className="flex items-center justify-between gap-2 border-b border-gray-100 py-1.5 last:border-0">
                <span className="min-w-0 truncate text-sm">
                  {p.name} <span className="text-xs text-gray-400">· {t("stock")} {p.quantity ?? 0}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <button type="button" className="h-7 w-7 rounded border text-sm" onClick={() => setCount(p._id, countOf(p._id) - 1)} aria-label={t("Less")}>−</button>
                  <Input type="number" min="0" max="500" value={countOf(p._id)} onChange={(e) => setCount(p._id, e.target.value)} className="h-7 w-14 px-1 text-center" aria-label={t("Labels for {0}", { 0: p.name })} />
                  <button type="button" className="h-7 w-7 rounded border text-sm" onClick={() => setCount(p._id, countOf(p._id) + 1)} aria-label={t("More")}>+</button>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {missing.length > 0 && (
        <p className="print:hidden mx-4 mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {t("No barcode yet (not printed):")} {missing.map((p) => p.name).join(", ")}
        </p>
      )}

      {size === "auto" && (
        <p className="print:hidden mx-4 mt-3 text-xs text-gray-500">
          {t("Press Print: the print window opens on your printer's default paper, and you can change it there. Choose how many labels go in each row above. For a label printer with rolls, pick its label size above instead.")}
        </p>
      )}
      {thermal ? (
        <>
          <p className="print:hidden mx-4 mt-3 text-xs text-gray-500">
            {t("One label per page. In the print window choose your label printer, paper size {0} × {1} mm, margins none, scale 100%.", { 0: dim.w, 1: dim.h })}
          </p>
          <div className="flex flex-wrap gap-3 p-4 print:block print:p-0">
            {labels.map(({ p, key }) => (
              <div
                key={key}
                data-copy={key.split("-").pop()}
                data-copies={countOf(p._id)}
                className="thermal-label flex flex-col items-center justify-center overflow-hidden border border-dashed border-gray-300 bg-white text-center print:border-0"
                style={{ width: `${dim.w}mm`, height: `${dim.h}mm`, padding: "1.5mm", breakAfter: "page", pageBreakAfter: "always" }}
              >
                <p className="w-full truncate font-bold leading-tight" style={{ fontSize: `${nameFs}pt` }}>{p.name}</p>
                <p className="font-bold leading-tight" style={{ fontSize: `${priceFs}pt` }}>
                  {oldPrice(p) && <span className="me-1 font-normal line-through" style={{ fontSize: "0.75em" }}>${oldPrice(p).toFixed(2)}</span>}
                  ${Number(p.price || 0).toFixed(2)}
                </p>
                <BarcodeSvg code={p.barcode} height={barHeight} fontSize={barText} width={barWidth(p.barcode)} className="max-h-full max-w-full" />
              </div>
            ))}
          </div>
        </>
      ) : (
      <div className="grid gap-[3mm] p-4 print:p-0" style={{ gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))` }}>
        {labels.map(({ p, key }) => (
          <div key={key} className="break-inside-avoid rounded border border-dashed border-gray-300 p-[3mm] text-center print:border-gray-200">
            <p className="truncate text-[11px] font-semibold leading-tight">{p.name}</p>
            <p className="text-[11px] leading-tight">
              {oldPrice(p) && <span className="me-1 text-gray-500 line-through">${oldPrice(p).toFixed(2)}</span>}
              ${Number(p.price || 0).toFixed(2)}
            </p>
            <BarcodeSvg code={p.barcode} />
          </div>
        ))}
      </div>
      )}
    </div>
  );
}

export default function LabelsPage() {
  return (
    <Suspense>
      <Labels />
    </Suspense>
  );
}
