// app/dashboard/products/page.jsx
"use client";
import { formatStock } from "@/core/products/pieces";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import React, { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "@/core/shared/i18n/toast";
import Link from "next/link";
import { format } from "@/core/shared/i18n/date";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { useSettings, pieceLabel } from "@/core/shared/currency";
import { TableSkeleton } from "@/components/ui/skeleton-patterns";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Search, Package, Plus, Edit, Eye, Trash2, ChevronLeft, ChevronRight, Loader2, DollarSign, Box, TrendingUp, Wallet, AlertTriangle, LayoutList, LayoutGrid, FileDown, Filter, Tag, X, ScanBarcode } from "lucide-react";
import ProductGridView, { GRID_PRICES } from "./ProductGridView";
import SwapCategoryChips from "./SwapCategoryChips";
import GeneratePdfModal from "./GeneratePdfModal";
import CategoryFilterModal from "./CategoryFilterModal";
import BulkPriceUpdateModal from "./BulkPriceUpdateModal";
import BulkCategoryModal from "./BulkCategoryModal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useCart } from "@/core/orders/cartContext";
import { offlineProducts, offlineProductSearch, isNetworkError } from "@/core/offline/snapshot";
import { useIsOwner } from "@/core/platform/useIsOwner";
import { useHasPermission } from "@/core/platform/useHasPermission";
import { useModule } from "@/modules/ModulesProvider";
import { useOptionLists } from "@/modules/ui/lists";
import { openPrintPage } from "@/core/printing/openPrintPage";

export default function ProductsPage() {
  const t = useT();
  const { data: settings } = useSettings();
  // State for search and pagination
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  // Suggestions under the search box: the best few matches while typing.
  const [suggestions, setSuggestions] = useState([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const suggestBox = useRef(null);
  const suggestSeq = useRef(0);
  // Several categories can be checked at once on desktop - an empty array
  // means "all categories" (no filter applied).
  const [categoryFilters, setCategoryFilters] = useState([]);
  // Grid view: which price the cards show, and whether categories are multi-select.
  const [gridPrice, setGridPrice] = useState("wholesale");
  const [multiCat, setMultiCat] = useState(true);
  useEffect(() => {
    try {
      const sp = localStorage.getItem("productGridPrice");
      if (GRID_PRICES.some((x) => x.key === sp)) setGridPrice(sp);
      if (localStorage.getItem("productGridMultiCat") === "0") setMultiCat(false);
    } catch {}
  }, []);
  const chooseGridPrice = (k) => {
    setGridPrice(k);
    try { localStorage.setItem("productGridPrice", k); } catch {}
  };
  const chooseMultiCat = (on) => {
    setMultiCat(on);
    if (!on) setCategoryFilters((prev) => prev.slice(0, 1));
    try { localStorage.setItem("productGridMultiCat", on ? "1" : "0"); } catch {}
  };
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  // Clothing departments and brands filter the list like categories do.
  const hasApparel = useModule("apparel");
  const hasCatalog = useModule("catalog");
  const { byKey } = useOptionLists(hasApparel || hasCatalog);
  const departments = hasApparel ? (byKey("departments")?.values || []).filter((v) => !v.hidden).map((v) => v.value) : [];
  const brands = hasCatalog ? (byKey("brands")?.values || []).filter((v) => !v.hidden).map((v) => v.value) : [];
  const [department, setDepartment] = useState("");
  const [brand, setBrand] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [deletingId, setDeletingId] = useState(null);
  const [viewMode, setViewMode] = useState("list"); // "list" | "grid"
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkPriceModalOpen, setBulkPriceModalOpen] = useState(false);
  const [bulkCategoryModalOpen, setBulkCategoryModalOpen] = useState(false);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const { addToCart } = useCart();
  const { isOwner } = useIsOwner();
  const { hasPermission: canDelete } = useHasPermission("canDelete");
  const { hasPermission: canCreateProducts } = useHasPermission("canCreateProducts");
  const { hasPermission: canEditProducts } = useHasPermission("canEditProducts");
  const queryClient = useQueryClient();

  // The category sidebar's height is capped to match whatever height the
  // table/grid column actually renders at, so a long category list scrolls
  // inside the sidebar instead of growing taller than the table.
  const tableColumnRef = useRef(null);
  const [sidebarMaxHeight, setSidebarMaxHeight] = useState(null);

  const handleAddToCart = (product) => {
    addToCart(product);
    toast.success(t("Added \"{0}\" to cart", {
      0: product.name
    }));
  };

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => (await axios.get("/api/categories", { params: { all: true } })).data,
  });
  const selectedCategoryLabel =
    categoryFilters.length === 0
      ? t("All Categories")
      : categoryFilters.length === 1
        ? categories.find((c) => c._id === categoryFilters[0])?.name || t("All Categories")
        : `${categoryFilters.length} categories selected`;

  const toggleCategory = (id) => {
    setCategoryFilters((prev) =>
      prev.includes(id)
        ? prev.filter((c) => c !== id)
        : multiCat && viewMode === "grid" ? [...prev, id] : [id]
    );
  };

  // Fetch products data
  const { data, isLoading, error } = useQuery({
    queryKey: ["products", currentPage, searchTerm, categoryFilters, department, brand],
    queryFn: async () => {
      const params = {
        page: currentPage,
        limit: 20,
        search: searchTerm,
        category: categoryFilters.length > 0 ? categoryFilters.join(",") : undefined,
        department: department || undefined,
        brand: brand || undefined,
      };
      try {
        const response = await axios.get("/api/products/get", { params });
        return response.data;
      } catch (err) {
        // No connection: answer from the copy saved on this device.
        if (isNetworkError(err)) {
          const local = await offlineProducts(params);
          if (local) return local;
        }
        throw err;
      }
    },
  });

  // Delete product mutation
  const deleteMutation = useMutation({
    mutationFn: async (productId) => {
      await axios.delete(`/api/products/${productId}`);
    },
    onSuccess: () => {
      toast.success("Product deleted successfully");
      queryClient.invalidateQueries(["products"]);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to delete product");
    },
  });

  // Debounce the raw typed input before it drives the request.
  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput), 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const q = searchInput.trim();
    const mine = ++suggestSeq.current;
    if (!q) { setSuggestions([]); return; }
    const timer = setTimeout(async () => {
      try {
        const { data } = await axios.get("/api/products/search", { params: { q, limit: 6 } });
        if (mine === suggestSeq.current) setSuggestions(data.products || []);
      } catch (err) {
        const local = isNetworkError(err) ? await offlineProductSearch(q, 6) : null;
        if (mine === suggestSeq.current) setSuggestions(local?.products || []);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!suggestOpen) return;
    const close = (e) => suggestBox.current && !suggestBox.current.contains(e.target) && setSuggestOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
    };
  }, [suggestOpen]);

  const pickSuggestion = (name) => {
    setSearchInput(name);
    setSearchTerm(name);
    setSuggestOpen(false);
    if (typeof document !== "undefined") document.activeElement?.blur?.();
  };

  useEffect(() => {
    setCurrentPage(1); // Go back to page 1 when searching
  }, [searchTerm]);

  // Category filter takes effect immediately, no debounce needed
  useEffect(() => {
    setCurrentPage(1);
  }, [categoryFilters, department, brand]);

  // A selection only makes sense for the page/filter it was made on.
  useEffect(() => {
    setSelectedIds([]);
  }, [currentPage, searchTerm, categoryFilters]);

  useEffect(() => {
    const el = tableColumnRef.current;
    if (!el) return;
    const updateHeight = () => setSidebarMaxHeight(el.offsetHeight);
    updateHeight();
    const resizeObserver = new ResizeObserver(updateHeight);
    resizeObserver.observe(el);
    return () => resizeObserver.disconnect();
  }, [data?.products?.length, isLoading, error, viewMode]);

  // Handle delete product
  const [deleteTarget, setDeleteTarget] = useState(null);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget._id);
    try {
      await deleteMutation.mutateAsync(deleteTarget._id);
    } finally {
      setDeletingId(null);
      setDeleteTarget(null);
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllOnPage = (products) => {
    const pageIds = products.map((p) => p._id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : pageIds);
  };

  const confirmBulkDelete = async () => {
    setBulkDeleting(true);
    try {
      const response = await axios.post("/api/products/bulk", {
        action: "delete",
        productIds: selectedIds,
      });
      const { deleted, skipped } = response.data;
      if (skipped?.length > 0) {
        toast.warning(
          t("Deleted {0} product{1}, skipped {2} already ordered by a customer", {
            0: deleted,
            1: deleted === 1 ? "" : "s",
            2: skipped.length
          })
        );
      } else {
        toast.success(t("Deleted {0} product{1}", {
          0: deleted,
          1: deleted === 1 ? "" : "s"
        }));
      }
      queryClient.invalidateQueries(["products"]);
      setSelectedIds([]);
    } catch (error) {
      toast.error(error.response?.data?.message || "Bulk delete failed");
    } finally {
      setBulkDeleting(false);
      setBulkDeleteConfirmOpen(false);
    }
  };

  // Extract data from response
  const products = data?.products || [];
  const totalPages = data?.totalPages || 1;
  const totalCount = data?.total || 0;
  const summary = data?.summary || {
    stockValueCost: 0,
    stockValueSelling: 0,
    potentialProfit: 0,
    totalUnits: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
      <div className="container mx-auto px-4">
        
        {/* Page Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 bg-primary text-primary-foreground rounded-lg shrink-0">
                <Package className="h-6 w-6 text-primary-foreground" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100 truncate">{t("Products")}</h1>
                <p className="text-gray-600 dark:text-gray-400 text-sm sm:text-base truncate">{t("Manage your product inventory")}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Link href="/dashboard/products/labels" aria-label={t("Barcode Labels")} title={t("Barcode Labels")}>
                <Button variant="outline" className="flex items-center gap-2" title={t("Barcode Labels")}>
                  <ScanBarcode className="h-4 w-4" />
                  <span className="hidden sm:inline">{t("Barcode Labels")}</span>
                </Button>
              </Link>
              <Button
                variant="outline"
                onClick={() => setPdfModalOpen(true)}
                className="flex items-center gap-2"
              >
                <FileDown className="h-4 w-4" />
                <span className="hidden sm:inline">{t("Generate PDF")}</span>
              </Button>
              {canCreateProducts && (
                <Link href="/dashboard/products/add">
                  <Button className="flex items-center gap-2">
                    <Plus className="h-4 w-4" />
                    <span className="hidden sm:inline">{t("Add Product")}</span>
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Stock value / potential profit summary - hidden in grid view to keep that layout focused on the products */}
        {isOwner && viewMode === "list" && (
        <div className="m-swipe grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                <Wallet className="h-3.5 w-3.5" />
                {t("Stock Value (Cost)")}
              </span>
              <span className="text-lg font-bold text-gray-900 dark:text-gray-100">
                ${summary.stockValueCost.toLocaleString()}
              </span>
            </CardContent>
          </Card>
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                <DollarSign className="h-3.5 w-3.5" />
                {t("Stock Value (Selling)")}
              </span>
              <span className="text-lg font-bold text-gray-900 dark:text-gray-100">
                ${summary.stockValueSelling.toLocaleString()}
              </span>
            </CardContent>
          </Card>
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                <TrendingUp className="h-3.5 w-3.5" />
                {t("Potential Profit")}
              </span>
              <span className={`text-lg font-bold ${summary.potentialProfit >= 0 ? "text-green-600" : "text-red-600"}`}>
                ${summary.potentialProfit.toLocaleString()}
              </span>
            </CardContent>
          </Card>
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                <Box className="h-3.5 w-3.5" />
                {t("Units in Stock")}
              </span>
              <span className="text-lg font-bold text-gray-900 dark:text-gray-100">
                {summary.totalUnits.toLocaleString()}
              </span>
            </CardContent>
          </Card>
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                {t("Low Stock")}
              </span>
              <span className={`text-lg font-bold ${summary.lowStockCount > 0 ? "text-yellow-600" : "text-gray-900 dark:text-gray-100"}`}>
                {summary.lowStockCount.toLocaleString()}
              </span>
              {summary.outOfStockCount > 0 && (
                <span className="text-xs text-red-600">{summary.outOfStockCount} {t("out of stock")}</span>
              )}
            </CardContent>
          </Card>
        </div>
        )}

        {/* Mobile: button opening a searchable list modal - desktop has the
            persistent checkbox sidebar instead (below). */}
        {viewMode === "list" && (
        <Button
          variant="outline"
          onClick={() => setCategoryModalOpen(true)}
          className="lg:hidden w-full flex items-center gap-2 mb-3"
        >
          <Filter className="h-4 w-4 shrink-0" />
          <span className="truncate">{selectedCategoryLabel}</span>
        </Button>
        )}

        {/* Search + view toggle - above both the category sidebar and the table */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center gap-3">
          <div ref={suggestBox} className="relative w-full sm:max-w-md sm:flex-1">
            <Search className="absolute start-3 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-gray-500 h-4 w-4" />
            <Input
              type="text"
              placeholder={t("Search products by name...")}
              value={searchInput}
              onChange={(e) => { setSearchInput(e.target.value); setSuggestOpen(true); }}
              onFocus={() => setSuggestOpen(true)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") setSuggestOpen(false); }}
              className="ps-10"
            />
            {suggestOpen && searchInput.trim() && suggestions.length > 0 && (
              <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-md border bg-white shadow-lg dark:bg-gray-900">
                {suggestions.map((p) => (
                  <button
                    key={p._id}
                    type="button"
                    onClick={() => pickSuggestion(p.name)}
                    className="flex w-full items-center gap-2 border-b px-3 py-2 text-start last:border-b-0 hover:bg-gray-50 dark:hover:bg-gray-800/60"
                  >
                    {p.img?.[0] ? (
                      <img src={p.img[0]} alt="" className="h-8 w-8 shrink-0 rounded object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-gray-100 dark:bg-gray-800"><Package className="h-4 w-4 text-gray-400" /></span>
                    )}
                    <span className="min-w-0 flex-1 truncate text-sm text-gray-900 dark:text-gray-100">{p.name}</span>
                    <span className="shrink-0 text-xs text-gray-400">${Number(p.price ?? 0).toFixed(2)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 border rounded-md p-1 w-full sm:w-auto sm:shrink-0">
            <Button
              variant={viewMode === "list" ? "default" : "ghost"}
              size="sm"
              onClick={() => setViewMode("list")}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5"
            >
              <LayoutList className="h-4 w-4" />
              <span className="hidden sm:inline">{t("List")}</span>
            </Button>
            <Button
              variant={viewMode === "grid" ? "default" : "ghost"}
              size="sm"
              onClick={() => setViewMode("grid")}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5"
            >
              <LayoutGrid className="h-4 w-4" />
              <span className="hidden sm:inline">{t("Grid")}</span>
            </Button>
          </div>
        </div>

        {/* Grid view: price picker + single/multi category switch, then the
            category chips below them. */}
        {viewMode === "grid" && (
          <div className="mb-3 flex items-center gap-3">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
              <span className="shrink-0 text-gray-500 dark:text-gray-400">{t("Show price")}</span>
              <select
                value={gridPrice}
                onChange={(e) => chooseGridPrice(e.target.value)}
                className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm"
              >
                {GRID_PRICES.map(({ key, label }) => (
                  <option key={key} value={key}>{t(label)}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              role="switch"
              aria-checked={multiCat}
              onClick={() => chooseMultiCat(!multiCat)}
              className="flex shrink-0 items-center gap-2 text-sm"
            >
              <span className={`relative inline-block h-5 w-9 rounded-full transition-colors ${multiCat ? "bg-primary" : "bg-gray-300 dark:bg-gray-600"}`}>
                <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${multiCat ? "start-[18px]" : "start-0.5"}`} />
              </span>
              <span className="text-gray-700 dark:text-gray-300">{t("Multiple categories")}</span>
            </button>
          </div>
        )}
        {viewMode === "grid" && (
          <SwapCategoryChips
            categories={categories}
            selected={categoryFilters}
            onToggle={toggleCategory}
            onClear={() => setCategoryFilters([])}
          />
        )}

        {/* Results Count */}
        <div className="mb-4">
          <p className="text-gray-600 dark:text-gray-400">
            {t("Showing")} {products.length} {t("of")} {totalCount} {t("products")}
          </p>
        </div>

        {/* Bulk Actions Toolbar - list view only, shown once something is selected */}
        {viewMode === "list" && selectedIds.length > 0 && (
          <Card className="mb-4 shadow-sm border-primary/20 bg-primary/10">
            <CardContent className="p-3 flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
                {selectedIds.length} {t("selected")}
              </span>
              <div className="flex flex-wrap gap-2 ms-auto">
                {canEditProducts && (
                  <Button size="sm" variant="outline" onClick={() => setBulkPriceModalOpen(true)}>
                    <DollarSign className="h-3.5 w-3.5 me-1" />
                    {t("Update Price")}
                  </Button>
                )}
                {canEditProducts && (
                  <Button size="sm" variant="outline" onClick={() => setBulkCategoryModalOpen(true)}>
                    <Tag className="h-3.5 w-3.5 me-1" />
                    {t("Reassign Category")}
                  </Button>
                )}
                {canDelete && (
                  <Button size="sm" variant="destructive" onClick={() => setBulkDeleteConfirmOpen(true)}>
                    <Trash2 className="h-3.5 w-3.5 me-1" />
                    {t("Delete")}
                  </Button>
                )}
                {canEditProducts && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        const { data } = await axios.post("/api/products/barcodes", { productIds: selectedIds });
                        if (data.assigned > 0) {
                          toast.success(data.assigned === 1 ? t("Generated 1 barcode") : t("Generated {0} barcodes", { 0: data.assigned }));
                          queryClient.invalidateQueries(["products"]);
                        } else {
                          toast.info("All selected products already have barcodes");
                        }
                      } catch {
                        toast.error("Couldn't generate barcodes");
                      }
                    }}
                  >
                    <ScanBarcode className="h-3.5 w-3.5 me-1" />
                    {t("Generate Barcodes")}
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => openPrintPage(`/print/labels?ids=${selectedIds.join(",")}`)}>
                  <ScanBarcode className="h-3.5 w-3.5 me-1" />
                  {t("Print Labels")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
                  <X className="h-3.5 w-3.5 me-1" />
                  {t("Clear")}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Departments (clothing) as tabs, and a brand picker */}
        {(departments.length > 0 || brands.length > 0) && (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            {departments.length > 0 && (
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t("Department")}>
                {["", ...departments].map((d) => (
                  <button
                    key={d || "all"}
                    type="button"
                    role="tab"
                    aria-selected={department === d}
                    onClick={() => setDepartment(d)}
                    className={`h-9 rounded-full border px-4 text-sm font-medium transition ${department === d ? "border-primary bg-primary text-primary-foreground" : "border-gray-200 bg-white hover:border-gray-400 dark:border-gray-800 dark:bg-gray-900"}`}
                  >
                    {d || t("All departments")}
                  </button>
                ))}
              </div>
            )}
            {brands.length > 0 && (
              <select value={brand} onChange={(e) => setBrand(e.target.value)} aria-label={t("Brand")} className="h-9 rounded-full border border-gray-200 bg-white px-3 text-sm dark:border-gray-800 dark:bg-gray-900 sm:ms-auto">
                <option value="">{t("All brands")}</option>
                {brands.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Category sidebar + table/grid row - the sidebar's max-height is
            measured off the table/grid column (see sidebarMaxHeight above)
            so a long category list scrolls inside the sidebar instead of
            growing taller than the table. */}
        <div className="flex flex-col lg:flex-row gap-6 lg:items-start">
          {/* Desktop: always-visible checkbox list beside the table, several
              categories can be checked at once - no selection means "all
              categories". */}
          <div
            className={`${viewMode === "list" ? "hidden lg:flex" : "hidden"} lg:flex-col w-56 shrink-0 min-h-0 border rounded-md bg-white dark:bg-gray-900 overflow-hidden`}
            style={sidebarMaxHeight ? { maxHeight: `${sidebarMaxHeight}px` } : undefined}
          >
            <div className="flex items-center justify-between px-3 py-2 border-b shrink-0">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{t("Categories")}</span>
              {categoryFilters.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCategoryFilters([])}
                  className="text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                >
                  {t("Clear")}
                </button>
              )}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5">
              {categories.length === 0 ? (
                <p className="text-sm text-gray-400 dark:text-gray-500 px-2 py-1">{t("No categories yet")}</p>
              ) : (
                categories.map((cat) => (
                  <label
                    key={cat._id}
                    className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-gray-50 dark:hover:bg-gray-800/60 cursor-pointer text-sm text-gray-700 dark:text-gray-300"
                  >
                    <input
                      type="checkbox"
                      checked={categoryFilters.includes(cat._id)}
                      onChange={() => toggleCategory(cat._id)}
                      className="h-4 w-4 rounded border-gray-300 dark:border-gray-700 accent-primary"
                    />
                    <span className="truncate">{cat.name}</span>
                  </label>
                ))
              )}
            </div>
          </div>

          {/* Main column: the table/grid itself */}
          <div className="flex-1 min-w-0" ref={tableColumnRef}>
            {/* Loading State */}
            {isLoading && <TableSkeleton rows={8} cols={8} />}

            {/* Error State */}
            {error && !isLoading && (
              <Card>
                <CardContent className="pt-6 text-center">
                  <div className="text-red-500 text-lg mb-2">{t("Error")}</div>
                  <p className="text-gray-600 dark:text-gray-400">{t("Failed to load products. Please try again.")}</p>
                  <Button
                    onClick={() => queryClient.refetchQueries(["products"])}
                    className="mt-4"
                  >
                    {t("Try Again")}
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Products Grid */}
            {!isLoading && !error && viewMode === "grid" && (
              <ProductGridView products={products} onAddToCart={handleAddToCart} priceKey={gridPrice} />
            )}

            {/* Products Table */}
            {!isLoading && !error && viewMode === "list" && (
              <Card>
            <Table>
              <TableCaption>
                {products.length === 0 ? t("No products found") : t("List of your products")}
              </TableCaption>
              
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-gray-300 dark:border-gray-700 accent-primary"
                      checked={products.length > 0 && products.every((p) => selectedIds.includes(p._id))}
                      onChange={() => toggleSelectAllOnPage(products)}
                      aria-label={t("Select all products on this page")}
                    />
                  </TableHead>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>{t("Product Info")}</TableHead>
                  <TableHead className="text-center">{t("Stock")}</TableHead>
                  <TableHead className="text-center">{t("Price")}</TableHead>
                  <TableHead className="text-center">{t("Cost")}</TableHead>
                  <TableHead className="text-center">{t("Profit")}</TableHead>
                  <TableHead>{t("Last Updated")}</TableHead>
                  <TableHead className="text-end">{t("Actions")}</TableHead>
                </TableRow>
              </TableHeader>
              
              <TableBody>
                {products.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-8 text-gray-500 dark:text-gray-400">
                      <Package className="h-12 w-12 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
                      <p>{t("No products found")}</p>
                      {searchTerm && <p className="text-sm">{t("Try adjusting your search")}</p>}
                    </TableCell>
                  </TableRow>
                ) : (
                  products.map((product, index) => {
                    const productNumber = (currentPage - 1) * 20 + index + 1;
                    const profit = product.price - product.initialPrice;
                    const profitMargin = product.initialPrice > 0 ? (profit / product.initialPrice) * 100 : 0;
                    
                    return (
                      <TableRow key={product._id} className="hover:bg-gray-50 dark:hover:bg-gray-800/60">
                        {/* Select */}
                        <TableCell>
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-gray-300 dark:border-gray-700 accent-primary"
                            checked={selectedIds.includes(product._id)}
                            onChange={() => toggleSelectOne(product._id)}
                            aria-label={t("Select {0}", {
                              0: product.name
                            })}
                          />
                        </TableCell>
                        {/* Number */}
                        <TableCell className="font-medium text-gray-500 dark:text-gray-400">
                          #{productNumber}
                        </TableCell>

                        {/* Product Info */}
                        <TableCell>
                          <div className="flex items-center gap-3">
                            {product.img?.[0] ? (
                              <img
                                src={product.img[0]}
                                alt={product.name}
                                className="w-10 h-10 rounded object-cover"
                              />
                            ) : (
                              <div className="w-10 h-10 bg-gray-100 dark:bg-gray-800 rounded flex items-center justify-center">
                                <Package className="h-5 w-5 text-gray-400 dark:text-gray-500" />
                              </div>
                            )}
                            <div>
                              <div className="font-medium text-gray-900 dark:text-gray-100">{product.name}</div>
                              <div className="text-sm text-gray-500 dark:text-gray-400">
                                {product.category?.name || t("No category")}
                              </div>
                            </div>
                          </div>
                        </TableCell>

                        {/* Stock */}
                        <TableCell className="text-center">
                          <div className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                            product.quantity > (product.lowStockThreshold ?? 5)
                              ? "bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400"
                              : product.quantity > 0
                                ? "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400"
                                : "bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-400"
                          }`}>
                            <Box className="h-3 w-3 me-1" />
                            {product.piecesPerBox ? formatStock(product.quantity, product.piecesPerBox, t(product.unit || "pcs"), t("pcs")) : `${product?.quantity} ${t(product.unit || "pcs")}`} {t("in stock")}
                          </div>
                          {product.held > 0 && (
                            <div className="mt-1 text-[11px] font-semibold text-violet-700 dark:text-violet-300">{t("{0} held online", { 0: product.held })}</div>
                          )}
                        </TableCell>

                        {/* Price */}
                        <TableCell className="text-center font-medium text-green-600">
                          <div className="flex items-center justify-center gap-1">
                            <DollarSign className="h-3 w-3" />
                            {product.price.toFixed(2)}
                          </div>
                          {pieceLabel(product.price, product.piecesPerBox, settings?.dollarRate) && (
                            <div className="mt-0.5 text-xs font-normal text-gray-500 dark:text-gray-400">
                              {t("1 piece")} ≈ {pieceLabel(product.price, product.piecesPerBox, settings?.dollarRate)}
                            </div>
                          )}
                        </TableCell>

                        {/* Cost */}
                        <TableCell className="text-center text-gray-600 dark:text-gray-400">
                          ${product.initialPrice.toFixed(2)}
                        </TableCell>

                        {/* Profit */}
                        <TableCell className="text-center">
                          <div className={`font-medium ${
                            profit >= 0 ? "text-green-600" : "text-red-600"
                          }`}>
                            ${profit.toFixed(2)}
                            <div className="text-xs text-gray-500 dark:text-gray-400">
                              {profitMargin.toFixed(1)}%
                            </div>
                          </div>
                        </TableCell>

                        {/* Last Updated */}
                        <TableCell className="text-gray-500 dark:text-gray-400 text-sm">
                          {format(new Date(product.updatedAt), "MMM d, yyyy")}
                        </TableCell>

                        {/* Actions */}
                        <TableCell className="text-end">
                          <div className="flex justify-end gap-2">
                            <Link href={`/dashboard/products/${product._id}`}>
                              <Button variant="outline" size="sm" className="flex items-center gap-1">
                                <Eye className="h-3 w-3" />
                                {t("View")}
                              </Button>
                            </Link>
                            {canEditProducts && (
                              <Link href={`/dashboard/products/${product._id}/edit`}>
                                <Button variant="outline" size="sm" className="flex items-center gap-1">
                                  <Edit className="h-3 w-3" />
                                  {t("Edit")}
                                </Button>
                              </Link>
                            )}
                            
                            {canDelete && (
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => setDeleteTarget(product)}
                                disabled={deletingId === product._id}
                                className="flex items-center gap-1"
                              >
                                {deletingId === product._id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3 w-3" />
                                )}
                                {t("Delete")}
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </Card>
        )}
          </div>
        </div>

        {/* Pagination */}
        {!isLoading && !error && totalPages > 1 && (
          <div className="flex items-center justify-center gap-4 mt-6">
            <Button
              onClick={() => setCurrentPage(currentPage - 1)}
              disabled={currentPage === 1}
              variant="outline"
              className="flex items-center gap-2"
            >
              <ChevronLeft className="rtl-flip h-4 w-4" />
              {t("Previous")}
            </Button>

            <span className="text-gray-600 dark:text-gray-400">
              {t("Page")} {currentPage} {t("of")} {totalPages}
            </span>

            <Button
              onClick={() => setCurrentPage(currentPage + 1)}
              disabled={currentPage === totalPages}
              variant="outline"
              className="flex items-center gap-2"
            >
              {t("Next")}
              <ChevronRight className="rtl-flip h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      <GeneratePdfModal open={pdfModalOpen} onClose={() => setPdfModalOpen(false)} />
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={t("Delete product?")}
        description={t("Are you sure you want to delete \"{0}\"?", {
          0: deleteTarget?.name
        })}
        onConfirm={confirmDelete}
        loading={deletingId === deleteTarget?._id}
      />
      <CategoryFilterModal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        categories={categories}
        value={categoryFilters.length === 1 ? categoryFilters[0] : ""}
        onChange={(id) => setCategoryFilters(id ? [id] : [])}
      />
      <BulkPriceUpdateModal
        open={bulkPriceModalOpen}
        onClose={() => setBulkPriceModalOpen(false)}
        productIds={selectedIds}
        onDone={() => {
          setBulkPriceModalOpen(false);
          setSelectedIds([]);
        }}
      />
      <BulkCategoryModal
        open={bulkCategoryModalOpen}
        onClose={() => setBulkCategoryModalOpen(false)}
        productIds={selectedIds}
        categories={categories}
        onDone={() => {
          setBulkCategoryModalOpen(false);
          setSelectedIds([]);
        }}
      />
      <ConfirmDialog
        open={bulkDeleteConfirmOpen}
        onClose={() => setBulkDeleteConfirmOpen(false)}
        title={t("Delete {0} product{1}?", {
          0: selectedIds.length,
          1: selectedIds.length === 1 ? "" : "s"
        })}
        description={t("Products already ordered by a customer will be skipped automatically.")}
        onConfirm={confirmBulkDelete}
        loading={bulkDeleting}
      />
    </div>
  );
}