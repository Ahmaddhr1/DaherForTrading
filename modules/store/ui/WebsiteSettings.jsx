"use client";
// Settings -> Website: full control of the online store - publish it,
// branding, homepage, which products show, sales and badges, contact and
// footer links, pages and SEO. Saved together with one button.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Menu as MenuIcon, Globe, Save, Loader2, ExternalLink, Plus, Trash2, ArrowUp, ArrowDown, Eye, EyeOff, Megaphone, Palette, LayoutTemplate, Package, BadgePercent, Link2, FileText, Search, ShoppingBag, X } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { toast } from "@/core/shared/i18n/toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { FormSkeleton } from "@/components/ui/skeleton-patterns";
import { useHasPermission } from "@/core/platform/useHasPermission";
import { PhotoGallery } from "@/modules/ui/PhotoGallery";
import { ProductMultiSelect, ProductSelect, useProductsByIds } from "@/components/ui/product-select";
import { cn } from "@/core/shared/utils";
import { NotificationPermissionButton } from "./OnlineOrderAlerts";
import { MenuSettings } from "./MenuSettings";

const TABS = [
  ["general", "General", Globe],
  ["home", "Homepage", LayoutTemplate],
  ["menu", "Menu", MenuIcon],
  ["products", "Products", Package],
  ["sales", "Sales & badges", BadgePercent],
  ["contact", "Contact & footer", Link2],
  ["pages", "Pages", FileText],
  ["checkout", "Checkout", ShoppingBag],
  ["seo", "Search & sharing", Search],
];
const SECTION_LABELS = { hero: "Hero (big banner)", departments: "Departments (Women, Men, Kids...)", categories: "Categories", brands: "Brands", featured: "Featured products", new: "New arrivals", sale: "On sale", story: "Our story", all: "All products" };
const LINK_TYPES = ["instagram", "facebook", "tiktok", "whatsapp", "phone", "email", "map", "website"];
const textarea = "w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] dark:bg-input/30";

function Field({ label, hint, children, wide }) {
  const t = useT();
  return (
    <div className={cn("space-y-1.5", wide && "sm:col-span-2")}>
      <Label className="text-sm font-medium">{t(label)}</Label>
      {children}
      {hint && <p className="text-xs text-gray-500 dark:text-gray-400">{t(hint)}</p>}
    </div>
  );
}

function Toggle({ checked, onChange, label, hint }) {
  const t = useT();
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4" />
      <span>
        <span className="block text-sm font-medium">{t(label)}</span>
        {hint && <span className="block text-xs text-gray-500">{t(hint)}</span>}
      </span>
    </label>
  );
}

function OneImage({ value, onChange }) {
  return <PhotoGallery value={value ? [value] : []} onChange={(urls) => onChange(urls[0] || "")} max={1} />;
}

// Featured / hidden / new / on-sale products: chips + a search box that asks
// the server (no need to load the whole catalog).
function ProductPicker({ value = [], onChange, max = 60 }) {
  const t = useT();
  return <ProductMultiSelect value={value} onChange={onChange} max={max} emptyText={t("None yet")} />;
}

function MainProductPicker({ value, onChange }) {
  const t = useT();
  const cache = useProductsByIds(value ? [value] : []);
  return (
    <ProductSelect
      value={value || ""}
      selected={cache.get(value)}
      load={cache.load}
      onSelect={(p) => {
        cache.add(p);
        onChange(p._id);
      }}
      onClear={() => onChange("")}
      placeholder={t("None")}
      renderMeta={(p) => `$${Number(p.price || 0).toFixed(2)} · ${t("stock")} ${p.quantity ?? 0}`}
    />
  );
}

export default function WebsiteSettings() {
  const t = useT();
  const qc = useQueryClient();
  const { hasPermission: canManage } = useHasPermission("canManageSettings");
  const [tab, setTab] = useState("general");
  const [s, setS] = useState(null);
  const { data, isLoading } = useQuery({ queryKey: ["store-settings"], queryFn: async () => (await axios.get("/api/modules/store")).data.settings });
  const { data: catData = [] } = useQuery({ queryKey: ["categories"], queryFn: async () => (await axios.get("/api/categories", { params: { all: true } })).data });
  const categories = Array.isArray(catData) ? catData : catData.categories || [];
  useEffect(() => {
    if (data) setS(JSON.parse(JSON.stringify(data)));
  }, [data]);
  const dirty = s && data && JSON.stringify(s) !== JSON.stringify(data);
  const set = (path, value) =>
    setS((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      const keys = path.split(".");
      let o = next;
      for (const k of keys.slice(0, -1)) o = o[k] = o[k] || {};
      o[keys.at(-1)] = value;
      return next;
    });

  const save = useMutation({
    mutationFn: async (override) => (await axios.put("/api/modules/store", override || s)).data.settings,
    onSuccess: (saved) => {
      qc.setQueryData(["store-settings"], saved);
      toast.success(t("Website saved"));
    },
    onError: (e) => toast.error(e.response?.data?.error || "Couldn't save the website settings"),
  });

  if (isLoading || !s) return <FormSkeleton fields={6} />;

  const moveSection = (i, d) => {
    const list = [...s.sections];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set("sections", list);
  };

  return (
    <div className="space-y-5 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl sm:text-2xl font-bold">
            <Globe className="h-6 w-6" /> {t("Website")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("Everything on your online store: what it looks like, which products show, sales, and how customers reach you.")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold", s.published ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300")}>
            <span className={cn("h-2 w-2 rounded-full", s.published ? "bg-green-500" : "bg-gray-400")} />
            {s.published ? t("Live") : t("Offline")}
          </span>
          {s.storeUrl && (
            <a href={s.storeUrl} target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" className="flex items-center gap-1.5" data-keep-label>
                <ExternalLink className="h-4 w-4" /> {t("Open store")}
              </Button>
            </a>
          )}
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {TABS.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors", tab === key ? "border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900" : "border-gray-200 hover:border-gray-400 dark:border-gray-800")}
          >
            <Icon className="h-4 w-4" /> {t(label)}
          </button>
        ))}
      </div>

      <fieldset disabled={!canManage} className="space-y-5">
        {tab === "general" && (
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardHeader>
              <CardTitle className="text-lg">{t("Store")}</CardTitle>
              <CardDescription>{t("Publish the store when it's ready. Until then the website shows nothing.")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Toggle checked={s.published} onChange={(v) => set("published", v)} label="Store is live" hint="Customers can see your products and place orders" />
              </div>
              <Field label="Store name">
                <Input value={s.name} onChange={(e) => set("name", e.target.value)} maxLength={60} />
              </Field>
              <Field label="Store address (link)" hint="Where your store website lives, e.g. https://shop.yourname.com">
                <Input value={s.storeUrl} onChange={(e) => set("storeUrl", e.target.value)} placeholder="https://" />
              </Field>
              <Field label="Tagline" wide>
                <Input value={s.tagline} onChange={(e) => set("tagline", e.target.value)} maxLength={140} placeholder={t("e.g. Furniture made to last")} />
              </Field>
              <Field label="Language">
                <select value={s.language} onChange={(e) => set("language", e.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30">
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                </select>
              </Field>
              <Field label="Logo">
                <OneImage value={s.logo} onChange={(v) => set("logo", v)} />
              </Field>
              <Field label="Accent color" hint="Buttons, links and highlights">
                <div className="flex items-center gap-2">
                  <input type="color" value={s.accent} onChange={(e) => set("accent", e.target.value.toUpperCase())} className="h-9 w-12 cursor-pointer rounded border-0 bg-transparent p-0" />
                  <Input value={s.accent} onChange={(e) => set("accent", e.target.value)} className="w-28 font-mono" />
                </div>
              </Field>
              <Field label="Background">
                <div className="flex gap-2">
                  {[
                    ["ivory", "#FAF9F5", "Ivory"],
                    ["stone", "#EFEDE6", "Stone"],
                    ["night", "#1F1E1D", "Night"],
                  ].map(([k, c, label]) => (
                    <button key={k} type="button" onClick={() => set("theme", k)} className={cn("flex flex-col items-center gap-1 rounded-lg border p-2 text-xs", s.theme === k ? "border-gray-900 dark:border-gray-100" : "border-gray-200 dark:border-gray-800")}>
                      <span className="h-8 w-12 rounded border border-black/10" style={{ background: c }} />
                      {t(label)}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Layout">
                <select value={s.layout || "auto"} onChange={(e) => set("layout", e.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30">
                  <option value="auto">{t("Automatic - suits your business")}</option>
                  <option value="furniture">{t("Showroom - big photos, slow and grand (furniture)")}</option>
                  <option value="clothing">{t("Lookbook - editorial grid, sizes on hover (clothing)")}</option>
                  <option value="classic">{t("Classic - clean and simple")}</option>
                </select>
              </Field>
              <Field label="Animations">
                <select value={s.motion} onChange={(e) => set("motion", e.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30">
                  <option value="full">{t("Full - smooth and lively")}</option>
                  <option value="subtle">{t("Subtle")}</option>
                  <option value="off">{t("Off")}</option>
                </select>
              </Field>
            </CardContent>
          </Card>
        )}

        {tab === "home" && (
          <>
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Megaphone className="h-4 w-4" /> {t("Announcement bar")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Input value={s.announcement} onChange={(e) => set("announcement", e.target.value)} maxLength={160} placeholder={t("e.g. Free delivery in Beirut this week")} />
              </CardContent>
            </Card>
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader>
                <CardTitle className="text-lg">{t("Hero (the big banner at the top)")}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <Field label="Headline" wide>
                  <Input value={s.hero?.title || ""} onChange={(e) => set("hero.title", e.target.value)} maxLength={120} />
                </Field>
                <Field label="Text under the headline" wide>
                  <textarea rows={2} className={textarea} value={s.hero?.subtitle || ""} onChange={(e) => set("hero.subtitle", e.target.value)} maxLength={280} />
                </Field>
                <Field label="Button text">
                  <Input value={s.hero?.ctaText || ""} onChange={(e) => set("hero.ctaText", e.target.value)} maxLength={40} placeholder={t("Shop now")} />
                </Field>
                <Field label="Button link" hint="Leave empty to open the shop">
                  <Input value={s.hero?.ctaLink || ""} onChange={(e) => set("hero.ctaLink", e.target.value)} placeholder="/shop" />
                </Field>
                <Field label="Background photo" wide>
                  <OneImage value={s.hero?.image} onChange={(v) => set("hero.image", v)} />
                </Field>
              </CardContent>
            </Card>
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader>
                <CardTitle className="text-lg">{t("Homepage sections")}</CardTitle>
                <CardDescription>{t("Reorder, rename or hide each section.")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {s.sections.map((sec, i) => (
                  <div key={sec.type} className={cn("flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 p-2 dark:border-gray-800", !sec.visible && "opacity-60")}>
                    <span className="w-40 shrink-0 text-sm font-medium">{t(SECTION_LABELS[sec.type])}</span>
                    {sec.type !== "hero" && sec.type !== "story" && (
                      <Input className="h-8 min-w-40 flex-1" value={sec.title} placeholder={t("Title")} onChange={(e) => set("sections", s.sections.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                    )}
                    <span className="ms-auto flex items-center gap-1">
                      <Button type="button" variant="ghost" size="icon" onClick={() => moveSection(i, -1)} disabled={i === 0} aria-label={t("Move up")}>
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" onClick={() => moveSection(i, 1)} disabled={i === s.sections.length - 1} aria-label={t("Move down")}>
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" onClick={() => set("sections", s.sections.map((x, j) => (j === i ? { ...x, visible: !x.visible } : x)))} aria-label={sec.visible ? t("Hide") : t("Show")}>
                        {sec.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                      </Button>
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader>
                <CardTitle className="text-lg">{t("Our story")}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <Field label="Title" wide>
                  <Input value={s.story?.title || ""} onChange={(e) => set("story.title", e.target.value)} maxLength={120} />
                </Field>
                <Field label="Text" wide>
                  <textarea rows={4} className={textarea} value={s.story?.body || ""} onChange={(e) => set("story.body", e.target.value)} maxLength={2000} />
                </Field>
                <Field label="Photo" wide>
                  <OneImage value={s.story?.image} onChange={(v) => set("story.image", v)} />
                </Field>
              </CardContent>
            </Card>
          </>
        )}

        {tab === "menu" && <MenuSettings menu={s.menu} pages={s.pages} categories={categories} onChange={(menu) => set("menu", menu)} />}

        {tab === "products" && (
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardHeader>
              <CardTitle className="text-lg">{t("Products on the website")}</CardTitle>
              <CardDescription>{t("Every product shows by default. Photos, descriptions and the cover photo come from each product.")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <Field label="Main product" hint="Shown large in the hero, next to your headline">
                <MainProductPicker value={s.mainProductId || ""} onChange={(id) => set("mainProductId", id || "")} />
              </Field>
              <Field label="Featured products">
                <ProductPicker value={s.featuredIds} onChange={(v) => set("featuredIds", v)} />
              </Field>
              <Field label="Hidden from the website">
                <ProductPicker value={s.hiddenIds} onChange={(v) => set("hiddenIds", v)} max={200} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Toggle checked={s.hideOutOfStock} onChange={(v) => set("hideOutOfStock", v)} label="Hide sold-out products" hint="Made-to-order furniture still shows" />
                <Toggle checked={s.showStockLeft} onChange={(v) => set("showStockLeft", v)} label='Show "Only 2 left" when stock is low' />
              </div>
            </CardContent>
          </Card>
        )}

        {tab === "sales" && (
          <>
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-lg">{t("Sales")}</CardTitle>
                  <CardDescription>{t("Website prices only - your prices in the shop don't change.")}</CardDescription>
                </div>
                <Button type="button" size="sm" variant="outline" className="flex items-center gap-1" data-keep-label onClick={() => set("sales", [...s.sales, { name: "", target: "products", ids: [], kind: "percent", value: 10, startsAt: null, endsAt: null, active: true }])}>
                  <Plus className="h-4 w-4" /> {t("New sale")}
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {!s.sales.length && <p className="text-sm text-gray-500">{t("No sales yet.")}</p>}
                {s.sales.map((sale, i) => {
                  const up = (k, v) => set("sales", s.sales.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
                  const upTarget = (v) => set("sales", s.sales.map((x, j) => (j === i ? { ...x, target: v, ids: [] } : x)));
                  return (
                    <div key={i} className="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
                      <div className="flex flex-wrap items-center gap-2">
                        <Input className="h-8 min-w-40 flex-1" value={sale.name} placeholder={t("Sale name, e.g. Summer sale")} onChange={(e) => up("name", e.target.value)} />
                        <label className="flex items-center gap-1.5 text-sm">
                          <input type="checkbox" checked={sale.active} onChange={(e) => up("active", e.target.checked)} /> {t("Active")}
                        </label>
                        <Button type="button" variant="ghost" size="icon" onClick={() => set("sales", s.sales.filter((_, j) => j !== i))} aria-label={t("Remove")}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-4">
                        <Field label="Discount">
                          <div className="flex gap-1">
                            <Input type="number" min="0" step="0.01" value={sale.value} onChange={(e) => up("value", e.target.value)} />
                            <select value={sale.kind} onChange={(e) => up("kind", e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm dark:bg-input/30">
                              <option value="percent">%</option>
                              <option value="amount">$</option>
                            </select>
                          </div>
                        </Field>
                        <Field label="Applies to">
                          <select value={sale.target} onChange={(e) => upTarget(e.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm dark:bg-input/30">
                            <option value="products">{t("Chosen products")}</option>
                            <option value="category">{t("Categories")}</option>
                            <option value="all">{t("Everything")}</option>
                          </select>
                        </Field>
                        <Field label="Starts">
                          <Input type="date" value={sale.startsAt ? String(sale.startsAt).slice(0, 10) : ""} onChange={(e) => up("startsAt", e.target.value || null)} />
                        </Field>
                        <Field label="Ends">
                          <Input type="date" value={sale.endsAt ? String(sale.endsAt).slice(0, 10) : ""} onChange={(e) => up("endsAt", e.target.value ? `${e.target.value}T23:59:59` : null)} />
                        </Field>
                      </div>
                      {sale.target === "products" && <ProductPicker value={sale.ids} onChange={(v) => up("ids", v)} max={200} />}
                      {sale.target === "category" && (
                        <div className="flex flex-wrap gap-1.5">
                          {categories.map((c) => {
                            const on = sale.ids.includes(c._id);
                            return (
                              <button key={c._id} type="button" onClick={() => up("ids", on ? sale.ids.filter((x) => x !== c._id) : [...sale.ids, c._id])} className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 dark:border-gray-700")}>
                                {c.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-lg">{t("Order offers")}</CardTitle>
                  <CardDescription>{t("Reward bigger orders automatically - e.g. orders from $100 get free delivery. Checkout applies the best offer, and the cart tells customers how much more they need.")}</CardDescription>
                </div>
                <Button type="button" size="sm" variant="outline" className="flex items-center gap-1" data-keep-label onClick={() => set("offers", [...(s.offers || []), { minTotal: 100, freeDelivery: true, kind: "none", value: 0, active: true }])}>
                  <Plus className="h-4 w-4" /> {t("New offer")}
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {!(s.offers || []).length && <p className="text-sm text-gray-500">{t("No offers yet.")}</p>}
                {(s.offers || []).map((o, i) => {
                  const up = (k, v) => set("offers", s.offers.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
                  return (
                    <div key={i} className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
                      <Field label="Orders from ($)">
                        <Input type="number" min="0" step="0.01" className="w-32" value={o.minTotal} onChange={(e) => up("minTotal", e.target.value)} />
                      </Field>
                      <label className="flex h-9 items-center gap-1.5 text-sm">
                        <input type="checkbox" checked={!!o.freeDelivery} onChange={(e) => up("freeDelivery", e.target.checked)} /> {t("Free delivery")}
                      </label>
                      <Field label="Discount">
                        <div className="flex gap-1">
                          <select value={o.kind} onChange={(e) => up("kind", e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm dark:bg-input/30">
                            <option value="none">{t("No discount")}</option>
                            <option value="percent">%</option>
                            <option value="amount">$</option>
                          </select>
                          {o.kind !== "none" && <Input type="number" min="0" step="0.01" className="w-24" value={o.value} onChange={(e) => up("value", e.target.value)} />}
                        </div>
                      </Field>
                      <label className="flex h-9 items-center gap-1.5 text-sm">
                        <input type="checkbox" checked={o.active !== false} onChange={(e) => up("active", e.target.checked)} /> {t("Active")}
                      </label>
                      <Button type="button" variant="ghost" size="icon" className="ms-auto" onClick={() => set("offers", s.offers.filter((_, j) => j !== i))} aria-label={t("Remove")}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader>
                <CardTitle className="text-lg">{t("Badges")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Toggle checked={s.badges?.new} onChange={(v) => set("badges.new", v)} label='"New" badge' />
                  <Toggle checked={s.badges?.sale} onChange={(v) => set("badges.sale", v)} label='"Sale" badge' />
                  <Toggle checked={s.badges?.lowStock} onChange={(v) => set("badges.lowStock", v)} label='"Low stock" badge' />
                  <Toggle checked={s.badges?.madeToOrder} onChange={(v) => set("badges.madeToOrder", v)} label='"Made to order" badge' />
                </div>
                <Field label='Products added in the last ... days are "New"' hint="0 = only the ones you pick below">
                  <Input type="number" min="0" max="365" value={s.newDays} onChange={(e) => set("newDays", e.target.value)} className="w-28" />
                </Field>
                <Field label='Always "New"'>
                  <ProductPicker value={s.newIds} onChange={(v) => set("newIds", v)} />
                </Field>
              </CardContent>
            </Card>
          </>
        )}

        {tab === "contact" && (
          <>
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader>
                <CardTitle className="text-lg">{t("Contact details")}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <Field label="Phone">
                  <Input value={s.contact?.phone || ""} onChange={(e) => set("contact.phone", e.target.value)} />
                </Field>
                <Field label="WhatsApp number" hint="With country code, e.g. 96170123456">
                  <Input value={s.contact?.whatsapp || ""} onChange={(e) => set("contact.whatsapp", e.target.value)} />
                </Field>
                <Field label="Email">
                  <Input value={s.contact?.email || ""} onChange={(e) => set("contact.email", e.target.value)} />
                </Field>
                <Field label="Opening hours">
                  <Input value={s.contact?.hours || ""} onChange={(e) => set("contact.hours", e.target.value)} placeholder={t("Mon-Sat, 9am-7pm")} />
                </Field>
                <Field label="Address" wide>
                  <Input value={s.contact?.address || ""} onChange={(e) => set("contact.address", e.target.value)} />
                </Field>
              </CardContent>
            </Card>
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-lg">{t("Footer links")}</CardTitle>
                  <CardDescription>{t("The footer arranges itself around however many links you add.")}</CardDescription>
                </div>
                <Button type="button" size="sm" variant="outline" className="flex items-center gap-1" data-keep-label onClick={() => set("links", [...s.links, { type: "instagram", label: "", url: "" }])}>
                  <Plus className="h-4 w-4" /> {t("Add link")}
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                {!s.links.length && <p className="text-sm text-gray-500">{t("No links yet.")}</p>}
                {s.links.map((l, i) => {
                  const up = (k, v) => set("links", s.links.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
                  return (
                    <div key={i} className="flex flex-wrap items-center gap-2">
                      <select value={l.type} onChange={(e) => up("type", e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm dark:bg-input/30">
                        {LINK_TYPES.map((x) => (
                          <option key={x} value={x}>
                            {t(x.charAt(0).toUpperCase() + x.slice(1))}
                          </option>
                        ))}
                      </select>
                      <Input className="w-36" value={l.label} placeholder={t("Label (optional)")} onChange={(e) => up("label", e.target.value)} />
                      <Input className="min-w-48 flex-1" value={l.url} placeholder="https://" onChange={(e) => up("url", e.target.value)} />
                      <Button type="button" variant="ghost" size="icon" onClick={() => set("links", s.links.filter((_, j) => j !== i))} aria-label={t("Remove")}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </>
        )}

        {tab === "pages" && (
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-lg">{t("Pages")}</CardTitle>
                <CardDescription>{t("About us, delivery & returns, size guide... Empty lines make new paragraphs.")}</CardDescription>
              </div>
              <Button type="button" size="sm" variant="outline" className="flex items-center gap-1" data-keep-label onClick={() => set("pages", [...s.pages, { slug: "", title: "", body: "", showInFooter: true }])}>
                <Plus className="h-4 w-4" /> {t("Add page")}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {!s.pages.length && <p className="text-sm text-gray-500">{t("No pages yet.")}</p>}
              {s.pages.map((p, i) => {
                const up = (k, v) => set("pages", s.pages.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
                return (
                  <div key={i} className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input className="min-w-48 flex-1" value={p.title} placeholder={t("Page title, e.g. Delivery & returns")} onChange={(e) => up("title", e.target.value)} />
                      <label className="flex items-center gap-1.5 text-sm">
                        <input type="checkbox" checked={p.showInFooter} onChange={(e) => up("showInFooter", e.target.checked)} /> {t("In footer")}
                      </label>
                      <Button type="button" variant="ghost" size="icon" onClick={() => set("pages", s.pages.filter((_, j) => j !== i))} aria-label={t("Remove")}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                    <textarea rows={6} className={textarea} value={p.body} onChange={(e) => up("body", e.target.value)} />
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}

        {tab === "checkout" && (
          <>
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardHeader>
              <CardTitle className="text-lg">{t("Online orders")}</CardTitle>
              <CardDescription>{t("Orders from the website arrive in Drafts with the customer's name, phone and address. Call them, link or create the customer, then finalize.")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Toggle checked={s.checkout?.enabled} onChange={(v) => set("checkout.enabled", v)} label="Customers can order on the website" hint="When off, the store shows your WhatsApp and phone instead" />
              </div>
              <Field label="Delivery fee ($)" hint="Added to every online order. 0 = free">
                <Input type="number" min="0" step="0.01" value={s.checkout?.deliveryFee ?? 0} onChange={(e) => set("checkout.deliveryFee", e.target.value)} />
              </Field>
              <Field label="Note at checkout">
                <Input value={s.checkout?.note || ""} onChange={(e) => set("checkout.note", e.target.value)} placeholder={t("e.g. Cash on delivery. We'll call you to confirm.")} />
              </Field>
            </CardContent>
          </Card>
          <Card className="mt-4 shadow-sm border-gray-200 dark:border-gray-800">
            <CardHeader>
              <CardTitle className="text-lg">{t("New order alerts")}</CardTitle>
              <CardDescription>{t("Know the moment someone orders: by email, and with a pop-up and a sound while Invento is open.")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Toggle checked={s.notify?.email !== false} onChange={(v) => set("notify.email", v)} label="Email me when an order arrives" hint="Sent to every owner with an email address on their account" />
              </div>
              <Field label="Also email" hint="Up to 5 addresses, separated by commas" wide>
                <Input
                  value={Array.isArray(s.notify?.emails) ? s.notify.emails.join(", ") : s.notify?.emails || ""}
                  onChange={(e) => set("notify.emails", e.target.value)}
                  placeholder="orders@example.com"
                  inputMode="email"
                />
              </Field>
              <div className="sm:col-span-2 space-y-1">
                <NotificationPermissionButton className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-900" />
                <p className="text-xs text-gray-500 dark:text-gray-400">{t("Shows a notification on this phone or computer even when Invento is in the background (while it's open in a tab).")}</p>
              </div>
            </CardContent>
          </Card>
          </>
        )}

        {tab === "seo" && (
          <Card className="shadow-sm border-gray-200 dark:border-gray-800">
            <CardHeader>
              <CardTitle className="text-lg">{t("Search & sharing")}</CardTitle>
              <CardDescription>{t("How your store shows on Google and when the link is shared on WhatsApp or Instagram.")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Title" wide>
                <Input value={s.seo?.title || ""} onChange={(e) => set("seo.title", e.target.value)} maxLength={80} placeholder={s.name} />
              </Field>
              <Field label="Description" wide>
                <textarea rows={2} className={textarea} value={s.seo?.description || ""} onChange={(e) => set("seo.description", e.target.value)} maxLength={200} />
              </Field>
              <Field label="Share image" wide>
                <OneImage value={s.seo?.image} onChange={(v) => set("seo.image", v)} />
              </Field>
            </CardContent>
          </Card>
        )}
      </fieldset>

      {canManage && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t border-gray-200 bg-white/95 p-3 backdrop-blur dark:border-gray-800 dark:bg-gray-950/95 lg:bottom-0 lg:start-64">
          <div className="container mx-auto flex items-center px-4 justify-between gap-3">
            <span className="text-sm text-gray-500">{dirty ? t("You have unsaved changes") : t("All changes saved")}</span>
            <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending} className="flex items-center gap-2" data-keep-label>
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {t("Save website")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
