// How many units a NEW product (or each new size/colour variant) starts with.
// Stock comes from a supplier purchase or a stock adjustment so stock history
// adds up.
export const NEW_PRODUCT_START_STOCK = Number(process.env.NEW_PRODUCT_START_STOCK ?? 0);
