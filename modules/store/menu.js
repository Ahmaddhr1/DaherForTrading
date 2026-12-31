// The online store's menu, worked out from what the shop actually sells:
//   clothing    -> departments (Women / Men / Kids...), each with its categories
//   furniture   -> rooms (Bedroom, Living room...), each with its categories
//   other shops -> categories (Phones, Laptops...), each with its brands and models
// A shop that hasn't filled in departments or rooms on most of its products
// gets its categories instead, so nothing is missing from the menu.
const MAX_ENTRIES = 12;
const MAX_CATEGORIES = 12;
const MAX_BRANDS = 8;
const MAX_MODELS = 6;
const COVERAGE = 0.5; // at least half of the products must have the field

const orderBy = (list) => (a, b) => (list.indexOf(a.name) + 1 || 999) - (list.indexOf(b.name) + 1 || 999) || b.count - a.count || a.name.localeCompare(b.name);
const byCount = orderBy([]);

// Which values a card (one style or product) has: a sofa can be for the
// living room and the office.
const valuesOf = (card, keyOf) => [...new Set(card.variants.flatMap((v) => keyOf(v) || []).filter(Boolean))];

function group(cards, keyOf, nameOf = (k) => k) {
  const map = new Map();
  for (const c of cards) {
    for (const key of valuesOf(c, keyOf)) {
      const g = map.get(key) || { id: key, name: nameOf(key, c), cards: [] };
      g.cards.push(c);
      map.set(key, g);
    }
  }
  return [...map.values()].map((g) => ({ ...g, count: g.cards.length }));
}

const categoryKey = (v) => v.category?.id;
const categoryName = (key, card) => card.variants.find((v) => v.category?.id === key)?.category.name || "";
const covers = (cards, keyOf) => cards.length > 0 && cards.filter((c) => valuesOf(c, keyOf).length).length >= cards.length * COVERAGE;

// What opens under one menu entry.
function entry(type, g) {
  const plain = ({ id, name, count }) => ({ id, name, count });
  return {
    type,
    id: g.id,
    name: g.name,
    count: g.count,
    image: g.cards.map((c) => c.product.images[0]).find(Boolean) || null,
    sale: g.cards.some((c) => c.onSale),
    categories: type === "category" ? [] : group(g.cards, categoryKey, categoryName).filter((x) => x.name).sort(byCount).slice(0, MAX_CATEGORIES).map(plain),
    brands: group(g.cards, (v) => v.brand).sort(byCount).slice(0, MAX_BRANDS).map(plain),
    models: g.cards.slice(0, MAX_MODELS).map((c) => ({ id: c.product.id, title: c.product.title })),
  };
}

// cards: newest first (see toCards in ./service.js).
const make = (cards, type, keyOf, list, nameOf) => group(cards, keyOf, nameOf).filter((g) => g.name).sort(orderBy(list || [])).map((g) => entry(type, g));

const SOURCES = {
  departments: (cards, order) => make(cards, "department", (v) => v.department, order.departments),
  rooms: (cards, order) => make(cards, "room", (v) => v.rooms, order.rooms),
  categories: (cards) => make(cards, "category", categoryKey, [], categoryName),
};

function automatic(cards, order) {
  let partial = null;
  for (const [source, keyOf] of [
    ["departments", (v) => v.department],
    ["rooms", (v) => v.rooms],
  ]) {
    const entries = SOURCES[source](cards, order);
    if (entries.length < 2) continue;
    if (covers(cards, keyOf)) return entries;
    partial ||= entries;
  }
  const categories = SOURCES.categories(cards, order);
  // no categories either: departments on some products still beat an empty menu
  return categories.length ? categories : partial || [];
}

export const menuKey = (e) => `${e.type}:${e.id}`;

// Every entry each choice of "Menu is based on" gives (Settings -> Website -> Menu).
export function menuChoices(cards, order = {}) {
  const plainList = (list) => list.map((e) => ({ key: menuKey(e), name: e.name, count: e.count }));
  return { auto: plainList(automatic(cards, order)), ...Object.fromEntries(Object.entries(SOURCES).map(([k, f]) => [k, plainList(f(cards, order))])) };
}

// The menu the store shows. Without changes by the owner it's the automatic
// one. `custom` = { source, items: [{ key, label, url, hidden }] }: the
// owner's order, names, hidden entries and own links; anything the shop
// starts selling later is added at the end by itself.
export function buildMenu(cards, order = {}, custom = null) {
  const chosen = SOURCES[custom?.source]?.(cards, order);
  const entries = chosen?.length ? chosen : automatic(cards, order);
  const items = custom?.items || [];
  if (!items.length) return entries.slice(0, MAX_ENTRIES);
  const byKey = new Map(entries.map((e) => [menuKey(e), e]));
  const out = [];
  for (const [i, it] of items.entries()) {
    if (it.url) {
      if (!it.hidden) out.push({ type: "link", id: String(i), name: it.label, label: it.label, url: it.url, count: 0, image: null, sale: false, categories: [], brands: [], models: [] });
      continue;
    }
    const e = byKey.get(it.key);
    byKey.delete(it.key);
    if (e && !it.hidden) out.push(it.label ? { ...e, label: it.label } : e);
  }
  return [...out, ...byKey.values()].slice(0, MAX_ENTRIES);
}
