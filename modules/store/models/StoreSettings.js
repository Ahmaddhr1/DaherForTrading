import mongoose from "mongoose";

// One document: everything the online store shows, edited in Settings ->
// Website. The store reads it through /api/public/store.
const linkSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["instagram", "facebook", "tiktok", "whatsapp", "phone", "email", "map", "website", "page"], default: "website" },
    label: { type: String, trim: true, maxlength: 60 },
    url: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false }
);

const saleSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 60 },
    target: { type: String, enum: ["all", "category", "products"], default: "products" },
    ids: { type: [String], default: [] }, // category or product ids
    kind: { type: String, enum: ["percent", "amount"], default: "percent" },
    value: { type: Number, min: 0, default: 10 },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    active: { type: Boolean, default: true },
  },
  { _id: true }
);

// "Orders from $X get ..." - see modules/store/offers.js
const offerSchema = new mongoose.Schema(
  {
    minTotal: { type: Number, min: 0, default: 0 },
    freeDelivery: { type: Boolean, default: false },
    kind: { type: String, enum: ["none", "percent", "amount"], default: "none" },
    value: { type: Number, min: 0, default: 0 },
    active: { type: Boolean, default: true },
  },
  { _id: true }
);

const pageSchema = new mongoose.Schema(
  {
    slug: { type: String, trim: true, lowercase: true, maxlength: 60 },
    title: { type: String, trim: true, maxlength: 80 },
    body: { type: String, maxlength: 20000 },
    showInFooter: { type: Boolean, default: true },
  },
  { _id: false }
);

// The store's menu as the owner arranged it - see buildMenu in modules/store/menu.js
const menuItemSchema = new mongoose.Schema(
  {
    key: { type: String, maxlength: 200 }, // "department:Women", "category:<id>", or "link"
    label: { type: String, trim: true, maxlength: 40, default: "" },
    url: { type: String, trim: true, maxlength: 500, default: "" }, // own links only
    hidden: { type: Boolean, default: false },
  },
  { _id: false }
);

const sectionSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["hero", "departments", "categories", "brands", "featured", "new", "sale", "all", "story"] },
    title: { type: String, trim: true, maxlength: 80 },
    visible: { type: Boolean, default: true },
  },
  { _id: false }
);

const storeSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "store", unique: true },
    published: { type: Boolean, default: false },
    storeUrl: { type: String, trim: true, maxlength: 300, default: "" },
    language: { type: String, enum: ["en", "ar"], default: "en" },
    // Branding
    name: { type: String, trim: true, maxlength: 60, default: "" },
    tagline: { type: String, trim: true, maxlength: 140, default: "" },
    logo: { type: String, default: "" },
    accent: { type: String, default: "#D97757" },
    theme: { type: String, enum: ["ivory", "stone", "night"], default: "ivory" },
    motion: { type: String, enum: ["full", "subtle", "off"], default: "full" },
    // Page layouts and animations: "auto" follows the edition.
    layout: { type: String, enum: ["auto", "classic", "furniture", "clothing"], default: "auto" },
    // Homepage
    announcement: { type: String, trim: true, maxlength: 160, default: "" },
    hero: {
      title: { type: String, trim: true, maxlength: 120, default: "" },
      subtitle: { type: String, trim: true, maxlength: 280, default: "" },
      image: { type: String, default: "" },
      ctaText: { type: String, trim: true, maxlength: 40, default: "" },
      ctaLink: { type: String, trim: true, maxlength: 300, default: "" },
    },
    story: {
      title: { type: String, trim: true, maxlength: 120, default: "" },
      body: { type: String, maxlength: 2000, default: "" },
      image: { type: String, default: "" },
    },
    sections: { type: [sectionSchema], default: undefined },
    // Menu: automatic until the owner changes it
    menu: {
      source: { type: String, enum: ["auto", "departments", "rooms", "categories"], default: "auto" },
      brands: { type: Boolean, default: true },
      sale: { type: Boolean, default: true },
      items: { type: [menuItemSchema], default: [] },
    },
    // Products
    featuredIds: { type: [String], default: [] },
    mainProductId: { type: String, default: "" },
    hiddenIds: { type: [String], default: [] },
    newIds: { type: [String], default: [] },
    newDays: { type: Number, default: 14, min: 0, max: 365 },
    hideOutOfStock: { type: Boolean, default: false },
    showStockLeft: { type: Boolean, default: true },
    badges: {
      new: { type: Boolean, default: true },
      sale: { type: Boolean, default: true },
      lowStock: { type: Boolean, default: true },
      madeToOrder: { type: Boolean, default: true },
    },
    sales: { type: [saleSchema], default: [] },
    offers: { type: [offerSchema], default: [] },
    // Contact & footer
    contact: {
      phone: { type: String, trim: true, maxlength: 40, default: "" },
      whatsapp: { type: String, trim: true, maxlength: 40, default: "" },
      email: { type: String, trim: true, maxlength: 120, default: "" },
      address: { type: String, trim: true, maxlength: 300, default: "" },
      hours: { type: String, trim: true, maxlength: 200, default: "" },
    },
    links: { type: [linkSchema], default: [] },
    pages: { type: [pageSchema], default: [] },
    // Checkout
    checkout: {
      enabled: { type: Boolean, default: true },
      note: { type: String, trim: true, maxlength: 300, default: "" },
      deliveryFee: { type: Number, min: 0, default: 0 },
    },
    // New-order alerts (never sent to the store): email the owners (and any
    // extra addresses) the moment an online order arrives.
    notify: {
      email: { type: Boolean, default: true },
      emails: { type: [String], default: [] },
    },
    seo: {
      title: { type: String, trim: true, maxlength: 80, default: "" },
      description: { type: String, trim: true, maxlength: 200, default: "" },
      image: { type: String, default: "" },
    },
  },
  { timestamps: true }
);

export default mongoose.models.StoreSettings || mongoose.model("StoreSettings", storeSettingsSchema);
