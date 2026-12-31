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
export function buildMenu(cards, order = {}) {
  const make = (type, keyOf, list, nameOf) => group(cards, keyOf, nameOf).filter((g) => g.name).sort(orderBy(list || [])).slice(0, MAX_ENTRIES).map((g) => entry(type, g));
  let partial = null;
  for (const [type, keyOf, list] of [
    ["department", (v) => v.department, order.departments],
    ["room", (v) => v.rooms, order.rooms],
  ]) {
    const entries = make(type, keyOf, list);
    if (entries.length < 2) continue;
    if (covers(cards, keyOf)) return entries;
    partial ||= entries;
  }
  const categories = make("category", categoryKey, [], categoryName);
  // no categories either: departments on some products still beat an empty menu
  return categories.length ? categories : partial || [];
}
