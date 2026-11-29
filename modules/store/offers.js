// Order offers: rewards for reaching an order total, set by the owner in
// Website -> Sales & badges ("Orders from $100: free delivery",
// "Orders from $200: 10% off"). The storefront shows the same math, but the
// order total that counts is always the one worked out here, on the server.

// The discount an offer gives on a subtotal (never more than the subtotal).
export function offerDiscount(offer, subtotal) {
  if (!offer || !(subtotal > 0)) return 0;
  const v = Number(offer.value) || 0;
  const d = offer.kind === "percent" ? (subtotal * v) / 100 : offer.kind === "amount" ? v : 0;
  return Math.round(Math.max(0, Math.min(d, subtotal)) * 100) / 100;
}

// The best running offer for this subtotal - the one that saves the customer
// the most (free delivery counts as the delivery fee). Returns
// { offer, discount, fee, next } where `next` is the closest offer not
// reached yet, so the store can say "add $18 more for free delivery".
export function applyOffers(offers, subtotal, deliveryFee = 0) {
  const list = (offers || []).filter((o) => o && o.active !== false).sort((a, b) => a.minTotal - b.minTotal);
  let best = null, bestSave = 0;
  for (const o of list) {
    if (subtotal < o.minTotal) continue;
    const save = offerDiscount(o, subtotal) + (o.freeDelivery ? deliveryFee : 0);
    if (save > bestSave || (save === bestSave && best && o.minTotal > best.minTotal)) { best = o; bestSave = save; }
  }
  const discount = offerDiscount(best, subtotal);
  const fee = best?.freeDelivery ? 0 : deliveryFee;
  const next = list.find((o) => o.minTotal > subtotal && (offerDiscount(o, o.minTotal) > discount || (o.freeDelivery && fee > 0))) || null;
  return { offer: best, discount, fee, next };
}

// "Free delivery", "10% off", "$20 off + free delivery"
export function offerLabel(o) {
  if (!o) return "";
  const parts = [];
  if (o.kind === "percent" && o.value > 0) parts.push(`${o.value}% off`);
  if (o.kind === "amount" && o.value > 0) parts.push(`$${o.value} off`);
  if (o.freeDelivery) parts.push(parts.length ? "free delivery" : "Free delivery");
  return parts.join(" + ");
}
