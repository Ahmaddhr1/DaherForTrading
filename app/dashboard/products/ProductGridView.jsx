"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useEffect, useMemo, useState } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import Link from "next/link";
import { Package, ShoppingCart, RotateCcw } from "lucide-react";
import { getTierPrice } from "@/core/products/priceTiers";
import { useSettings, pieceLabel, formatLL } from "@/core/shared/currency";

// Which price the grid shows. Wholesale is the main one. "cost" is what the
// product costs you; the others are the customer price tiers.
const GRID_PRICES = [
  { key: "cost", label: "Cost" },
  { key: "retail", label: "Retail" },
  { key: "wholesale", label: "Wholesale" },
  { key: "distributor", label: "Distributor" },
  { key: "vip", label: "VIP" },
];
const priceFor = (product, key) => {
  switch (key) {
    case "cost": return Number(product.initialPrice) || 0;
    case "retail": return Number(product.price) || 0;
    case "distributor": return Number(getTierPrice(product, 3)) || 0;
    case "vip": return Number(getTierPrice(product, 4)) || 0;
    default: return Number(getTierPrice(product, 2)) || 0;
  }
};

// One grid cell: draggable by its handle / long-press, and a drop target.
// Dropping a card on another one swaps their places.
function SwapCell({ id, children }) {
  const { setNodeRef: dropRef, isOver } = useDroppable({ id });
  const { setNodeRef: dragRef, attributes, listeners, isDragging } = useDraggable({ id });
  return (
    <div
      ref={(n) => { dropRef(n); dragRef(n); }}
      {...attributes}
      {...listeners}
      tabIndex={-1}
      className={`relative h-full touch-manipulation rounded-xl transition-all ${isDragging ? "opacity-40" : ""} ${isOver && !isDragging ? "ring-2 ring-primary ring-offset-2 ring-offset-background scale-[0.98]" : ""}`}
    >
      {children}
    </div>
  );
}

export default function ProductGridView({ products, onAddToCart }) {
  const t = useT();
  const { data: settings } = useSettings();
  const [priceKey, setPriceKey] = useState("wholesale");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("productGridPrice");
      if (GRID_PRICES.some((x) => x.key === saved)) setPriceKey(saved);
    } catch {}
  }, []);
  // Custom card order: product id -> position, kept in this browser.
  const [ranks, setRanks] = useState({});
  const [activeId, setActiveId] = useState(null);
  useEffect(() => {
    try { setRanks(JSON.parse(localStorage.getItem("productGridRanks") || "{}") || {}); } catch {}
  }, []);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } })
  );
  const ordered = useMemo(
    () =>
      products
        .map((p, i) => ({ p, i }))
        .sort((a, b) => (ranks[a.p._id] ?? a.i) - (ranks[b.p._id] ?? b.i) || a.i - b.i)
        .map((x) => x.p),
    [products, ranks]
  );
  const swap = (fromId, toId) => {
    if (!toId || fromId === toId) return;
    const ids = ordered.map((p) => p._id);
    const a = ids.indexOf(fromId), b = ids.indexOf(toId);
    if (a < 0 || b < 0) return;
    [ids[a], ids[b]] = [ids[b], ids[a]];
    const next = { ...ranks };
    ids.forEach((id, i) => { next[id] = i; });
    setRanks(next);
    try { localStorage.setItem("productGridRanks", JSON.stringify(next)); } catch {}
  };
  const resetOrder = () => {
    setRanks({});
    try { localStorage.removeItem("productGridRanks"); } catch {}
  };
  const hasCustom = products.some((p) => ranks[p._id] !== undefined);
  const activeProduct = activeId ? products.find((p) => p._id === activeId) : null;
  const choose = (k) => {
    setPriceKey(k);
    try { localStorage.setItem("productGridPrice", k); } catch {}
  };
  if (products.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500 dark:text-gray-400">
        <Package className="h-12 w-12 mx-auto mb-2 text-gray-300 dark:text-gray-600" />
        <p>{t("No products found")}</p>
      </div>
    );
  }

  return (
    <>
    <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-gray-500 dark:text-gray-400">{t("Show price")}:</span>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" style={{ scrollbarWidth: "none" }}>
        {GRID_PRICES.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => choose(key)}
            className={`whitespace-nowrap rounded-full border px-3 py-1 transition-colors ${priceKey === key ? "bg-primary text-white border-primary" : "hover:bg-muted"}`}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {hasCustom && (
        <button type="button" onClick={resetOrder} className="ms-auto inline-flex items-center gap-1 rounded-full border px-3 py-1 text-gray-600 hover:bg-muted dark:text-gray-300">
          <RotateCcw className="h-3.5 w-3.5" />
          {t("Reset order")}
        </button>
      )}
    </div>
    <p className="mb-3 hidden text-xs text-gray-400 sm:block dark:text-gray-500">{t("Drag a card onto another one to swap them")}</p>
    <DndContext sensors={sensors} onDragStart={(e) => setActiveId(e.active.id)} onDragCancel={() => setActiveId(null)} onDragEnd={(e) => { setActiveId(null); swap(e.active.id, e.over?.id); }}>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {ordered.map((product) => {
        const shown = priceFor(product, priceKey);
        return (
          <SwapCell key={product._id} id={product._id}>
          <Card className="shadow-sm border-gray-200 dark:border-gray-800 overflow-hidden py-0 gap-0 h-full">
            <Link href={`/dashboard/products/${product._id}`} aria-label={product.name} className="relative w-full aspect-square shrink-0 overflow-hidden bg-gray-100 dark:bg-gray-800 flex items-center justify-center cursor-pointer hover:opacity-90 transition-opacity">
              {product.img?.[0] ? (
                <img
                  src={product.img[0]}
                  alt={product.name}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <Package className="h-10 w-10 text-gray-400 dark:text-gray-500" />
              )}
            </Link>
            <CardContent className="p-3 flex flex-1 flex-col gap-2">
              <div>
                <Link href={`/dashboard/products/${product._id}`} className="block font-medium text-gray-900 dark:text-gray-100 truncate hover:underline">{product.name}</Link>
              </div>
              <span className="block font-semibold text-green-600 text-lg">
                ${shown.toFixed(2)}
              </span>
              {pieceLabel(shown, product.piecesPerBox, settings?.dollarRate) && (
                <p className="-mt-1.5 text-sm text-gray-600 dark:text-gray-400">
                  <span className="font-semibold">{t("1 piece")} ≈ {pieceLabel(shown, product.piecesPerBox, settings?.dollarRate)}</span>
                  <span className="text-xs text-gray-500"> · {t("box of {0}", { 0: product.piecesPerBox })}</span>
                </p>
              )}
              {product.shelfPrice > 0 && (
                <p className="-mt-1.5 text-sm text-gray-600 dark:text-gray-400">
                  {t("Shelf price")}: <span className="font-semibold">${Number(product.shelfPrice).toFixed(2)}</span>
                  {Number(settings?.dollarRate) > 0 && <span className="font-semibold"> · {formatLL(product.shelfPrice, settings.dollarRate)}</span>}
                </p>
              )}
              <Button
                onClick={() => onAddToCart(product)}
                className="mt-auto w-full flex items-center justify-center gap-1.5"
              >
                <ShoppingCart className="h-4 w-4" />
                {t("Add to Cart")}
              </Button>
            </CardContent>
          </Card>
          </SwapCell>
        );
      })}
    </div>
    <DragOverlay dropAnimation={null}>
      {activeProduct ? (
        <div className="w-40 rotate-3 overflow-hidden rounded-xl border bg-white shadow-2xl dark:bg-gray-900">
          <div className="aspect-square bg-gray-100 dark:bg-gray-800">
            {activeProduct.img?.[0] && <img src={activeProduct.img[0]} alt="" className="h-full w-full object-cover" />}
          </div>
          <p className="truncate p-2 text-sm font-medium">{activeProduct.name}</p>
        </div>
      ) : null}
    </DragOverlay>
    </DndContext>
    </>
  );
}
