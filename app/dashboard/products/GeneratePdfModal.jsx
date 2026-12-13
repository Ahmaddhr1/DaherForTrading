"use client";
import { useT } from "@/core/shared/i18n/LangProvider";
import { useBusiness } from "@/core/shared/business";

import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "@/core/shared/i18n/toast";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { MultiSelect } from "@/components/ui/multi-select";
import { Loader2, FileDown } from "lucide-react";
import { CATALOG_FIELDS, generateProductsCatalogPdf } from "@/core/printing/productsCatalogPdf";
import { sharePdfOrDownload } from "@/core/printing/thermalPdf";

const DEFAULT_SELECTION = Object.fromEntries(CATALOG_FIELDS.map((f) => [f.key, true]));
const NO_CATEGORY = "none";
const catId = (p) => p.category?._id || NO_CATEGORY;

export default function GeneratePdfModal({ open, onClose }) {
  const t = useT();
  const business = useBusiness();
  const [selectedFields, setSelectedFields] = useState(DEFAULT_SELECTION);
  const [generating, setGenerating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [allProducts, setAllProducts] = useState([]);
  const [cats, setCats] = useState(() => new Set());
  const [picked, setPicked] = useState(() => new Set());

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    axios
      .get("/api/products/all")
      .then(({ data }) => {
        if (!alive) return;
        const list = data.products || [];
        setAllProducts(list);
        // Everything is included by default; untick what you don't want.
        setCats(new Set(list.map(catId)));
        setPicked(new Set());
      })
      .catch((err) => toast.error(err.response?.data?.message || "Failed to load products"))
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [open]);

  const categories = useMemo(() => {
    const m = new Map();
    for (const p of allProducts) m.set(catId(p), p.category?.name || "Uncategorized");
    return [...m.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [allProducts]);

  // Products in the chosen categories plus the specifically picked ones.
  // Everything is chosen by default.
  const included = useMemo(
    () => allProducts.filter((p) => cats.has(catId(p)) || picked.has(p._id)),
    [allProducts, cats, picked]
  );

  const toggleField = (key) => setSelectedFields((prev) => ({ ...prev, [key]: !prev[key] }));
  const toggleIn = (setter, id) =>
    setter((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const anySelected = Object.values(selectedFields).some(Boolean);

  const handleGenerate = async () => {
    if (!anySelected) {
      toast.error("Pick at least one field to include");
      return;
    }
    if (included.length === 0) {
      toast.error("No products to include in the catalog");
      return;
    }
    try {
      setGenerating(true);
      const blob = generateProductsCatalogPdf({ products: included, selectedFields, businessName: business.name });
      await sharePdfOrDownload(blob, `product-catalog-${new Date().toISOString().slice(0, 10)}.pdf`);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to generate PDF");
    } finally {
      setGenerating(false);
    }
  };

  const sectionTitle = "text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("Generate Product Catalog PDF")}
      description={t("Choose prices, categories and products - grouped by category")}
    >
      <div className="space-y-4">
        <div>
          <p className={`${sectionTitle} mb-1`}>{t("Columns")}</p>
          <div className="grid grid-cols-2 gap-x-2">
            {CATALOG_FIELDS.map((field) => (
              <label key={field.key} className="flex cursor-pointer items-center gap-2 rounded-md p-1.5 hover:bg-gray-50 dark:hover:bg-gray-800/60">
                <input
                  type="checkbox"
                  checked={!!selectedFields[field.key]}
                  onChange={() => toggleField(field.key)}
                  className="h-4 w-4 rounded border-gray-300 dark:border-gray-700"
                />
                <span className="text-sm text-gray-900 dark:text-gray-100">{t(field.label)}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <p className={`${sectionTitle} mb-1`}>{t("Categories")}</p>
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
          ) : (
            <MultiSelect
              options={categories.map((c) => ({ id: c.id, label: c.name }))}
              selected={cats}
              onToggle={(id) => toggleIn(setCats, id)}
              onAll={() => setCats(new Set(categories.map((c) => c.id)))}
              onClear={() => setCats(new Set())}
              summary={
                cats.size === categories.length && categories.length > 0
                  ? t("All categories")
                  : cats.size === 0
                    ? t("No categories")
                    : cats.size === 1
                      ? categories.find((c) => cats.has(c.id))?.name
                      : `${cats.size} ${t("categories selected")}`
              }
            />
          )}
        </div>

        <div>
          <p className={`${sectionTitle} mb-1`}>{t("Specific products")}</p>
          {!loading && (
            <MultiSelect
              options={allProducts.map((p) => ({
                id: p._id,
                label: p.name,
                hint: p.category?.name || t("Uncategorized"),
                checked: picked.has(p._id) || cats.has(catId(p)),
                disabled: cats.has(catId(p)),
              }))}
              selected={picked}
              onToggle={(id) => toggleIn(setPicked, id)}
              onClear={() => setPicked(new Set())}
              summary={
                included.length === allProducts.length
                  ? t("All products")
                  : picked.size > 0
                    ? `${picked.size} ${t("extra products picked")}`
                    : t("Pick extra products")
              }
            />
          )}
        </div>

        <p className="text-sm text-gray-600 dark:text-gray-400">
          {t("Products in the PDF")}: <b>{included.length}</b> / {allProducts.length}
        </p>

        <Button className="flex w-full items-center gap-2" onClick={handleGenerate} disabled={generating || loading}>
          {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
          {t("Generate PDF")}
        </Button>
      </div>
    </Modal>
  );
}
