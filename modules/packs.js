// Packs: the plans a customer can be on. A pack is a named preset of module
// overrides on top of the customer's edition, so a deployment is described by
// three plain environment variables:
//
//   INVENTO_EDITION   base | clothing | electronics | furniture   (what the business sells)
//   INVENTO_PACK      starter | business                          (what they pay for; default business)
//   INVENTO_MODULES   +serials,-expiry                            (optional one-off add/remove, applied last)
//
// No imports on purpose: scripts/client-env.mjs reads this file directly.

export const PACKS = {
  starter: {
    name: "Starter",
    // Everything the edition has except the online store.
    overrides: "-store",
    summary: "POS, inventory, customers and debts, suppliers, team permissions and change tracking.",
  },
  business: {
    name: "Business",
    overrides: "",
    summary: "Everything in Starter, plus your own online store managed from Invento.",
  },
};

export const DEFAULT_PACK = "business";
export const PACK_KEYS = Object.keys(PACKS);
// Must match the keys of EDITIONS in registry.js (a test checks it).
export const EDITION_KEYS = ["base", "clothing", "electronics", "furniture"];

export function normalizePack(value) {
  const key = String(value || "").trim().toLowerCase();
  return PACKS[key] ? key : DEFAULT_PACK;
}

// The "-module" tokens a pack applies, as a list of module ids.
export function packRemovedModules(pack) {
  return PACKS[normalizePack(pack)].overrides
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t.startsWith("-"))
    .map((t) => t.slice(1));
}

// Pack overrides first, the deployment's own INVENTO_MODULES last, so a
// one-off "+store" on a Starter customer still wins.
export function combineOverrides(pack, extra = "") {
  return [PACKS[normalizePack(pack)].overrides, extra].filter((s) => String(s || "").trim()).join(",");
}
