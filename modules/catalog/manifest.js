// Rich catalog: brand, short and full description, tags, and up to 8 photos.
// Shared by every new edition and later by the online store.
const catalog = {
  id: "catalog",
  name: "Rich catalog",
  description: "Brand, short and full description, tags and up to 8 photos per product.",
  maxPhotos: 8,
  section: "Catalog",
  nav: [{ label: "Brands", path: "/dashboard/brands", icon: "Tag", after: "Categories" }],
  fields: [
    { key: "brand", label: "Brand", type: "select", list: "brands" },
    { key: "summary", label: "Short description", type: "text", max: 160, hint: "One line shown under the name (max 160 characters)" },
    { key: "description", label: "Full description", type: "textarea", max: 4000 },
    { key: "tags", label: "Tags", type: "tags", hint: "Words customers search for, e.g. summer, gift, best seller" },
    { key: "related", label: "Goes well with (complete the look)", type: "products", max: 12, hint: "Products to suggest together - shown on the product page and later in the online store" },
    { key: "compareAtPrice", label: "Old price (shown crossed out)", type: "number", min: 0, max: 10000000, step: "0.01", hint: "Optional - on labels the old price is crossed out next to the current price" },
  ],
  lists: [{ key: "brands", name: "Brands", values: [] }],
};
export default catalog;
