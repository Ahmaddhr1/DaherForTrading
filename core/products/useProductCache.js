"use client";
// The products an order / purchase form has met so far - picked in the
// search box, scanned, or already on the form - instead of loading the
// whole catalog. `get(id)` reads the latest copy straight away (no waiting
// for a re-render), so a pick can fill its price in the same click.
import { useCallback, useMemo, useRef, useState } from "react";
import axios from "axios";

export function useProductCache() {
  const ref = useRef(new Map());
  const [version, setVersion] = useState(0);
  const add = useCallback((list) => {
    let n = 0;
    for (const p of [].concat(list || [])) {
      if (p?._id) {
        ref.current.set(String(p._id), p);
        n++;
      }
    }
    if (n) setVersion((v) => v + 1);
  }, []);
  const get = useCallback((id) => (id ? ref.current.get(String(id)) : undefined), []);
  // params: { q } | { ids } | { group } | { barcode }
  const load = useCallback(
    async (params) => {
      const { data } = await axios.get("/api/products/search", { params });
      add(data.products);
      return data.products || [];
    },
    [add]
  );
  // Bring in a style's other sizes/colors (for the size/color buttons).
  const loadStyle = useCallback(
    async (product) => {
      const group = product?.extra?.variant?.group;
      if (group) await load({ group: String(group) }).catch(() => {});
    },
    [load]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => [...ref.current.values()], [version]);
  return { get, add, load, loadStyle, list };
}
