"use client";
// Quick Sale (point of sale): sell to a walk-in customer without picking a
// customer account. Search or scan products (barcode, or IMEI with the
// serials add-on), tap sizes/colors for styles, and charge - the sale is
// saved as paid and counted as cash on the daily closing.
import { boxQty, round2, formatStock, STOCK_EPS } from "@/core/products/pieces";
import { useSettings } from "@/core/shared/currency";
import { useIsOwner } from "@/core/platform/useIsOwner";
import { counterDiscountLimit } from "@/core/orders/discountLimit";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Search, ScanBarcode, Plus, Minus, Trash2, ShoppingBag, CheckCircle2, Printer, Loader2, Package, X, Zap } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { toast } from "@/core/shared/i18n/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { CardGridSkeleton } from "@/components/ui/skeleton-patterns";
import { useHasPermission } from "@/core/platform/useHasPermission";
import { useModules } from "@/modules/ModulesProvider";
import { Swatch, useOptionLists } from "@/modules/ui/lists";
import { cn } from "@/core/shared/utils";

const money = (n) => `$${(Math.round(Number(n || 0) * 100) / 100).toFixed(2)}`;
const groupOf = (p) => (p.extra?.variant?.group ? String(p.extra.variant.group) : null);
const valuesOf = (p) => (p.extra?.variant?.options || []).map((o) => o.value);
const styleName = (p) => p.name.split(" · ")[0];

export default function QuickSale() {
  const t = useT();
  const qc = useQueryClient();
  const mods = useModules();
  const hasVariants = mods.has("variants");
  const hasSerials = mods.has("serials");
  const { hasPermission: canOverride } = useHasPermission("canOverrideOrderPricing");
  const searchRef = useRef(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [cart, setCart] = useState([]); // { product, quantity, price, units: [{_id, serial}] }
  const [customerName, setCustomerName] = useState("");
  const [discount, setDiscount] = useState(""); // amount off the whole sale, agreed at the counter
  const { data: settings } = useSettings();
  const { isOwner } = useIsOwner();
  const [picking, setPicking] = useState(null); // style group id
  const [done, setDone] = useState(null); // created order

  // The grid asks the server: best sellers when the box is empty, matches
  // 300 ms after typing stops (name, brand, barcode), per category.
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), query.trim() ? 300 : 0);
    return () => clearTimeout(id);
  }, [query]);
  const { data: products = [], isLoading, isFetching } = useQuery({
    queryKey: ["products", "pos", debounced, category],
    queryFn: async () => (await axios.get("/api/products/search", { params: { q: debounced, category: category || undefined, limit: 60 } })).data.products,
    placeholderData: (prev) => prev,
  });
  const searching = isFetching || query.trim() !== debounced;
  // A style's sizes/colors, loaded when its popup opens.
  const { data: pickingVariants = [] } = useQuery({
    queryKey: ["products", "pos-style", picking],
    queryFn: async () => (await axios.get("/api/products/search", { params: { group: picking } })).data.products,
    enabled: !!picking,
  });
  const { data: categories = [] } = useQuery({ queryKey: ["categories"], queryFn: async () => (await axios.get("/api/categories", { params: { all: true } })).data });
  const catList = Array.isArray(categories) ? categories : categories.categories || [];

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  // Cards: plain products, and one card per style (its sizes/colors chosen in a popup).
  const cards = useMemo(() => {
    const out = [];
    const seen = new Map();
    for (const p of products) {
      const g = hasVariants ? groupOf(p) : null;
      if (!g) {
        out.push({ key: p._id, product: p });
        continue;
      }
      if (!seen.has(g)) {
        const card = { key: g, group: g, name: styleName(p), variants: [] };
        seen.set(g, card);
        out.push(card);
      }
      seen.get(g).variants.push(p);
    }
    return out;
  }, [products, hasVariants]);

  const ppbOf = (l) => (Number(l.product.piecesPerBox) >= 2 ? Number(l.product.piecesPerBox) : 0);
  // The most of this line that is in stock, counted in its own unit (boxes or pieces).
  const maxQty = (l) => (l.unit === "piece" && ppbOf(l) ? Math.floor(l.product.quantity * ppbOf(l) + STOCK_EPS) : Math.floor(l.product.quantity + STOCK_EPS));
  const lineBoxes = (l) => boxQty(l, ppbOf(l));
  const lineMoney = (l) => (l.unit === "piece" ? round2(lineBoxes(l) * Number(l.price || 0)) : l.quantity * Number(l.price || 0));
  const setUnit = (id, unit) => setCart((c) => c.map((l) => (l.product._id === id ? { ...l, unit, quantity: 1 } : l)));
  const inCart = (id) => cart.find((l) => l.product._id === id);
  // Units held by online orders (not finalized yet) are still in stock, but
  // promised to someone: say so before they're sold over the counter.
  const warnHeld = (product, quantity) => {
    if (product.held > 0 && quantity > product.quantity - product.held) {
      toast.warning(t("{0} of \"{1}\" held for online orders - make sure this isn't one of them", { 0: product.held, 1: product.name }));
    }
  };
  const add = (product, unit) => {
    if (product.quantity <= 0) {
      toast.error(t("\"{0}\" is out of stock", { 0: product.name }));
      return;
    }
    warnHeld(product, (inCart(product._id)?.quantity || 0) + 1);
    setCart((c) => {
      const line = c.find((l) => l.product._id === product._id);
      if (line) {
        if (unit && line.units.some((u) => u._id === unit._id)) {
          toast.info(t("{0} is already in the cart", { 0: unit.serial }));
          return c;
        }
        const quantity = unit ? Math.max(line.quantity, line.units.length + 1) : line.quantity + 1;
        if (quantity > product.quantity) {
          toast.error(t("Only {0} in stock", { 0: product.quantity }));
          return c;
        }
        return c.map((l) => (l === line ? { ...l, quantity, units: unit ? [...l.units, unit] : l.units } : l));
      }
      return [{ product, quantity: 1, price: product.price, units: unit ? [unit] : [] }, ...c];
    });
  };
  const setQty = (id, quantity) =>
    setCart((c) =>
      c.flatMap((l) => {
        if (l.product._id !== id) return [l];
        if (quantity <= 0) return [];
        const q = Math.min(quantity, maxQty(l));
        if (q > l.quantity && l.unit !== "piece") warnHeld(l.product, q);
        return [{ ...l, quantity: q, units: l.units.slice(0, q) }];
      })
    );

  // Enter in the search box: exact barcode, then IMEI/serial, then the only match.
  const onEnter = async () => {
    const code = query.trim();
    if (!code) return;
    const byBarcode = (await axios.get("/api/products/search", { params: { barcode: code } }).catch(() => ({ data: { products: [] } }))).data.products[0];
    if (byBarcode) {
      add(byBarcode);
      setQuery("");
      return;
    }
    if (hasSerials && code.length >= 4) {
      try {
        const { data } = await axios.get("/api/modules/serials/lookup", { params: { serial: code } });
        const unit = data.unit;
        if (unit.status !== "in_stock") {
          toast.error(t("{0} isn't in stock", { 0: unit.serial }));
          return;
        }
        const product = unit.product?._id ? (await axios.get("/api/products/search", { params: { ids: unit.product._id } })).data.products[0] : null;
        if (product) {
          add(product, { _id: unit._id, serial: unit.serial });
          setQuery("");
          return;
        }
      } catch {}
    }
    // Not a code: search now (no waiting) and take the only match.
    const found = (await axios.get("/api/products/search", { params: { q: code, category: category || undefined, limit: 60 } }).catch(() => ({ data: { products: [] } }))).data.products;
    const groups = new Set(found.map((p) => (hasVariants ? groupOf(p) : null) || p._id));
    if (groups.size === 1 && found.length) {
      const only = found[0];
      if (hasVariants && groupOf(only)) setPicking(groupOf(only));
      else add(only);
      setQuery("");
    } else if (!found.length) {
      toast.error(t("Nothing found for \"{0}\"", { 0: code }));
    }
  };

  const subtotal = cart.reduce((s, l) => s + lineMoney(l), 0);
  const maxOff = isOwner ? Infinity : counterDiscountLimit(settings, subtotal);
  const off = Math.min(subtotal, maxOff, Math.max(0, Number(discount) || 0));
  const total = subtotal - off;
  const items = cart.reduce((s, l) => s + l.quantity, 0);

  const charge = useMutation({
    mutationFn: async () =>
      (
        await axios.post("/api/orders/walk-in", {
          customerName,
          ...(off > 0 ? { discount: off } : {}),
          products: cart.map((l) => ({ productId: l.product._id, quantity: lineBoxes(l), ...(l.unit === "piece" ? { soldPieces: l.quantity } : {}), ...(canOverride ? { price: Number(l.price) } : {}) })),
          serials: cart.filter((l) => l.units.length).map((l) => ({ productId: l.product._id, unitIds: l.units.map((u) => u._id) })),
        })
      ).data.order,
    onSuccess: (order) => {
      setDone(order);
      setCart([]);
      setCustomerName("");
      setDiscount("");
      qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e) => toast.error(e.response?.data?.message || e.response?.data?.error || "Error recording the sale"),
  });

  const newSale = () => {
    setDone(null);
    setTimeout(() => searchRef.current?.focus(), 50);
  };

  if (done) {
    return (
      <div className="mx-auto max-w-md py-10">
        <Card className="shadow-sm border-gray-200 dark:border-gray-800">
          <CardContent className="flex flex-col items-center gap-4 py-8 text-center">
            <CheckCircle2 className="h-14 w-14 text-green-600" />
            <div>
              <p className="text-2xl font-bold ltr-text">{money(done.total)}</p>
              <p className="text-sm text-gray-500">{t("Paid · sale #{0}", { 0: String(done._id).slice(-6).toUpperCase() })}</p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:flex-row">
              <Link href={`/dashboard/invoices/${done._id}`} className="flex-1">
                <Button variant="outline" className="flex w-full items-center gap-2" data-keep-label>
                  <Printer className="h-4 w-4" /> {t("Receipt")}
                </Button>
              </Link>
              <Button className="flex flex-1 items-center gap-2" onClick={newSale} autoFocus data-keep-label>
                <Plus className="h-4 w-4" /> {t("New sale")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 pb-24 lg:pb-0">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl sm:text-2xl font-bold">
            <Zap className="h-6 w-6 text-amber-500" /> {t("Quick Sale")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("Walk-in customer: no account needed, paid now.")}</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        {/* Products */}
        <div className="min-w-0 space-y-3">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onEnter();
                }
              }}
              placeholder={hasSerials ? t("Search, scan a barcode or an IMEI...") : t("Search or scan a barcode...")}
              className="h-11 ps-9 pe-9 text-base"
              autoComplete="off"
            />
            {searching ? <Loader2 className="absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gray-400" /> : <ScanBarcode className="absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />}
          </div>
          {catList.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {[{ _id: "", name: t("All") }, ...catList].map((c) => (
                <button
                  key={c._id || "all"}
                  type="button"
                  onClick={() => setCategory(c._id)}
                  className={cn("shrink-0 rounded-full border px-3 py-1 text-xs", category === c._id ? "border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900" : "border-gray-300 dark:border-gray-700")}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
          {!isLoading && cards.length > 0 && (
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              {debounced ? t("Results for \"{0}\"", { 0: debounced }) : t("Best sellers")}
            </p>
          )}
          {isLoading ? (
            <CardGridSkeleton count={8} />
          ) : !cards.length ? (
            <p className="py-12 text-center text-sm text-gray-500">{t("No products match.")}</p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
              {cards.map((c) => (c.product ? <ProductTile key={c.key} product={c.product} count={inCart(c.product._id)?.quantity} onClick={() => add(c.product)} /> : <StyleTile key={c.key} card={c} count={c.variants.reduce((n, v) => n + (inCart(v._id)?.quantity || 0), 0)} onClick={() => setPicking(c.group)} />))}
            </div>
          )}
        </div>

        {/* Cart */}
        <Card className="h-fit shadow-sm border-gray-200 dark:border-gray-800 lg:sticky lg:top-4">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-lg">
              <span className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5" /> {t("Sale")}
              </span>
              {cart.length > 0 && (
                <button type="button" onClick={() => setCart([])} className="text-xs font-normal text-gray-500 hover:text-red-600">
                  {t("Clear")}
                </button>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {!cart.length ? (
              <p className="py-8 text-center text-sm text-gray-500">{t("Tap a product or scan a barcode to start.")}</p>
            ) : (
              <ul className="max-h-[50vh] divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800">
                {cart.map((l) => (
                  <li key={l.product._id} className="space-y-1.5 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 text-sm font-medium leading-snug">{l.product.name}</p>
                      <button type="button" onClick={() => setQty(l.product._id, 0)} aria-label={t("Remove")} className="text-gray-400 hover:text-red-600">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {ppbOf(l) > 0 && !(hasSerials && l.product.extra?.serials?.track) && (
                      <div className="inline-flex rounded-md border p-0.5 text-xs">
                        {[["box", t("Box")], ["piece", t("Piece")]].map(([u, label]) => (
                          <button key={u} type="button" onClick={() => setUnit(l.product._id, u)} className={`rounded px-2 py-0.5 ${(l.unit || "box") === u ? "bg-primary text-white" : "hover:bg-muted"}`}>
                            {label}
                          </button>
                        ))}
                        {l.unit === "piece" && <span className="ms-2 self-center px-1 text-[11px] text-gray-500">{t("box of {0}", { 0: ppbOf(l) })}</span>}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="outline" size="icon" className="h-7 w-7" onClick={() => setQty(l.product._id, l.quantity - 1)} aria-label={t("Less")}>
                          <Minus className="h-3.5 w-3.5" />
                        </Button>
                        <span className="w-8 text-center text-sm font-semibold">{l.quantity}</span>
                        <Button type="button" variant="outline" size="icon" className="h-7 w-7" onClick={() => setQty(l.product._id, l.quantity + 1)} disabled={l.quantity >= maxQty(l)} aria-label={t("More")}>
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      {canOverride ? (
                        <Input className="h-7 w-20 text-end text-sm" inputMode="decimal" value={l.price} onChange={(e) => setCart((c) => c.map((x) => (x === l ? { ...x, price: e.target.value.replace(/[^0-9.]/g, "") } : x)))} aria-label={t("Price")} />
                      ) : (
                        <span className="text-xs text-gray-500 ltr-text">× {money(l.price)}</span>
                      )}
                      <span className="w-20 text-end text-sm font-semibold ltr-text">{money(lineMoney(l))}</span>
                    </div>
                    {hasSerials && l.product.extra?.serials?.track && (
                      <div className="flex flex-wrap items-center gap-1">
                        {l.units.map((u) => (
                          <span key={u._id} className="inline-flex items-center gap-1 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[11px] text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                            {u.serial}
                            <button type="button" onClick={() => setCart((c) => c.map((x) => (x === l ? { ...x, units: x.units.filter((y) => y._id !== u._id) } : x)))} aria-label={t("Remove")}>
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                        {l.units.length < l.quantity && <span className="text-[11px] text-amber-600">{t("Scan the IMEI of each unit ({0}/{1})", { 0: l.units.length, 1: l.quantity })}</span>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder={t("Customer name (optional, for the receipt)")} maxLength={80} className="h-9" />
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="sale-discount" className="text-sm text-gray-600 dark:text-gray-400">
                {t("Discount")}
                <span className="block text-xs text-gray-400">{Number.isFinite(maxOff) ? (maxOff > 0 ? t("Up to {0}", { 0: money(maxOff) }) : t("Discounts are off for your account")) : t("Agreed with the customer - still fully paid")}</span>
              </label>
              <Input
                id="sale-discount"
                className="h-9 w-28 text-end ltr-text"
                inputMode="decimal"
                placeholder="0"
                value={discount}
                disabled={!cart.length || maxOff <= 0}
                onChange={(e) => setDiscount(e.target.value.replace(/[^0-9.]/g, ""))}
              />
            </div>
            <div className="border-t border-gray-200 pt-3 dark:border-gray-800">
              {off > 0 && (
                <div className="mb-1 space-y-0.5 text-sm text-gray-500">
                  <div className="flex justify-between"><span>{t("Subtotal")}</span><span className="ltr-text">{money(subtotal)}</span></div>
                  <div className="flex justify-between text-emerald-600"><span>{t("Discount")}</span><span className="ltr-text">-{money(off)}</span></div>
                </div>
              )}
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-gray-500">{t("{0} items", { 0: items })}</span>
                <span className="text-2xl font-bold ltr-text">{money(total)}</span>
              </div>
            </div>
            <Button className="hidden h-12 w-full items-center gap-2 text-base lg:flex" disabled={!cart.length || charge.isPending} onClick={() => charge.mutate()} data-keep-label>
              {charge.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}
              {t("Charge {0} · paid", { 0: money(total) })}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Phone: charge bar above the bottom menu */}
      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t border-gray-200 bg-white/95 p-3 backdrop-blur dark:border-gray-800 dark:bg-gray-950/95 lg:hidden">
          <Button className="flex h-12 w-full items-center gap-2 text-base" disabled={charge.isPending} onClick={() => charge.mutate()} data-keep-label>
            {charge.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}
            {t("Charge {0} · paid", { 0: money(total) })}
          </Button>
        </div>
      )}

      {picking && (
        <VariantPicker
          variants={pickingVariants.length ? pickingVariants : products.filter((p) => groupOf(p) === picking)}
          inCartQty={(id) => inCart(id)?.quantity || 0}
          onPick={(p) => {
            add(p);
            setPicking(null);
            setTimeout(() => searchRef.current?.focus(), 50);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}

function Thumb({ src, name }) {
  return (
    <div className="aspect-square w-full overflow-hidden rounded-md bg-gray-100 dark:bg-gray-900">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <div className="flex h-full items-center justify-center text-2xl font-bold text-gray-300 dark:text-gray-700">{(name || "?").slice(0, 1).toUpperCase() || <Package className="h-8 w-8" />}</div>
      )}
    </div>
  );
}

function Badge({ count }) {
  if (!count) return null;
  return <span className="absolute end-1.5 top-1.5 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold text-white shadow">{count}</span>;
}

function HeldTag({ held }) {
  const t = useT();
  return <span className="w-fit rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800 dark:bg-violet-950 dark:text-violet-300">{t("{0} held online", { 0: held })}</span>;
}

function ProductTile({ product, count, onClick }) {
  const t = useT();
  const out = product.quantity <= 0;
  return (
    <button type="button" onClick={onClick} disabled={out} className={cn("relative flex flex-col gap-1.5 rounded-lg border border-gray-200 bg-white p-2 text-start transition hover:border-blue-400 hover:shadow-sm dark:border-gray-800 dark:bg-gray-950", out && "opacity-50")}>
      <Badge count={count} />
      <Thumb src={product.img?.[0]} name={product.name} />
      <span className="line-clamp-2 text-sm font-medium leading-snug">{product.name}</span>
      <span className="mt-auto flex items-center justify-between gap-1">
        <span className="font-semibold ltr-text">{money(product.price)}</span>
        <span className={cn("text-[11px]", out ? "text-red-600" : product.quantity <= (product.lowStockThreshold ?? 0) ? "text-amber-600" : "text-gray-500")}>{out ? t("Out of stock") : t("{0} left", { 0: product.piecesPerBox ? formatStock(product.quantity, product.piecesPerBox, t(product.unit || "pcs"), t("pcs")) : product.quantity })}</span>
      </span>
      {product.held > 0 && <HeldTag held={product.held} />}
    </button>
  );
}

function StyleTile({ card, count, onClick }) {
  const t = useT();
  const stock = card.variants.reduce((n, v) => n + (v.quantity || 0), 0);
  const held = card.variants.reduce((n, v) => n + (v.held || 0), 0);
  const prices = card.variants.map((v) => v.price || 0);
  const min = Math.min(...prices), max = Math.max(...prices);
  const cover = card.variants.find((v) => v.img?.[0])?.img?.[0];
  return (
    <button type="button" onClick={onClick} disabled={!stock} className={cn("relative flex flex-col gap-1.5 rounded-lg border border-gray-200 bg-white p-2 text-start transition hover:border-blue-400 hover:shadow-sm dark:border-gray-800 dark:bg-gray-950", !stock && "opacity-50")}>
      <Badge count={count} />
      <Thumb src={cover} name={card.name} />
      <span className="line-clamp-2 text-sm font-medium leading-snug">{card.name}</span>
      <span className="text-[11px] text-gray-500">{t("{0} sizes / colors", { 0: card.variants.length })}</span>
      <span className="mt-auto flex items-center justify-between gap-1">
        <span className="font-semibold ltr-text">{min === max ? money(min) : `${money(min)}+`}</span>
        <span className={cn("text-[11px]", stock ? "text-gray-500" : "text-red-600")}>{stock ? t("{0} left", { 0: stock }) : t("Out of stock")}</span>
      </span>
      {held > 0 && <HeldTag held={held} />}
    </button>
  );
}

// Pick the size / color / fabric of a style: tap one value per option.
function VariantPicker({ variants, inCartQty, onPick, onClose }) {
  const t = useT();
  const { byKey } = useOptionLists(true);
  const options = variants[0]?.extra?.variant?.options || [];
  const firstInStock = variants.find((v) => v.quantity > 0) || variants[0];
  const [chosen, setChosen] = useState(valuesOf(firstInStock));
  const match = variants.find((v) => valuesOf(v).every((x, i) => x === chosen[i]));
  const valuesAt = (i) => [...new Set(variants.map((v) => valuesOf(v)[i]))];
  const stockFor = (i, val) => variants.find((v) => valuesOf(v).every((x, j) => (j === i ? x === val : x === chosen[j])))?.quantity;
  return (
    <Modal open onClose={onClose} title={styleName(variants[0])} description={match ? `${money(match.price)} · ${t("{0} left", { 0: match.quantity })}` : t("Not made in this combination")}>
      <div className="space-y-4">
        {options.map((o, i) => (
          <div key={o.list} className="space-y-1.5">
            <p className="text-xs font-medium text-gray-500">{t(o.name)}</p>
            <div className="flex flex-wrap gap-1.5">
              {valuesAt(i).map((val) => {
                const on = chosen[i] === val;
                const s = stockFor(i, val);
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setChosen((c) => c.map((x, j) => (j === i ? val : x)))}
                    className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm", on ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 dark:border-gray-700", !on && !s && "opacity-45 line-through")}
                  >
                    <Swatch hex={byKey(o.list)?.values.find((x) => x.value === val)?.hex} className="h-3.5 w-3.5" />
                    {t(val)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <Button className="flex h-11 w-full items-center gap-2" disabled={!match || match.quantity - inCartQty(match._id) <= 0} onClick={() => match && onPick(match)} data-keep-label>
          <Plus className="h-4 w-4" />
          {!match ? t("Not made in this combination") : match.quantity - inCartQty(match._id) <= 0 ? t("Out of stock") : t("Add to sale")}
        </Button>
      </div>
    </Modal>
  );
}
