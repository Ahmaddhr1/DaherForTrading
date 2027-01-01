// Online store: the settings edited in Settings -> Website, the public
// catalog the store website reads, and online orders (saved as drafts for
// the shop to confirm, so stock and debts only change when they finalize).
import { applyOffers, offerLabel } from "./offers";
import { buildMenu, menuChoices } from "./menu";
import mongoose from "mongoose";
import StoreSettings from "./models/StoreSettings";
import Product from "@/core/products/models/Products";
import Category from "@/core/products/models/Category";
import Order from "@/core/orders/models/Orders";
import { heldStock } from "@/core/orders/heldStock";
import AppSettings from "@/core/settings/models/AppSettings";
import { priceOrderItems, PricingError } from "@/core/orders/orderPricing";
import { ServiceError } from "@/core/shared/serviceError";
import OptionList from "../lists/models/OptionList";
import ProductGroup from "../variants/models/ProductGroup";
import { MODULES } from "../registry";
import { enabledModules } from "../config";
import { displayFieldValue } from "../fields";

const bad = (error) => new ServiceError(400, { error });
const isId = (v) => mongoose.isValidObjectId(v);
const money = (n) => Math.round(Number(n || 0) * 100) / 100;

export const DEFAULT_SECTIONS = [
  { type: "hero", title: "", visible: true },
  { type: "departments", title: "Shop by department", visible: true },
  { type: "categories", title: "Shop by category", visible: true },
  { type: "brands", title: "Shop by brand", visible: true },
  { type: "featured", title: "Featured", visible: true },
  { type: "new", title: "New arrivals", visible: true },
  { type: "sale", title: "On sale", visible: true },
  { type: "story", title: "", visible: true },
  { type: "all", title: "All products", visible: true },
];

// ---- Settings (Settings -> Website) ----------------------------------------

export async function getSettings() {
  let doc = await StoreSettings.findOne({ key: "store" });
  if (!doc) {
    const app = await AppSettings.findOne({ key: "app" }).select("businessName businessPhone").lean();
    doc = await StoreSettings.create({
      key: "store",
      name: app?.businessName || "",
      contact: { phone: app?.businessPhone || "" },
      sections: DEFAULT_SECTIONS,
    });
  }
  if (!doc.sections?.length) doc.sections = DEFAULT_SECTIONS;
  else doc.sections = withNewSections(doc.sections);
  return doc;
}

// Section types added after a store was set up (departments, brands) are
// slotted in next to "categories". They show on their own only when they
// make sense (a section with fewer than 2 departments/brands renders nothing).
function withNewSections(list) {
  const have = new Set(list.map((x) => x.type));
  const out = list.map((x) => (typeof x.toObject === "function" ? x.toObject() : x));
  for (const d of DEFAULT_SECTIONS) {
    if (have.has(d.type)) continue;
    const at = out.findIndex((x) => x.type === "categories");
    const item = { ...d };
    if (d.type === "departments") out.splice(at < 0 ? 1 : at, 0, item);
    else out.splice(at < 0 ? out.length : at + 1, 0, item);
  }
  return out;
}

const URL_OK = /^(https?:\/\/|mailto:|tel:|\/)/i;
const str = (v, max) => String(v ?? "").trim().slice(0, max);
const ids = (v) => [...new Set((Array.isArray(v) ? v : []).map(String).filter(isId))];

// Cleans what the Website page sends; unknown keys are ignored.
export async function updateSettings(input) {
  const doc = await getSettings();
  const s = input || {};
  const set = (path, value) => value !== undefined && doc.set(path, value);

  if (s.published !== undefined) set("published", !!s.published);
  if (s.storeUrl !== undefined) {
    const u = str(s.storeUrl, 300);
    if (u && !/^https?:\/\//i.test(u)) throw bad("The store address must start with https://");
    set("storeUrl", u.replace(/\/+$/, ""));
  }
  for (const k of ["language", "theme", "motion", "layout"]) if (s[k] !== undefined) set(k, s[k]);
  for (const [k, max] of [["name", 60], ["tagline", 140], ["announcement", 160]]) if (s[k] !== undefined) set(k, str(s[k], max));
  for (const k of ["logo"]) if (s[k] !== undefined) set(k, str(s[k], 500));
  if (s.accent !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(s.accent)) throw bad("Pick an accent color like #D97757");
    set("accent", s.accent.toUpperCase());
  }
  if (s.hero) for (const [k, max] of [["title", 120], ["subtitle", 280], ["image", 500], ["ctaText", 40], ["ctaLink", 300]]) if (s.hero[k] !== undefined) set(`hero.${k}`, str(s.hero[k], max));
  if (s.story) for (const [k, max] of [["title", 120], ["body", 2000], ["image", 500]]) if (s.story[k] !== undefined) set(`story.${k}`, str(s.story[k], max));
  if (s.sections !== undefined) {
    const allowed = new Set(DEFAULT_SECTIONS.map((x) => x.type));
    const seen = new Set();
    const list = (Array.isArray(s.sections) ? s.sections : [])
      .filter((x) => allowed.has(x?.type) && !seen.has(x.type) && seen.add(x.type))
      .map((x) => ({ type: x.type, title: str(x.title, 80), visible: x.visible !== false }));
    for (const d of DEFAULT_SECTIONS) if (!seen.has(d.type)) list.push({ ...d, visible: false });
    set("sections", list);
  }
  for (const k of ["featuredIds", "hiddenIds", "newIds"]) if (s[k] !== undefined) set(k, ids(s[k]).slice(0, 200));
  if (s.mainProductId !== undefined) set("mainProductId", isId(s.mainProductId) ? String(s.mainProductId) : "");
  if (s.newDays !== undefined) set("newDays", Math.max(0, Math.min(365, parseInt(s.newDays, 10) || 0)));
  for (const k of ["hideOutOfStock", "showStockLeft"]) if (s[k] !== undefined) set(k, !!s[k]);
  if (s.badges) for (const k of ["new", "sale", "lowStock", "madeToOrder"]) if (s.badges[k] !== undefined) set(`badges.${k}`, !!s.badges[k]);
  if (s.sales !== undefined) {
    const list = (Array.isArray(s.sales) ? s.sales : []).slice(0, 30).map((x) => {
      const value = Number(x?.value);
      if (!Number.isFinite(value) || value <= 0) throw bad(`Sale "${str(x?.name, 60) || "untitled"}" needs a discount above 0`);
      if (x.kind !== "amount" && value >= 100) throw bad("A percent sale must be below 100%");
      const startsAt = x.startsAt ? new Date(x.startsAt) : null;
      const endsAt = x.endsAt ? new Date(x.endsAt) : null;
      if (startsAt && endsAt && endsAt < startsAt) throw bad("A sale can't end before it starts");
      return {
        name: str(x.name, 60),
        target: ["all", "category", "products"].includes(x.target) ? x.target : "products",
        ids: ids(x.ids),
        kind: x.kind === "amount" ? "amount" : "percent",
        value,
        startsAt,
        endsAt,
        active: x.active !== false,
      };
    });
    set("sales", list);
  }
  if (s.offers !== undefined) {
    const list = (Array.isArray(s.offers) ? s.offers : []).slice(0, 10).map((x) => {
      const minTotal = Number(x?.minTotal);
      if (!Number.isFinite(minTotal) || minTotal < 0) throw bad("An offer needs an order total of 0 or more");
      const kind = ["percent", "amount"].includes(x?.kind) ? x.kind : "none";
      const value = kind === "none" ? 0 : Number(x?.value);
      if (kind !== "none" && (!Number.isFinite(value) || value <= 0)) throw bad("An offer's discount must be above 0");
      if (kind === "percent" && value >= 100) throw bad("A percent offer must be below 100%");
      if (kind === "none" && !x?.freeDelivery) throw bad("An offer needs free delivery or a discount");
      return { minTotal, freeDelivery: !!x.freeDelivery, kind, value, active: x.active !== false };
    });
    set("offers", list.sort((a, b) => a.minTotal - b.minTotal));
  }
  if (s.contact) for (const [k, max] of [["phone", 40], ["whatsapp", 40], ["email", 120], ["address", 300], ["hours", 200]]) if (s.contact[k] !== undefined) set(`contact.${k}`, str(s.contact[k], max));
  if (s.links !== undefined) {
    const list = (Array.isArray(s.links) ? s.links : []).slice(0, 20).map((l) => ({ type: l?.type, label: str(l?.label, 60), url: str(l?.url, 500) }));
    for (const l of list) if (l.url && !URL_OK.test(l.url)) throw bad(`"${l.url}" isn't a full link (https://...)`);
    set("links", list.filter((l) => l.url || l.type === "page"));
  }
  if (s.pages !== undefined) {
    const seen = new Set();
    const list = (Array.isArray(s.pages) ? s.pages : []).slice(0, 20).map((p) => {
      const slug = str(p?.slug || p?.title, 60).toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, "-").replace(/^-|-$/g, "");
      if (!slug) throw bad("Every page needs a title");
      if (seen.has(slug)) throw bad(`Two pages use the address "${slug}"`);
      seen.add(slug);
      return { slug, title: str(p.title, 80), body: String(p.body || "").slice(0, 20000), showInFooter: p.showInFooter !== false };
    });
    set("pages", list);
  }
  if (s.menu) {
    if (s.menu.source !== undefined) set("menu.source", ["departments", "rooms", "categories"].includes(s.menu.source) ? s.menu.source : "auto");
    for (const k of ["brands", "sale"]) if (s.menu[k] !== undefined) set(`menu.${k}`, !!s.menu[k]);
    if (s.menu.items !== undefined) {
      const seen = new Set();
      const list = [];
      for (const x of (Array.isArray(s.menu.items) ? s.menu.items : []).slice(0, 100)) {
        const item = { key: str(x?.key, 200), label: str(x?.label, 40), url: str(x?.url, 500), hidden: !!x?.hidden };
        if (item.key === "link") {
          if (!item.label && !item.url) continue; // an empty row
          if (!item.label) throw bad("Every menu link needs a name");
          if (!URL_OK.test(item.url)) throw bad(`The menu link "${item.label}" needs a full link (https://...) or a page of your store (/shop)`);
        } else {
          if (!/^(department|room|category):./.test(item.key) || seen.has(item.key)) continue;
          seen.add(item.key);
          item.url = "";
        }
        list.push(item);
      }
      set("menu.items", list);
    }
  }
  if (s.notify) {
    if (s.notify.email !== undefined) set("notify.email", !!s.notify.email);
    if (s.notify.emails !== undefined) {
      const list = (Array.isArray(s.notify.emails) ? s.notify.emails : String(s.notify.emails).split(/[\s,;]+/))
        .map((e) => String(e).trim().toLowerCase())
        .filter(Boolean);
      const badEmail = list.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
      if (badEmail) throw bad(`"${badEmail}" isn't an email address`);
      set("notify.emails", [...new Set(list)].slice(0, 5));
    }
  }
  if (s.checkout) {
    if (s.checkout.enabled !== undefined) set("checkout.enabled", !!s.checkout.enabled);
    if (s.checkout.note !== undefined) set("checkout.note", str(s.checkout.note, 300));
    if (s.checkout.deliveryFee !== undefined) set("checkout.deliveryFee", Math.max(0, Number(s.checkout.deliveryFee) || 0));
  }
  if (s.seo) for (const [k, max] of [["title", 80], ["description", 200], ["image", 500]]) if (s.seo[k] !== undefined) set(`seo.${k}`, str(s.seo[k], max));
  await doc.save();
  return doc;
}

// ---- Public catalog --------------------------------------------------------

async function publishedSettings() {
  const s = await getSettings();
  if (!s.published) throw new ServiceError(404, { error: "This store isn't published yet." });
  return s;
}

function activeSales(settings, now = new Date()) {
  return (settings.sales || []).filter((x) => x.active && (!x.startsAt || x.startsAt <= now) && (!x.endsAt || x.endsAt >= now));
}

// Best price for a product from the running sales.
export function storePrice(product, sales) {
  const base = Number(product.price || 0);
  let best = base;
  let saleEnds = null;
  for (const sale of sales) {
    const pid = String(product._id);
    const gid = product.extra?.variant?.group ? String(product.extra.variant.group) : null;
    const hit =
      sale.target === "all" ||
      (sale.target === "category" && product.category && sale.ids.includes(String(product.category))) ||
      (sale.target === "products" && (sale.ids.includes(pid) || (gid && sale.ids.includes(gid))));
    if (!hit) continue;
    const p = sale.kind === "amount" ? base - sale.value : base * (1 - sale.value / 100);
    if (p < best) {
      best = Math.max(0, p);
      saleEnds = sale.endsAt || null;
    }
  }
  return { price: money(best), onSale: best < base, saleEnds };
}

// The owner's order of a list's values (e.g. Women, Men, Kids, Baby).
async function listOrder(keys) {
  const lists = await OptionList.find({ key: { $in: keys } }).select("key values").lean();
  const out = Object.fromEntries(keys.map((k) => [k, []]));
  for (const l of lists) out[l.key] = l.values.filter((v) => !v.hidden).map((v) => v.value);
  return out;
}

async function variantHexes() {
  const lists = await OptionList.find({ kind: "variant" }).select("key values").lean();
  const map = new Map();
  for (const l of lists) for (const v of l.values) if (v.hex) map.set(`${l.key}:${v.value}`, v.hex);
  return map;
}

// Edition details (clothing / electronics / furniture fields) as readable rows.
function detailRows(product) {
  const rows = [];
  const tables = [];
  const files = [];
  let specs = [];
  for (const id of enabledModules()) {
    const mod = MODULES[id];
    if (!mod.fields || id === "catalog" || id === "serials") continue;
    const data = product.extra?.[id] || {};
    for (const f of mod.fields) {
      const v = data[f.key];
      if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) continue;
      if (f.type === "specs") specs = v;
      else if (f.type === "table") tables.push({ label: f.label, ...v });
      else if (f.type === "files") files.push(...v.map((x) => ({ name: x.name, url: x.url })));
      else if (f.type === "boolean") rows.push({ key: `${id}.${f.key}`, label: f.label, value: "Yes" });
      else rows.push({ key: `${id}.${f.key}`, label: f.label, value: displayFieldValue(f, v) });
    }
  }
  return { rows, specs, tables, files };
}

function publicProduct(p, ctx) {
  const { settings, sales, hexes, categories, groups } = ctx;
  const { price, onSale, saleEnds } = storePrice(p, sales);
  const catalog = p.extra?.catalog || {};
  const variant = p.extra?.variant;
  const groupId = variant?.group ? String(variant.group) : null;
  const compareAt = onSale ? money(p.price) : Number(catalog.compareAtPrice) > price ? money(catalog.compareAtPrice) : null;
  const madeToOrder = !!p.extra?.furniture?.madeToOrder;
  const qty = available(p, ctx);
  const inStock = qty > 0 || madeToOrder;
  const low = qty > 0 && qty <= (p.lowStockThreshold ?? 0);
  const age = (Date.now() - new Date(p.createdAt).getTime()) / 864e5;
  const isNew = settings.newIds.includes(String(p._id)) || (groupId && settings.newIds.includes(groupId)) || (settings.newDays > 0 && age <= settings.newDays);
  const badges = [];
  if (settings.badges.sale && onSale) badges.push("sale");
  if (settings.badges.new && isNew) badges.push("new");
  if (settings.badges.madeToOrder && madeToOrder && qty <= 0) badges.push("madeToOrder");
  if (settings.badges.lowStock && low) badges.push("lowStock");
  if (!inStock) badges.push("soldOut");
  const details = detailRows(p);
  return {
    id: String(p._id),
    name: p.name,
    title: groupId ? groups.get(groupId)?.name || p.name.split(" · ")[0] : p.name,
    style: groupId
      ? {
          id: groupId,
          options: (variant.options || []).map((o) => ({ list: o.list, name: o.name, value: o.value, hex: hexes.get(`${o.list}:${o.value}`) || null })),
        }
      : null,
    price,
    compareAt,
    onSale,
    saleEnds,
    inStock,
    stockLeft: settings.showStockLeft && low ? qty : null,
    madeToOrder,
    leadTimeDays: p.extra?.furniture?.leadTimeDays || null,
    badges,
    images: (p.img || []).filter(Boolean),
    brand: catalog.brand || "",
    department: ctx.apparel ? p.extra?.apparel?.department || "" : "",
    rooms: ctx.furniture ? [].concat(p.extra?.furniture?.room || []) : [],
    summary: catalog.summary || "",
    description: catalog.description || "",
    tags: catalog.tags || [],
    related: catalog.related || [],
    category: p.category ? { id: String(p.category), name: categories.get(String(p.category))?.name || "" } : null,
    unit: p.unit || "pcs",
    barcode: undefined,
    featured: settings.featuredIds.includes(String(p._id)) || (groupId && settings.featuredIds.includes(groupId)),
    createdAt: p.createdAt,
    ...details,
  };
}

// Stock held by online orders that are still drafts (see core/orders/heldStock.js).
export async function reservedStock() {
  return heldStock();
}

const available = (p, ctx) => Math.max(0, (Number(p.quantity) || 0) - (ctx.reserved?.get(String(p._id)) || 0));

async function context(settings) {
  const [reserved, hexes, cats, groups] = await Promise.all([
    reservedStock(),
    variantHexes(),
    Category.find({}).select("name").lean(),
    ProductGroup.find({}).select("name").lean().catch(() => []),
  ]);
  const mods = enabledModules();
  return {
    apparel: mods.includes("apparel"),
    furniture: mods.includes("furniture"),
    settings,
    reserved,
    sales: activeSales(settings),
    hexes,
    categories: new Map(cats.map((c) => [String(c._id), c])),
    groups: new Map(groups.map((g) => [String(g._id), g])),
  };
}

function visibleFilter(settings) {
  const hidden = settings.hiddenIds.filter(isId).map((x) => new mongoose.Types.ObjectId(x));
  const q = { _id: { $nin: hidden }, "extra.variant.group": { $nin: hidden } };
  return q;
}

// ---- What the store reads ---------------------------------------------------

// Every product the store may show, as the store sees it (prices with
// sales, stock minus what online orders hold, never costs).
async function loadPublic() {
  return loadProducts(await publishedSettings());
}

async function loadProducts(settings) {
  const ctx = await context(settings);
  const products = (await Product.find(visibleFilter(settings)).sort({ createdAt: -1 }).lean())
    .map((p) => publicProduct(p, ctx))
    .filter((p) => !(settings.hideOutOfStock && !p.inStock));
  return { settings, products };
}

// One card per style (all its sizes / colors together), one per plain
// product - what the shop grid shows.
function toCards(products) {
  const cards = [];
  const byStyle = new Map();
  for (const p of products) {
    if (!p.style) {
      cards.push({ key: p.id, kind: "product", product: p, variants: [p] });
      continue;
    }
    let card = byStyle.get(p.style.id);
    if (!card) {
      card = { key: p.style.id, kind: "style", product: p, variants: [] };
      byStyle.set(p.style.id, card);
      cards.push(card);
    }
    card.variants.push(p);
  }
  for (const c of cards) {
    c.product = c.variants.find((v) => v.inStock && v.images.length) || c.variants.find((v) => v.images.length) || c.variants[0];
    c.minPrice = Math.min(...c.variants.map((v) => v.price));
    c.maxPrice = Math.max(...c.variants.map((v) => v.price));
    c.inStock = c.variants.some((v) => v.inStock);
    c.onSale = c.variants.some((v) => v.onSale);
    c.badges = [...new Set(c.variants.flatMap((v) => v.badges))].filter((b) => (b === "soldOut" ? !c.inStock : true));
    const sw = new Map();
    for (const v of c.variants) for (const o of v.style?.options || []) if (o.hex && !sw.has(o.value)) sw.set(o.value, { value: o.value, hex: o.hex, image: v.images[0] || null });
    c.swatches = [...sw.values()];
    c.featured = c.variants.some((v) => v.featured);
    c.createdAt = c.variants.reduce((a, v) => (String(v.createdAt) > String(a) ? v.createdAt : a), c.product.createdAt);
  }
  return cards;
}

// Search that forgives case, accents and Arabic letter forms (أ/إ/آ -> ا,
// ة -> ه, ى -> ي) and matches the start of words ("jack" finds "Jacket").
const fold = (v) =>
  String(v ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const words = (q) => fold(q).split(" ").filter(Boolean).slice(0, 8);
const hasWord = (text, w) => (" " + text).includes(" " + w) || (w.length >= 3 && text.includes(w));

// How well a card matches the search (0 = not at all): the name counts
// most, then brand / category / department, then tags, descriptions,
// sizes and colors.
function searchScore(card, ws) {
  if (!ws.length) return 1;
  const p = card.product;
  const name = fold([p.title, ...card.variants.map((v) => v.name)].join(" "));
  const labels = fold([p.brand, p.department, p.category?.name, ...(p.rooms || [])].join(" "));
  const rest = fold([...card.variants.flatMap((v) => [...(v.tags || []), ...(v.style?.options || []).map((o) => o.value)]), p.summary, p.description].join(" "));
  let score = 0;
  for (const w of ws) {
    if (hasWord(name, w)) score += name.startsWith(w) ? 6 : 4;
    else if (hasWord(labels, w)) score += 3;
    else if (hasWord(rest, w)) score += 1;
    else return 0;
  }
  return score;
}

function listsOf(products, order) {
  const tally = (keyOf, base) => {
    const map = new Map();
    for (const p of products) {
      const key = keyOf(p);
      if (!key) continue;
      const g = map.get(key) || { ...base(p), count: 0, image: null, styles: new Set() };
      g.styles.add(p.style?.id || p.id);
      if (!g.image && p.images[0]) g.image = p.images[0];
      map.set(key, g);
    }
    return [...map.values()].map(({ styles, ...g }) => ({ ...g, count: styles.size }));
  };
  const byListOrder = (list) => (a, b) => (list.indexOf(a.name) + 1 || 999) - (list.indexOf(b.name) + 1 || 999) || b.count - a.count;
  return {
    categories: tally((p) => p.category?.id, (p) => ({ ...p.category })).sort((a, b) => b.count - a.count),
    departments: tally((p) => p.department, (p) => ({ id: p.department, name: p.department })).sort(byListOrder(order.departments)),
    brands: tally((p) => p.brand, (p) => ({ id: p.brand, name: p.brand })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
  };
}

const newestFirst = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));

// The store's frame: site settings, the category / department / brand
// lists, and the homepage's product rows (8 each) - not the whole catalog.
// The shop pages through products with publicProducts() instead.
export async function publicCatalog() {
  const { settings, products } = await loadPublic();
  const order = await listOrder(["departments", "brands", "rooms"]);
  const cards = toCards(products).sort(newestFirst);
  const site = publicSite(settings);
  const main = site.mainProductId ? products.find((p) => p.id === site.mainProductId) || null : null;
  return {
    site,
    ...listsOf(products, order),
    menu: buildMenu(cards, order, settings.menu),
    // the shop's room filters and "Shop by room" don't follow menu changes
    rooms: buildMenu(cards, order).filter((e) => e.type === "room"),
    main,
    home: {
      featured: cards.filter((c) => c.featured).slice(0, 8),
      new: cards.filter((c) => c.badges.includes("new")).slice(0, 8),
      sale: cards.filter((c) => c.onSale).slice(0, 8),
      all: cards.slice(0, 8),
    },
    total: cards.length,
  };
}

// What the Menu tab in Settings -> Website lists (works before publishing too).
export async function menuOptions() {
  const { products } = await loadProducts(await getSettings());
  return menuChoices(toCards(products).sort(newestFirst), await listOrder(["departments", "rooms"]));
}

const PAGE_MAX = 48;

// One page of the shop: filters, search, sort.
//   q, category, department, room, brand, sale, inStock, featured, new,
//   sort: relevance | new | asc | desc, page (1...), limit (<= 48)
// Also returns which categories still have something under the other
// filters, and which brands do in the chosen category (so the shop only
// offers useful filters), and the brands / departments / categories whose name matches the search.
export async function publicProducts(query = {}) {
  const { products } = await loadPublic();
  const ws = words(query.q);
  const yes = (v) => v === true || v === "1" || v === "true";
  const limit = Math.min(PAGE_MAX, Math.max(1, parseInt(query.limit, 10) || 24));
  const page = Math.max(1, parseInt(query.page, 10) || 1);

  const all = toCards(products);
  const base = all.filter((c) => {
    if (query.department && !c.variants.some((v) => v.department === query.department)) return false;
    if (query.room && !c.variants.some((v) => v.rooms.includes(query.room))) return false;
    if (yes(query.sale) && !c.onSale) return false;
    if (yes(query.inStock) && !c.inStock) return false;
    if (yes(query.featured) && !c.featured) return false;
    if (yes(query.new) && !c.badges.includes("new")) return false;
    return true;
  });
  const anyBrand = base.map((c) => ({ c, score: searchScore(c, ws) })).filter((x) => x.score > 0);
  const ofBrand = (x) => !query.brand || x.c.variants.some((v) => v.brand === query.brand);
  const ofCategory = (x) => !query.category || x.c.variants.some((v) => v.category?.id === query.category);
  const categoriesIn = (rows) => [...new Set(rows.flatMap((x) => x.c.variants.map((v) => v.category?.id).filter(Boolean)))];
  const scored = anyBrand.filter(ofBrand);
  const categoryIds = categoriesIn(scored);
  const allCategoryIds = categoriesIn(anyBrand); // whatever the brand
  const brandNames = [...new Set(anyBrand.filter(ofCategory).flatMap((x) => x.c.variants.map((v) => v.brand).filter(Boolean)))];
  const list = scored.filter(ofCategory);

  const sort = query.sort || (ws.length ? "relevance" : "new");
  if (sort === "asc") list.sort((a, b) => a.c.minPrice - b.c.minPrice);
  else if (sort === "desc") list.sort((a, b) => b.c.maxPrice - a.c.maxPrice);
  else if (sort === "relevance") list.sort((a, b) => b.score - a.score || newestFirst(a.c, b.c));
  else list.sort((a, b) => newestFirst(a.c, b.c));

  const total = list.length;
  const items = list.slice((page - 1) * limit, page * limit).map((x) => x.c);

  let matches = { categories: [], departments: [], brands: [] };
  if (ws.length) {
    const order = await listOrder(["departments", "brands"]);
    const lists = listsOf(products, order);
    const hit = (name) => ws.every((w) => hasWord(fold(name), w));
    matches = {
      categories: lists.categories.filter((x) => hit(x.name)).slice(0, 4),
      departments: lists.departments.filter((x) => hit(x.name)).slice(0, 4),
      brands: lists.brands.filter((x) => hit(x.name)).slice(0, 4),
    };
  }
  return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)), categoryIds, allCategoryIds, brandNames, matches };
}

// One product page: the product, the other sizes / colors of its style,
// and what to show under it.
export async function publicProductPage(id) {
  const { products } = await loadPublic();
  const product = products.find((p) => p.id === String(id));
  if (!product) throw new ServiceError(404, { error: "Not found" });
  const siblings = product.style ? products.filter((p) => p.style?.id === product.style.id) : [product];
  const cards = toCards(products);
  const own = product.style?.id || product.id;
  const relatedIds = new Set(product.related || []);
  let related = cards.filter((c) => c.key !== own && c.variants.some((v) => relatedIds.has(v.id)));
  const relatedLabel = related.length ? "Complete the look" : "You may also like";
  if (!related.length && product.category) related = cards.filter((c) => c.key !== own && c.product.category?.id === product.category.id);
  if (!related.length) related = cards.filter((c) => c.key !== own);
  return { product, siblings, related: related.sort(newestFirst).slice(0, 4), relatedLabel };
}

export async function publicSiteInfo() {
  return { site: publicSite(await publishedSettings()) };
}

function publicSite(s) {
  return {
    name: s.name || "Store",
    tagline: s.tagline,
    language: s.language,
    logo: s.logo,
    accent: s.accent,
    theme: s.theme,
    motion: s.motion,
    layout: s.layout === "auto" || !s.layout ? autoLayout() : s.layout,
    announcement: s.announcement,
    hero: s.hero,
    story: s.story,
    sections: withNewSections(s.sections?.length ? s.sections : DEFAULT_SECTIONS).map((x) => ({ type: x.type, title: x.title, visible: x.visible })),
    mainProductId: s.mainProductId || null,
    contact: s.contact,
    links: s.links,
    menu: { brands: s.menu?.brands !== false, sale: s.menu?.sale !== false },
    pages: s.pages.map((p) => ({ slug: p.slug, title: p.title, body: p.body, showInFooter: p.showInFooter })),
    checkout: s.checkout,
    offers: (s.offers || []).filter((o) => o.active).map((o) => ({ minTotal: o.minTotal, freeDelivery: o.freeDelivery, kind: o.kind, value: o.value })),
    seo: s.seo,
    edition: enabledModules(),
  };
}

// The look that suits the business: furniture gets the grand, slow
// showroom layout, clothing the lookbook. Everyone else gets classic.
function autoLayout() {
  const mods = enabledModules();
  if (mods.includes("furniture")) return "furniture";
  if (mods.includes("apparel")) return "clothing";
  return "classic";
}

// ---- Online orders ---------------------------------------------------------

// Open online orders (drafts from the store) for the dashboard's alerts and
// badges: how many are waiting, and the newest few.
export async function openOnlineOrders() {
  const [count, latest] = await Promise.all([
    Order.countDocuments({ source: "store", status: "draft" }),
    Order.find({ source: "store", status: "draft" }).sort({ createdAt: -1 }).limit(5).select("customerNameText total createdAt").lean(),
  ]);
  return { count, latest: latest.map((o) => ({ id: String(o._id), name: o.customerNameText, total: money(o.total), createdAt: o.createdAt })) };
}

const PHONE = /^[+\d][\d\s()-]{5,29}$/;

export async function placeOrder(input) {
  const settings = await publishedSettings();
  if (!settings.checkout.enabled) throw bad("Online orders are switched off - please contact the shop.");
  const c = input?.customer || {};
  const name = str(c.name, 80);
  const phone = str(c.phone, 30);
  const address = str(c.address, 300);
  const notes = str(c.notes, 600);
  if (input?.website) throw bad("Something went wrong - please try again."); // honeypot
  if (name.length < 2) throw bad("Please enter your name.");
  if (!PHONE.test(phone)) throw bad("Please enter a phone number we can call.");
  const items = (Array.isArray(input?.items) ? input.items : []).slice(0, 50);
  if (!items.length) throw bad("Your cart is empty.");

  const ctx = await context(settings);
  const lines = [];
  for (const it of items) {
    if (!isId(it.productId)) throw bad("A product in your cart no longer exists.");
    const qty = parseInt(it.quantity, 10);
    if (!(qty >= 1 && qty <= 99)) throw bad("Quantities must be between 1 and 99.");
    const p = await Product.findOne({ $and: [{ _id: it.productId }, visibleFilter(settings)] }).lean();
    if (!p) throw bad("A product in your cart is no longer available.");
    const pub = publicProduct(p, ctx);
    const left = available(p, ctx);
    if (!pub.madeToOrder && left < qty) throw bad(left > 0 ? `Only ${left} left of "${p.name}".` : `"${p.name}" is sold out.`);
    lines.push({ productId: p._id, quantity: qty, price: pub.price, stock: pub.madeToOrder ? null : p.quantity, name: p.name });
  }
  const held = lines.filter((l) => l.stock != null).map((l) => ({ id: String(l.productId), stock: l.stock, name: l.name }));
  for (const l of lines) {
    delete l.stock;
    delete l.name;
  }
  // Order offers ("orders from $100: free delivery / 10% off"): worked out
  // here from the store's own prices; the discount is spread over the items.
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const deal = applyOffers(settings.offers, subtotal, settings.checkout.deliveryFee || 0);
  if (deal.discount > 0) {
    let left = Math.round(deal.discount * 100);
    lines.forEach((l, i) => {
      const amount = Math.round(l.price * l.quantity * 100);
      const cut = i === lines.length - 1 ? Math.min(left, amount) : Math.min(left, amount, Math.round((deal.discount * 100 * amount) / Math.round(subtotal * 100)));
      l.discount = cut / 100;
      left -= cut;
    });
  }
  if (deal.fee > 0) lines.push({ isCustom: true, name: "Delivery", quantity: 1, price: deal.fee });

  let priced;
  try {
    // Prices come from the store (with its sales), never from the browser.
    priced = await priceOrderItems(lines, 0, { canOverridePricing: true, priceTier: 1 });
  } catch (err) {
    if (err instanceof PricingError) throw new ServiceError(err.status, { error: err.message });
    throw err;
  }
  const order = await Order.create({
    customer: null,
    customerNameText: name,
    source: "store",
    contactPhone: phone,
    contactAddress: address,
    deliveryAddress: address,
    notes: [`Online order · ${phone}`, address && `Address: ${address}`, notes && `Note: ${notes}`, deal.offer && `Offer: ${offerLabel(deal.offer)} (orders from $${deal.offer.minTotal})`].filter(Boolean).join("\n"),
    products: priced.enrichedProducts,
    total: priced.total,
    discountTotal: priced.discountTotal,
    taxRate: 0,
    taxAmount: 0,
    status: "draft",
    profit: priced.profit,
  });
  // Two buyers checking out the last piece at the same moment: whoever's
  // order made it go over gives way.
  if (held.length) {
    const now = await reservedStock();
    const over = held.find((h) => (now.get(h.id) || 0) > h.stock);
    if (over) {
      await Order.deleteOne({ _id: order._id });
      throw bad(`"${over.name}" just sold out - please update your cart.`);
    }
  }
  return { id: String(order._id), number: String(order._id).slice(-6).toUpperCase(), total: money(order.total) };
}
