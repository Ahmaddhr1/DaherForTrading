# Clients, packs and renewals

Every customer has their own Vercel project and database. What they get, and
until when, is set with environment variables. Nothing is stored in the app, so
you control it from Vercel (and keep the list of customers in your private client register spreadsheet, **not** in this repository).

## The packs

| Pack | What the customer gets | `INVENTO_PACK` |
|---|---|---|
| **Starter** | POS, inventory, customers and debts, suppliers, team permissions and change tracking. No online store. | `starter` |
| **Business** | Everything in Starter, plus the online store managed from Invento. | `business` (default) |

Add-ons (for example serial numbers for phone shops) are `INVENTO_MODULES=+serials`. An unset `INVENTO_PACK` means Business, so existing customers are not affected.

A Starter customer still sees **Settings → Website**, with a lock. It opens a card that says what Business adds and an "Upgrade to Business" button (set `INVENTO_SUPPORT_CONTACT` to a link, email address or phone number for that button and for the "Renew" button). Upgrading is a one-line change: set `INVENTO_PACK=business` and redeploy.

## The variables, per customer

| Variable | Example | What it does |
|---|---|---|
| `INVENTO_EDITION` | `clothing` | `base`, `clothing`, `electronics` or `furniture` |
| `INVENTO_PACK` | `starter` | `starter` or `business` (default) |
| `INVENTO_MODULES` | `+serials` | optional one-off add/remove, applied last |
| `INVENTO_PLAN_EXPIRES` | `2027-03-31` | the last paid day (until the end of that day, UTC). Leave it out and the plan never expires. |
| `INVENTO_GRACE_DAYS` | `7` | days after that date when everything still works, with a warning (default 7) |
| `INVENTO_PLAN_WARN_DAYS` | `14` | how many days before the end the reminder bar starts (default 14) |
| `INVENTO_SUPPORT_CONTACT` | `+961 70 000 000` | opened by the Upgrade and Renew buttons (link, email or phone) |

`node scripts/client-env.mjs --pack starter --edition clothing --expires 2027-03-31` prints the block to paste into Vercel.

## What happens around the renewal date

| When | What the customer sees |
|---|---|
| More than 14 days before | nothing |
| Last 14 days | an amber bar for the owner: "Your subscription ends on … (N days left). Contact us to renew." |
| Up to 7 days after the date | an orange bar for the owner: "Everything keeps working for N more days." |
| After the grace period | a red bar for everyone. **The app is read-only**: they can open, search, print and export everything, but every change is refused. Customers can still order from the online store, and the daily backup keeps running. |

Their data is never deleted. A mistyped date is ignored (it never locks anyone out).

## Renewing

1. Customer pays.
2. `node scripts/client-env.mjs --renew 2028-03-31`, then change `INVENTO_PLAN_EXPIRES` in that customer's Vercel project and **Redeploy**. The app is back to normal on that deploy.
3. Update the renewal date in your register.

## The register

Keep one row per customer in a private spreadsheet, outside this repository. Useful columns: client, pack, edition, monthly price, renewal date (the value of `INVENTO_PLAN_EXPIRES`), grace days, domain expiry, Vercel project, database name, whether `BACKUP_EMAIL_TO` is set, contact, notes. Never put passwords or connection strings in it.

To get the weekly list of who is ending soon or already read-only, save the sheet as CSV (columns `client`, `pack`, `expires`, optionally `grace_days` and `contact`) and run:

```
node scripts/clients-due.mjs path/to/clients.csv        # next 30 days
node scripts/clients-due.mjs path/to/clients.csv 45     # 45-day window
```

Customer files are ignored by git (`clients*.csv` in `.gitignore`), so a real list can't be committed by accident.
