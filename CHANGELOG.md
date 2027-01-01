# Changelog

## 2027-01-01

- **Brands in every edition**: base Invento now has the catalog module too: the Brands page under Categories, and brand, descriptions, tags, old price and up to 8 photos on products. `INVENTO_MODULES=-catalog` turns it off for one customer.

## 2026-11-29

- The client list is no longer kept in the repository: `docs/clients.csv` is removed, `scripts/clients-due.mjs` takes the path to a private CSV, and `clients*.csv` is git-ignored.

### Backups
- **Logins are now in the backup**: admin accounts (name, e-mail, role, permissions, active flag and the password *hash*, never a plain password). A backup restored into an empty database brings the owner and employees back. A restore only **adds missing accounts**; it never overwrites or removes an existing one, so it can't undo a newer password change or lock the owner out. The login rate-limit state and the activity log are still not backed up. Because the file now holds password hashes, send it only to an inbox the owner controls (`BACKUP_EMAIL_TO`).

### Packs and renewals
- **Packs**: `INVENTO_PACK=starter|business` (default business). Starter is the customer's edition without the online store. `INVENTO_MODULES` still applies last.
- **Upgrade prompt**: on Starter, Settings -> Website stays in the menu with a lock and opens a card explaining what Business adds, with an Upgrade button (`INVENTO_SUPPORT_CONTACT`). The store API answers 402.
- **Renewal date from the environment**: `INVENTO_PLAN_EXPIRES=YYYY-MM-DD` (+ `INVENTO_GRACE_DAYS`, `INVENTO_PLAN_WARN_DAYS`). An amber bar in the last 14 days, an orange one during the 7 grace days, and after that the app is read-only (changes answer 402; the store keeps taking orders, backups keep running, no data is deleted). Settings shows the pack and date.
- **Client register**: `docs/CLIENTS.md`, `scripts/client-env.mjs` (prints a customer's variables, or the one line for a renewal) and `scripts/clients-due.mjs` (who is ending or read-only).

## 2026-11-28

### Online store
- **Every product picker searches the server**: Quick Sale (grid of best sellers, then matches 300 ms after typing, per category; barcodes and IMEIs looked up directly; a style's sizes load when opened), Settings -> Website (main, featured, hidden, new and sale products), "Goes well with" on the product form, the customer and supplier product breakdowns, and the supplier price trends report. No screen loads the whole catalog to pick a product any more.
- **Labels for styles**: every new size/color gets its own barcode automatically (or the one typed in); after creating a style, "Print labels for all"; the labels page takes a count per product (one each, as many as in stock, or any number) and direct thermal printing follows those counts; recording a supplier purchase offers a label for each piece that came in; older styles can "Give them barcodes" in one click.
- **No typed-in stock**: product and style forms no longer have a quantity field, and the API ignores one. New products and sizes/colors start at 0; stock comes from supplier purchases, orders and returns, and corrections go through Stock adjustments (recorded).
- **Orders page** says when online orders are waiting in Drafts (the number on the Orders tab counts them).
- **Product pickers search the server**: on new orders, order editing and supplier purchases the product field is a searchable select - it searches name, brand and barcode on the server (300 ms after typing stops), shows photo, price, stock and held units, and opens on the best sellers. The forms no longer download the whole catalog; scanning and the size/color buttons fetch what they need.
- **Departments and brands** (clothing): browsable like categories in the store (tabs, homepage sections, menu, footer, product links) and as filters on the Products list; the store's category counts are per style.
- **Shop pages and search**: `GET /api/public/store/products` returns one page at a time (filters, sort) and searches names, brands, categories, departments, tags, descriptions and sizes/colors (accents and Arabic letter forms forgiven), with brand/department/category suggestions; `GET /api/public/store/products/:id` serves a product page. The catalog no longer carries every product - just the frame and the homepage rows.
- **Held stock in the app**: products promised to online orders show "N held online" on the products list, the product page and Quick Sale; Quick Sale and new/edited orders warn before selling a held piece.
- **New online order alerts**: an email to every owner (plus extra addresses, Settings -> Website -> Checkout) with the items, total and a link to the order; inside Invento a pop-up with a chime, an optional phone/computer notification, and a count on Orders and Drafts.
- **Stock is held for online orders**: a draft from the store reserves its items, so the last piece can't be sold online twice. Finalizing takes the stock for real; deleting the draft frees it.
- **Order page**: every item, totals, the buyer's phone and address, **WhatsApp** (opens with the items and total ready to send) and **Call**; delivery can be planned while the order is still a draft; labeled buttons on phones.
- **Finalize without a customer**: choose "Use <name and phone from the order>" (links or creates the customer), pick a customer, or a paid walk-in sale.
- **View order** in the order lists; **Country calling code** in Settings (for WhatsApp links).
- Photos are shrunk before upload (longest side 1600 px, WebP), so pages and the store load fast.
- **Settings -> Website**: full control of the shop's online store: publish/unpublish, store address, language (English/Arabic), name, logo, accent color, theme and motion; announcement bar; hero photo, title and button; main product; "our story"; homepage sections and their order; featured, hidden and "new" products (new by age or by hand); hide out-of-stock; sales with start/end dates (whole store, category or products, percent or amount); badges; contact details, social links and footer pages; checkout on/off, delivery fee and note; search and sharing.
- **Online orders** arrive as drafts marked "Online order" with the customer's phone and address, at the store's prices (sales and delivery fee included). Finalize them for a customer, or **as a walk-in sale (paid)**.
- **Invento Store** (separate repository): the storefront itself, deployed on its own and linked with `INVENTO_URL`.

### Editions & add-ons
- **Module system**: one codebase, an edition per deployment via `INVENTO_EDITION` (`base`, `clothing`, `electronics`, `furniture`) and optional `INVENTO_MODULES` (`+serials,-expiry`). Settings shows the edition and its add-ons. Rules in `ARCHITECTURE.md`.
- **Rich catalog**: up to 8 photos per product (reorder, first is the cover), brand, short and full description, tags.
- **Styles (variants)**: one style generates every size/color/finish combination as its own product with its own stock, barcode and price; stock grid (sizes x colors); add a size or color later; edit shared details once for all variants; photos per color.
- **Product options**: sizes, colors with swatches, fabrics, finishes, storage, brands, departments, spec templates... managed in Settings -> Product options and addable inline from the product/style form. Used values can only be hidden.
- **Orders**: on a variant line, tap the size/color buttons (out-of-stock ones are struck through) - also on order edit and supplier purchases.
- **Clothing**: size sets (letters, shoes, kids), department, season, fit, material, care instructions, size guide table.
- **Electronics**: model number, condition grades, warranty months, spec sheets with templates (phone, laptop, TV, accessory); **serial / IMEI tracking** per unit (record on the product, assign on the order, never more than the line quantity), warranty lookup by serial, returned/defective units.
- **Furniture**: dimensions (W x D x H, cm/in), weight, materials, room, style, assembly, boxes per item, made-to-order and lead time, warranty, care; fabric and finish swatches.
- **Expiry is now an add-on**: on in base Invento, off in the clothing, electronics and furniture editions.

- **Sizes report** (Dashboard -> Sizes report): units sold, revenue, stock left and sell-through per size / color / fabric across every style, returns subtracted; a style's grid switches between Stock and Sold (last 90 days).
- **Complete the look**: pick products that go well together (shown on the product page, ready for the store).
- **Old price**: an optional "was" price, crossed out on labels.
- **Serials with purchases**: scan the serial / IMEI numbers while recording a supplier purchase; they're checked before anything is saved and kept with the supplier and the delivery.
- **Furniture documents**: upload assembly / care PDFs per product.

### Quick Sale (walk-in)
- **Quick Sale** (sidebar, and Orders on phones): sell without choosing a customer; the sale is saved as paid. Product grid with photos, search, category filter, barcode scan (Enter), and IMEI scan with the serials add-on (the unit is linked to the sale). Styles open a size/color/fabric picker. Retail prices; editable only with "Override pricing". Optional customer name for the receipt.
- Walk-in sales count as cash on the **Daily Closing** ("of which walk-in sales"); returning a walk-in sale refunds cash instead of a debt.

### Consistency check (all features)
- **Deleting never erases history**: customers with sales/payments, suppliers with purchases, and products/styles with sales, purchases or serial numbers can't be deleted (also in bulk delete). Deleting a category keeps its products (they just lose the category).
- **Stock always adds up**: changing the stock number on the product form is recorded as a stock correction; moving a product to another category updates both categories.
- **Serial / IMEI units follow the order**: deleting an order or lowering a line puts its units back in stock; a return marks the units that came back (you pick them when there's a choice).
- **Walk-in sales** show the typed name or "Walk-in customer" everywhere (receipt, invoice, returns, stock ledger, shared invoice) and count in employee performance.
- **Backups** now include returns, recurring expenses, styles, option lists and serial units, and restore them.
- Activity log labels for the new actions; a malformed link shows "not found" instead of an error.
- Tests: stock = opening + purchases - sales + returns + adjustments, and debt = orders - payments - returns, after a mixed scenario across every screen.

### Deliveries
- Schedule a delivery on the order: day, time window and address (furniture, appliances, any big order). New **Deliveries** page (Orders -> Deliveries): the next two weeks by day, overdue ones first.

### Printing
- Barcode labels for **thermal label printers**: 40x30, 50x30, 50x25, 58x40 mm or a custom size, one label per page (A4 sheets still available). The choice is remembered.
- **Print directly** to label printers (TSPL for Xprinter/TSC/Gprinter, ZPL for Zebra) - no print window. Receipt and label printers are remembered separately.
- **Invento Print Helper** (`print-helper/`, downloadable from the printer menu): a small Windows program that prints receipts and labels through the printer's own Windows driver - fixes "Windows is using this printer's driver" without Zadig. Nothing to install besides unzipping and double-clicking.

## 2026-11-23

### Structure & quality
- **Tests and CI**: integration tests for the core money and stock flows (orders, payments, purchases, returns, permissions, daily closing) against a real throwaway MongoDB; GitHub Actions runs lint, tests and a production build on every pull request.
- **Restructure**: `lib/` and `models/` moved into `core/<domain>/`; creating orders, returns, supplier purchases and daily closing now live in core services with thin API routes. Rules documented in `ARCHITECTURE.md` and enforced by ESLint.

### Arabic & formatting
- Confirmation pop-ups show Arabic buttons in Arabic mode; "Expenses" translated on Daily Closing.
- Daily Closing amounts use thousands separators ($12,480.50).

### Orders & delivery
- Optional delivery on orders: delivery status (preparing, out for delivery, delivered, returned/failed) and delivery person, separate from payment status; delivery filter and badges on the orders list; delivery person on the thermal receipt; new `canManageDeliveries` permission.

### Business identity
- Business name and phone in Settings, shown on receipts, statements, closing reports and shared pages; fixed "Powered by Invento" footer.

## 2026-11-22

### Printing & documents
- Customer and company statements print on **A4** from a print page (Back / Print, choose any printer), with the same layout as the PDF; a **PDF view** to share or download. Buttons that printed the raw web page were removed.
- Thermal receipt columns tidied (product, qty, price, discount, total).
- **Direct printing** to USB (WebUSB) and Bluetooth/COM (Web Serial) receipt printers, with a printer list.

### Customers, companies & orders
- Notes on customers and orders.
- Company statement groups purchases into orders with their products underneath; **Orders / Products** views.
- **Read-only view pages** for customers, companies and products; editing moved to `.../edit`, gated by the matching edit permission. Product cost/profit only shown to owners or users with stats access.
- WhatsApp links add the **961** country code to local numbers.

### Products & stock
- **Expiry date** per product with its own alert window (default from Settings), and **expiry by batch** per purchase (earliest expiry sold first); Expiry Alerts card on the dashboard.
- **Barcodes**: barcode field, scan-to-add on orders, printable labels, a unique EAN-13 generator, and a phone-friendly Barcode Labels page.

### Reports
- **Daily closing**: money in and out for the day and what should be in the drawer, printable and shareable on WhatsApp.

### Deployment
- `vercel.json` skips deployments of the `claude/*` working branches, so only `main` uses the daily deploy quota.
