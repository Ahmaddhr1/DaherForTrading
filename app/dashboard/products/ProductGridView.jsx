"use client";
import { formatStock } from "@/core/products/pieces";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Package, ShoppingCart } from "lucide-react";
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
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {products.map((product) => {
        const outOfStock = !product.quantity || product.quantity <= 0;
        const shown = priceFor(product, priceKey);
        return (
          <Card key={product._id} className="shadow-sm border-gray-200 dark:border-gray-800 overflow-hidden py-0 gap-0 h-full">
            <Link href={`/dashboard/products/${product._id}`} aria-label={product.name} className="aspect-square bg-gray-100 dark:bg-gray-800 flex items-center justify-center cursor-pointer hover:opacity-90 transition-opacity">
              {product.img?.[0] ? (
                <img
                  src={product.img[0]}
                  alt={product.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Package className="h-10 w-10 text-gray-400 dark:text-gray-500" />
              )}
            </Link>
            <CardContent className="p-3 flex flex-1 flex-col gap-2">
              <div>
                <Link href={`/dashboard/products/${product._id}`} className="block font-medium text-gray-900 dark:text-gray-100 truncate hover:underline">{product.name}</Link>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {outOfStock ? (
                    <span className="text-red-600">{t("Out of stock")}</span>
                  ) : (
                    t("{0} {1} in stock", {
                      0: product.piecesPerBox ? formatStock(product.quantity, product.piecesPerBox, t(product.unit || "pcs"), t("pcs")) : product.quantity,
                      1: product.piecesPerBox ? "" : t(product.unit || "pcs")
                    })
                  )}
                </p>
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
                  {Number(settings?.dollarRate) > 0 && <span className="text-xs text-gray-500"> · {formatLL(product.shelfPrice, settings.dollarRate)}</span>}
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
        );
      })}
    </div>
    </>
  );
}
