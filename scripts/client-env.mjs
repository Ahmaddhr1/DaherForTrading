#!/usr/bin/env node
// Prints the Vercel environment variables for one customer, so a deployment is
// set up the same way every time and a renewal is one line.
//
//   node scripts/client-env.mjs --pack starter --edition clothing --expires 2027-01-31
//   node scripts/client-env.mjs --pack business --edition electronics --expires 2027-06-30 --grace 14 --modules +serials
//   node scripts/client-env.mjs --renew 2028-01-31        # just the line to change for a renewal
//
// Options: --pack starter|business (default business) · --edition base|clothing|electronics|furniture (default base)
//          --expires YYYY-MM-DD · --grace days (default 7) · --warn days (default 14)
//          --modules "+serials,-expiry" · --contact "https://… | name@mail.com | +961…"
import { PACKS, PACK_KEYS, EDITION_KEYS } from "../modules/packs.js";
import { parsePlanDate, planStatus } from "../modules/plan.js";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const fail = (msg) => {
  console.error(`Error: ${msg}`);
  process.exit(1);
};

const renew = opt("renew");
if (renew !== undefined) {
  if (parsePlanDate(renew) === null) fail(`"${renew}" is not a valid date (use YYYY-MM-DD)`);
  console.log(`INVENTO_PLAN_EXPIRES=${renew}`);
  console.log("\nChange that one variable in Vercel -> Settings -> Environment Variables, then Redeploy.");
  process.exit(0);
}

const pack = (opt("pack") || "business").toLowerCase();
const edition = (opt("edition") || "base").toLowerCase();
const expires = opt("expires");
if (!PACK_KEYS.includes(pack)) fail(`unknown pack "${pack}" (use ${PACK_KEYS.join(" or ")})`);
if (!EDITION_KEYS.includes(edition)) fail(`unknown edition "${edition}" (use ${EDITION_KEYS.join(", ")})`);
if (expires !== undefined && parsePlanDate(expires) === null) fail(`"${expires}" is not a valid date (use YYYY-MM-DD)`);

const lines = [`INVENTO_EDITION=${edition}`, `INVENTO_PACK=${pack}`];
if (opt("modules")) lines.push(`INVENTO_MODULES=${opt("modules")}`);
if (expires) lines.push(`INVENTO_PLAN_EXPIRES=${expires}`);
if (opt("grace")) lines.push(`INVENTO_GRACE_DAYS=${opt("grace")}`);
if (opt("warn")) lines.push(`INVENTO_PLAN_WARN_DAYS=${opt("warn")}`);
if (opt("contact")) lines.push(`INVENTO_SUPPORT_CONTACT=${opt("contact")}`);

console.log(lines.join("\n"));
console.log(`\n${PACKS[pack].name} pack, ${edition} edition. ${PACKS[pack].summary}`);
if (expires) {
  const s = planStatus({ INVENTO_PLAN_EXPIRES: expires, INVENTO_GRACE_DAYS: opt("grace"), INVENTO_PLAN_WARN_DAYS: opt("warn") });
  if (s.state === "expired" || s.state === "grace") console.log(`Warning: ${expires} is already in the past (${s.state}) - the app would show a renewal notice${s.state === "expired" ? " and be read-only" : ""} right away.`);
}
console.log("Also needed on every deployment: JWT_SECRET, DATABASE_CONNECTION (and the usual ones). Set the variables in Vercel -> Settings -> Environment Variables, then Redeploy.");
