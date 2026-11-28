// Online store: the shop's public website (the Invento-store app) reads the
// catalog from this deployment and sends its orders here as drafts.
// Everything about the site is controlled from Settings -> Website.
const store = {
  id: "store",
  name: "Online store",
  description: "A website for your customers: products, sales, photos, and online orders that arrive as drafts.",
  nav: [{ label: "Website", path: "/dashboard/settings/website", icon: "Globe", parent: "Settings" }],
};
export default store;
