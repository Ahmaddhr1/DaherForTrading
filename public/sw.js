/* Invento offline support: keeps the app files, visited pages, a few data
   lookups and product photos so the Products page and the cart still open with
   no connection. Anything that changes data (POST/PUT/DELETE) is never touched
   here - the app queues those itself (core/offline/queue.js). */
const V = "v1";
const STATIC = `invento-static-${V}`;
const PAGES = `invento-pages-${V}`;
const API = `invento-api-${V}`;
const IMG = "invento-img-v1"; // same name as core/offline/snapshot.js
const IMG_MAX = 500;

// Small lookups the screens need to draw themselves; products and customers
// come from the app's own offline copy instead.
const API_CACHEABLE = ["/api/admin/me", "/api/categories", "/api/settings/business", "/api/modules/lists"];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) {
        if (k.startsWith("invento-") && ![STATIC, PAGES, API, IMG].includes(k)) await caches.delete(k);
      }
      await self.clients.claim();
    })()
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(k);
}

// `copy` must be cloned by the caller BEFORE the response is handed to the
// page (a body can't be cloned once it has started to be read).
async function put(cacheName, req, copy, max) {
  if (!copy || copy.redirected || !(copy.ok || copy.type === "opaque")) return;
  const cache = await caches.open(cacheName);
  await cache.put(req, copy);
  if (max) trim(cacheName, max);
}

// Network first; when it fails, the last saved copy.
async function networkFirst(req, cacheName, { fallbackUrl } = {}) {
  try {
    const res = await fetch(req);
    put(cacheName, req, res.clone());
    return res;
  } catch (err) {
    const cache = await caches.open(cacheName);
    const hit = (await cache.match(req, { ignoreVary: true })) || (fallbackUrl && (await cache.match(fallbackUrl, { ignoreVary: true })));
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req, cacheName, max) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  put(cacheName, req, res.clone(), max);
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Logging out wipes what this device saved (the page also clears its own data).
  if (url.origin === self.location.origin && url.pathname === "/api/admin/logout") {
    event.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith("invento-")) await caches.delete(k); })());
    return;
  }

  if (req.method !== "GET") return;

  // Product photos (hosted on another domain): saved when first shown.
  if (req.destination === "image" && url.origin !== self.location.origin) {
    event.respondWith(cacheFirst(req, IMG, IMG_MAX).catch(() => Response.error()));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(req, STATIC, 600));
    return;
  }
  if (url.pathname.startsWith("/_next/image")) {
    event.respondWith(networkFirst(req, STATIC).catch(() => Response.error()));
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    if (API_CACHEABLE.some((p) => url.pathname === p || url.pathname.startsWith(p + "/"))) {
      event.respondWith(networkFirst(req, API));
    }
    return;
  }

  // Pages: the HTML of a visited page and the data Next fetches when moving
  // between pages. First visit must be online; after that they open offline.
  const wantsHtml = req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");
  const isRsc = req.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
  if (wantsHtml || isRsc) {
    event.respondWith(networkFirst(req, PAGES, { fallbackUrl: "/dashboard/products" }));
  }
});
