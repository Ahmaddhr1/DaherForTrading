// Answers the Products page and the cart's customer search from the offline
// copy, in the same shape the server answers, so the screens don't change.
// Pure functions: no browser APIs, so they're easy to test.

const norm = (v) => String(v ?? "").toLowerCase();

function categoryId(p) {
  const c = p?.category;
  return c && typeof c === "object" ? String(c._id || "") : String(c || "");
}

// Same rules as GET /api/products/get: name contains the search (or exact
// barcode), any of the chosen categories, department and brand.
export function filterProducts(all, { search = "", category = "", department = "", brand = "" } = {}) {
  const q = norm(search).trim();
  const cats = String(category || "").split(",").filter(Boolean);
  return all.filter((p) => {
    if (q && !(norm(p.name).includes(q) || String(p.barcode || "").trim() === q)) return false;
    if (cats.length && !cats.includes(categoryId(p))) return false;
    if (department && p.extra?.apparel?.department !== department) return false;
    if (brand && p.extra?.catalog?.brand !== brand) return false;
    return true;
  });
}

export function queryProducts(all, params = {}) {
  const page = parseInt(params.page) || 1;
  const limit = parseInt(params.limit) || 20;
  const matches = filterProducts(all, params);
  let cost = 0, selling = 0, units = 0, low = 0, out = 0;
  for (const p of matches) {
    const qty = Number(p.quantity) || 0;
    cost += qty * (Number(p.initialPrice) || 0);
    selling += qty * (Number(p.price) || 0);
    units += qty;
    if (qty === 0) out++;
    else if (qty > 0 && qty <= (Number(p.lowStockThreshold) || (p.lowStockThreshold === 0 ? 0 : 5))) low++;
  }
  return {
    products: matches.slice((page - 1) * limit, page * limit),
    total: matches.length,
    page,
    totalPages: Math.ceil(matches.length / limit),
    summary: {
      stockValueCost: cost,
      stockValueSelling: selling,
      potentialProfit: selling - cost,
      totalUnits: units,
      lowStockCount: low,
      outOfStockCount: out,
    },
    offline: true,
  };
}

// Suggestions under the search box ({ products: [...] }).
export function searchProducts(all, q, limit = 6) {
  return { products: filterProducts(all, { search: q }).slice(0, limit), offline: true };
}

export function queryCustomers(all, { search = "", limit = 8 } = {}) {
  const q = norm(search).trim();
  const list = all.filter((c) => !q || norm(c.fullName).includes(q));
  return { customers: list.slice(0, limit), total: list.length, offline: true };
}
