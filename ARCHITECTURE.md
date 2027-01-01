# Invento architecture

One codebase serves every edition (Invento, Invento Clothing, Invento
Electronics, Invento Furniture...). The base product lives in `core/`; each
edition's extra features will live in self-contained add-on **modules** that
are switched on per deployment. Every customer has their own deployment and
database.

```
core/                    the base product - never knows add-ons exist
  platform/              db connection, login/session/OTP, permissions, mail, backups, uploads, app providers
    models/              Admin, LoginAttempt
  shared/                small helpers used everywhere: dates, currency, i18n/, WhatsApp, business name, cn(), ServiceError
  audit/                 activity log + change diffs            models/ActivityLog
  printing/              thermal / USB / Bluetooth / print-helper printing (receipt + label channels), TSPL/ZPL labels, PDFs, statements
  orders/                pricing, order numbers, cart, delivery, orderService, returnService
    models/              Order, Return
  payments/              recordPayment (the one place money paid is recorded)
    models/              Payment, SupplierPayment
  products/              price tiers, barcodes, expiry batches   models/Product, Category, StockAdjustment
  customers/             overdue customers                       models/Customer
  suppliers/             purchaseService                         models/Company, Purchase
  expenses/              recurring expenses (+ scheduler)        models/Disbursement, RecurringDisbursement
  reports/               dailyClosing, profit margins, supplier price trends, employee performance
  settings/              models/AppSettings
modules/                 add-ons, switched on per deployment (see "Editions and add-on modules")
  registry.js            every module + every edition; resolveModules(edition, overrides)
  config.js / server.js  what this deployment runs (env vars), product-data validation, requireModule() 404 guard
  ModulesProvider.jsx    useModules() / useModule(id) in client components
  fields.js              field types modules can add to products
  ui/                    shared add-on UI: product fields, photo gallery, option lists, Settings pages
  lists/                 option lists (sizes, colors, brands...)      models/OptionList
  variants/              styles: every size x color as its own product   models/ProductGroup
  serials/               serial / IMEI per unit + warranty             models/SerialUnit
  catalog/ apparel/ electronics/ furniture/ expiry/   manifests (fields, lists, nav)
app/                     Next.js routes and pages only - thin
  api/...                check login + permission, read the request, call a core service, return the response
  dashboard/...          pages
components/              shared UI (components/ui = the design system)
print-helper/            the Invento Print Helper for Windows (zipped into public/downloads by scripts/build-print-helper.py)
tests/                   integration tests against a real throwaway MongoDB (see tests/README.md)
```

## Rules

1. **Business rules live in `core/<domain>/` services, not in routes.**
   A route does four things: connect, check permission, call the service,
   respond. Services never import `next/server`; for an expected failure they
   `throw new ServiceError(status, { message })` and the route answers with
   `respondError(error, fallback)`. Already done for: creating orders
   (`orders/orderService`), returns (`orders/returnService`), supplier purchases
   (`suppliers/purchaseService`), daily closing (`reports/dailyClosing`) and
   payments (`payments/recordPayment`). Other routes move over as they're touched.
2. **One place per rule.** Order money math is only in `orders/orderPricing`;
   every payment goes through `payments/recordPayment`; debts are only changed by
   services.
3. **`core/` never imports `modules/` or `app/`.** Modules build on core;
   core only offers one generic slot (`Product.extra`, validated by
   `modules/config.js`), so a disabled or broken module can't break the base
   product. Modules never import `app/` either.
4. **Imports use the domain path** (`@/core/orders/orderService`). The old
   `@/lib/*` and `@/models/*` paths are gone.
5. **Every change comes with tests.** Core money/stock flows are covered in
   `tests/`; new services and modules add their own.

Rules 3 and 4 and "services don't import next/server" are enforced by ESLint
(`eslint.config.mjs`). CI (`.github/workflows/ci.yml`) runs lint, the tests and
a production build on every pull request; don't merge a red PR.

## Where things go

| You're adding... | Put it in |
|---|---|
| a rule about orders, stock, debts, payments | the matching `core/<domain>/` service (+ a test) |
| a new database model for the base product | `core/<domain>/models/` |
| a helper used by several domains | `core/shared/` |
| something only one edition needs (sizes/colors, IMEI, installments...) | a module in `modules/<name>/` (manifest + optional service/models/ui), registered in `modules/registry.js` |
| an API endpoint | `app/api/...` - thin, calling a service |
| a page | `app/dashboard/...`, using `components/` |

## Editions and add-on modules

One codebase, one Vercel project (and database) per customer. Each project
picks its edition with environment variables:

| Variable | Values | Effect |
|---|---|---|
| `INVENTO_EDITION` | `base` (default), `clothing`, `electronics`, `furniture` | turns on that edition's modules |
| `INVENTO_MODULES` | e.g. `+serials,-expiry` | adds/removes single modules on top |

| Edition | Modules |
|---|---|
| base | expiry, catalog |
| clothing | catalog, variants, apparel |
| electronics | catalog, variants, electronics, serials |
| furniture | catalog, variants, furniture |

Every edition also has `store` (the online shop), which stays off until it's
published in Settings -> Website.

Change a variable in Vercel -> Redeploy. A switched-off module disappears from
menus, forms and pages, and its API answers 404; its data stays in the
database, so switching it back on brings everything back.

### Packs and renewals (`modules/packs.js`, `modules/plan.js`)

What a customer pays for is a **pack**: a preset of module overrides on top of
their edition. Three more variables describe a deployment (full guide, the
client register and the scripts: `docs/CLIENTS.md`):

| Variable | Values | Effect |
|---|---|---|
| `INVENTO_PACK` | `starter`, `business` (default) | Starter = the edition without the online store; Business = everything |
| `INVENTO_PLAN_EXPIRES` | `2027-03-31` | last paid day (end of that day, UTC). Unset = never expires; a mistyped date is ignored |
| `INVENTO_GRACE_DAYS` / `INVENTO_PLAN_WARN_DAYS` | `7` / `14` | days of grace after the date, and the reminder window before it |
| `INVENTO_SUPPORT_CONTACT` | link, email or phone | behind the Upgrade and Renew buttons |

`INVENTO_MODULES` is applied after the pack, so a one-off `+store` still wins.

- A module the pack switches off stays visible: a lock in the menu and an
  upgrade card on its page (`modules/ui/UpgradeCard.jsx`); its API answers 402
  (`requireModule`) instead of 404.
- The renewal date drives a bar on every dashboard page (`PlanBanner`:
  reminder, then grace) and Settings -> Edition shows the pack and date.
- After the grace period the app is **read-only**: `middleware.js` answers 402
  `plan_expired` to every write under `/api`, except login/logout, `/api/public/`
  (customers can still order from the store) and `/api/cron/` (backups). Reading,
  printing and exporting keep working, and no data is deleted. Moving the date
  (Vercel -> Redeploy) restores everything.

A module is a folder in `modules/<id>/` with a `manifest.js`:

- `fields` - extra product fields (stored in `Product.extra.<id>`, validated by `cleanFieldValue`)
- `lists` - option lists it needs, seeded once with defaults (`kind: "variant" | "field" | "template"`)
- `nav` - pages it adds under a core tab (e.g. Products)
- `requires` - other modules it needs

Option lists are managed in two places that write to the same list:
Settings -> Product options, and "+ Add new" right inside the product/style
form. Values used by products can be hidden but not deleted.

Variants are ordinary products (`extra.variant = { group, options }`), so
orders, returns, purchases, barcodes, labels and reports need no changes.

## Online store (`modules/store`)

The storefront is a separate repository (Invento-store) with no database. It
reads `GET /api/public/store` (published settings + visible catalog; never
costs, hidden products or unpublished stores) and posts checkouts to
`POST /api/public/store/orders`. If `STORE_KEY` is set, both need the header
`x-store-key` with the same value.

- Settings live in one `StoreSettings` document, edited in Settings -> Website
  (`PUT /api/modules/store`, needs canManageSettings).
- The menu is built from the products (`modules/store/menu.js`) and stays
  automatic until the owner changes it in Settings -> Website -> Menu
  (`menu.items` empty = automatic).
- Store prices come from `storePrice()` (best active sale); the browser's
  prices are ignored.
- An online order is saved as a **draft** with `source: "store"`,
  `customerNameText`, `contactPhone`, `contactAddress`. Nothing moves until
  it's finalized: for a customer as usual, or as a walk-in sale
  (`PUT /api/orders/:id/finalize` with `{ asWalkIn: true }`), which marks it
  paid and is counted in the daily closing by `walkInPaidAt`.

Held stock: `core/orders/heldStock.js` sums the items of store drafts. The
store treats them as sold; the product endpoints add `held` so the dashboard
can show and warn. New orders: the order route emails the owners after the
response (`after()`, `modules/store/notify.js`; set `APP_URL` if the link in
the email should point somewhere other than the request's address), and the
dashboard polls `/api/modules/store/new-orders` every 30 s for the pop-up
and badges.
