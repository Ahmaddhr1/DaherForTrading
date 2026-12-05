// How many units a NEW product (or each new size/colour variant) starts with.
// TEMPORARY: 100 for now. The normal rule is 0 - stock then comes from a supplier
// purchase or a stock adjustment so stock history adds up. Set this back to 0 to
// restore that.
export const NEW_PRODUCT_START_STOCK = Number(process.env.NEW_PRODUCT_START_STOCK ?? 100);
