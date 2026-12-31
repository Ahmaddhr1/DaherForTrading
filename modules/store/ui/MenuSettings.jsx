"use client";
// Settings -> Website -> Menu. The menu follows the products by itself;
// `menu.items` stays empty until the owner renames, hides, moves or adds a link.
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { ArrowDown, ArrowUp, Eye, EyeOff, Link2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/core/shared/utils";

const AUTO = { source: "auto", brands: true, sale: true, items: [] };
const select = "h-9 rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30";

// The saved arrangement on top of what the products give right now.
function rowsOf(items, entries) {
  const left = new Map(entries.map((e) => [e.key, e]));
  const rows = [];
  for (const it of items) {
    if (it.key === "link") rows.push(it);
    else if (left.has(it.key)) {
      rows.push({ ...it, name: left.get(it.key).name, count: left.get(it.key).count });
      left.delete(it.key);
    }
  }
  return [...rows, ...[...left.values()].map((e) => ({ ...e, label: "", url: "", hidden: false }))];
}

export function MenuSettings({ menu, pages = [], categories = [], onChange }) {
  const t = useT();
  const m = { ...AUTO, ...menu };
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["store-menu"], queryFn: async () => (await axios.get("/api/modules/store/menu")).data });
  const entries = (data?.[m.source]?.length ? data[m.source] : data?.auto) || [];
  const rows = rowsOf(m.items, entries);
  const save = (list) => {
    const shown = new Set(list.map((x) => x.key));
    // links of another "based on" choice, or sold out for now, keep their changes
    const away = m.items.filter((x) => x.key !== "link" && !shown.has(x.key));
    onChange({ ...m, items: [...list.map(({ key, label, url, hidden }) => ({ key, label, url, hidden })), ...away] });
  };
  const up = (i, change) => save(rows.map((x, j) => (j === i ? { ...x, ...change } : x)));
  const move = (i, d) => {
    const list = [...rows];
    [list[i], list[i + d]] = [list[i + d], list[i]];
    save(list);
  };
  const targets = [
    [t("Pages"), [["/shop", t("All products")], ["/shop?sale=1", t("On sale")], ...pages.filter((p) => p.slug).map((p) => [`/pages/${p.slug}`, p.title])]],
    [t("Categories"), categories.map((c) => [`/categories/${c._id}`, c.name])],
  ].filter(([, list]) => list.length);
  const known = new Map(targets.flatMap(([, list]) => list));

  return (
    <>
      <Card className="shadow-sm border-gray-200 dark:border-gray-800">
        <CardHeader>
          <CardTitle className="text-lg">{t("Store menu")}</CardTitle>
          <CardDescription>{t("The links at the top of your store. They follow your products automatically - change anything here only if you want to.")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="menu-source" className="text-sm font-medium">{t("Menu is based on")}</Label>
            <select id="menu-source" value={m.source} onChange={(e) => onChange({ ...m, source: e.target.value })} className={cn(select, "w-full")}>
              <option value="auto">{t("Automatic (recommended)")}</option>
              {(data?.departments?.length > 0 || m.source === "departments") && <option value="departments">{t("Departments (Women, Men, Kids...)")}</option>}
              {(data?.rooms?.length > 0 || m.source === "rooms") && <option value="rooms">{t("Rooms (Living room, Bedroom...)")}</option>}
              <option value="categories">{t("Categories")}</option>
            </select>
          </div>
          {[
            ["brands", "Show Brands", "Appears when you sell 3 brands or more"],
            ["sale", "Show Sale", "Appears while something is on sale"],
          ].map(([k, label, hint]) => (
            <label key={k} className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
              <input type="checkbox" checked={m[k] !== false} onChange={(e) => onChange({ ...m, [k]: e.target.checked })} className="mt-0.5 h-4 w-4" />
              <span>
                <span className="block text-sm font-medium">{t(label)}</span>
                <span className="block text-xs text-gray-500">{t(hint)}</span>
              </span>
            </label>
          ))}
        </CardContent>
      </Card>

      <Card className="shadow-sm border-gray-200 dark:border-gray-800">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-lg">{t("Menu links")}</CardTitle>
            <CardDescription>{t("Reorder, rename or hide any link. New ones from your products are added at the end.")}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            {m.items.length > 0 && (
              <Button type="button" size="sm" variant="ghost" className="flex items-center gap-1" data-keep-label onClick={() => onChange({ ...AUTO })}>
                <RotateCcw className="h-4 w-4" /> {t("Back to automatic")}
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" className="flex items-center gap-1" data-keep-label disabled={!data} onClick={() => save([...rows, { key: "link", label: "", url: "", hidden: false }])}>
              <Plus className="h-4 w-4" /> {t("Add link")}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
          {isError && (
            <p className="flex items-center gap-3 text-sm text-gray-500">
              {t("Couldn't load your menu links")}
              <Button type="button" size="sm" variant="outline" data-keep-label onClick={() => refetch()}>{t("Try again")}</Button>
            </p>
          )}
          {data && !rows.length && <p className="text-sm text-gray-500">{t("No links yet - they appear once your products have a category.")}</p>}
          {data &&
            rows.map((row, i) => {
              const own = row.key === "link";
              return (
                <div key={own ? `link-${i}` : row.key} className={cn("flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 p-2 dark:border-gray-800", row.hidden && "opacity-60")}>
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium sm:w-40 sm:flex-none">
                    {own ? <><Link2 className="h-4 w-4 shrink-0" /> <span className="truncate">{t("Your own link")}</span></> : <><span className="truncate">{t(row.name)}</span> <span className="text-xs font-normal text-gray-500">{row.count}</span></>}
                  </span>
                  <Input className="order-last h-8 w-full sm:order-none sm:w-auto sm:min-w-40 sm:flex-1" value={row.label} maxLength={40} placeholder={own ? t("Link name") : t(row.name)} aria-label={t("Link name")} onChange={(e) => up(i, { label: e.target.value })} />
                  <span className="ms-auto flex items-center gap-1">
                    <Button type="button" variant="ghost" size="icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t("Move up")}>
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={t("Move down")}>
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    {own ? (
                      <Button type="button" variant="ghost" size="icon" onClick={() => save(rows.filter((_, j) => j !== i))} aria-label={t("Remove")}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    ) : (
                      <Button type="button" variant="ghost" size="icon" onClick={() => up(i, { hidden: !row.hidden })} aria-label={row.hidden ? t("Show") : t("Hide")}>
                        {row.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </Button>
                    )}
                  </span>
                  {own && (
                    <div className="order-last flex w-full flex-wrap gap-2">
                      <select value={known.has(row.url) ? row.url : ""} aria-label={t("Opens")} className={cn(select, "w-full sm:w-52")} onChange={(e) => up(i, { url: e.target.value, label: row.label || (known.get(e.target.value) || "").slice(0, 40) })}>
                        <option value="">{t("Another link...")}</option>
                        {targets.map(([label, list]) => (
                          <optgroup key={label} label={label}>
                            {list.map(([url, name]) => (
                              <option key={url} value={url}>{name}</option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      {!known.has(row.url) && <Input className="min-w-48 flex-1" value={row.url} placeholder="https://" aria-label={t("Opens")} onChange={(e) => up(i, { url: e.target.value })} />}
                    </div>
                  )}
                </div>
              );
            })}
        </CardContent>
      </Card>
    </>
  );
}
