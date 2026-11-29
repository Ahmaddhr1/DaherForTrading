// The most an employee may take off a Quick Sale (Settings -> Business ->
// Max counter discount). Infinity = no limit. Shared by the till and the
// server (core/orders/walkInSale.js), which has the final word.
export function counterDiscountLimit(settings, saleAmount) {
  const v = settings?.maxCounterDiscount;
  if (v === null || v === undefined || v === "") return Infinity;
  return settings.maxCounterDiscountKind === "amount" ? Number(v) : Math.round(saleAmount * Number(v)) / 100;
}
