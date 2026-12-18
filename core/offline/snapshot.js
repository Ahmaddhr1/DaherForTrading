// The offline copy: all products and customers saved on this device while
// online (IndexedDB), refreshed every few minutes, plus the first product
// photos saved quietly in the background. Read back by the Products page and
// the cart when the connection is gone.
import axios from "axios";
import { idbGet, idbSet, idbClear } from "./idb";
import { queryProducts, searchProducts, queryCustomers } from "./localQuery";

const REFRESH_MS = 10 * 60 * 1000;
const WARM_IMAGES = 200;
export const IMG_CACHE = "invento-img-v1";
export const IMG_CACHE_MAX = 500;
const IMG_PREF = "invento_offline_images"; // "0" = turned off

let refreshing = null;

export const imagesEnabled = () => {
  try { return localStorage.getItem(IMG_PREF) !== "0"; } catch { return true; }
};
export const setImagesEnabled = (on) => {
  try { localStorage.setItem(IMG_PREF, on ? "1" : "0"); } catch {}
};

export async function snapshotInfo() {
  const meta = await idbGet("meta");
  return meta || null; // { savedAt, products, customers }
}

// Saves a fresh copy if the last one is older than 10 minutes (or force).
export function refreshSnapshot({ force = false } = {}) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.resolve(false);
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const meta = await idbGet("meta");
      if (!force && meta && Date.now() - meta.savedAt < REFRESH_MS) return false;
      const [prod, cust] = await Promise.all([
        axios.get("/api/products/get", { params: { limit: 50000 } }),
        axios.get("/api/customers", { params: { limit: 50000, sort: "nameAsc" } }),
      ]);
      const products = prod.data.products || [];
      const customers = cust.data.customers || [];
      await idbSet("products", products);
      await idbSet("customers", customers);
      await idbSet("meta", { savedAt: Date.now(), products: products.length, customers: customers.length });
      warmImages(products).catch(() => {});
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

// Saves the photos of the first products so they show offline. Skipped on a
// mobile-data connection, with data saver on, or when the user turned it off.
async function warmImages(products) {
  if (!imagesEnabled() || typeof caches === "undefined") return;
  const conn = typeof navigator !== "undefined" ? navigator.connection : null;
  if (conn && (conn.saveData || conn.type === "cellular")) return;
  const cache = await caches.open(IMG_CACHE);
  const urls = products.slice(0, WARM_IMAGES).map((p) => p.img?.[0]).filter((u) => typeof u === "string" && /^https?:/.test(u));
  for (let i = 0; i < urls.length; i += 4) {
    await Promise.all(
      urls.slice(i, i + 4).map(async (u) => {
        try {
          if (await cache.match(u)) return;
          const res = await fetch(u, { mode: "no-cors" });
          if (res.ok || res.type === "opaque") await cache.put(u, res);
        } catch {}
      })
    );
  }
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - IMG_CACHE_MAX))) await cache.delete(k);
}

// Called when the server can't be reached; resolves to null if there's no
// saved copy yet (then the caller shows its normal error).
export async function offlineProducts(params) {
  const all = await idbGet("products");
  return all ? queryProducts(all, params) : null;
}
export async function offlineProductSearch(q, limit) {
  const all = await idbGet("products");
  return all ? searchProducts(all, q, limit) : null;
}
export async function offlineCustomers(params) {
  const all = await idbGet("customers");
  return all ? queryCustomers(all, params) : null;
}

// Logging out removes this device's copy (waiting drafts are kept).
export async function clearOfflineData() {
  await idbClear();
  try { localStorage.removeItem("invento_cart"); } catch {}
  try {
    if (typeof caches !== "undefined") for (const k of await caches.keys()) await caches.delete(k);
  } catch {}
}

export const isNetworkError = (err) => !err?.response;
