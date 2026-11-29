#!/usr/bin/env node
// Reads your client register (a CSV kept OUTSIDE this repository) and lists
// whose subscription is ending or has ended, so renewals are chased before the
// app goes read-only.
//
//   node scripts/clients-due.mjs ~/private/clients.csv          # next 30 days
//   node scripts/clients-due.mjs ~/private/clients.csv 45
//
// The CSV is plain (no commas inside a field) with at least the columns
// client, pack and expires (YYYY-MM-DD); optional: grace_days, contact.
// Export it from the spreadsheet (File -> Save as CSV).
import { readFileSync } from "node:fs";
import { planStatus } from "../modules/plan.js";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/clients-due.mjs <your-clients.csv> [days]   (keep the real customer list outside the repository)");
  process.exit(1);
}
const within = Number.parseInt(process.argv[3] || "30", 10);
const [head, ...rows] = readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
const cols = head.split(",").map((c) => c.trim());
const idx = (name) => cols.indexOf(name);
const need = ["client", "pack", "expires"];
for (const n of need) if (idx(n) < 0) { console.error(`Error: the CSV needs a "${n}" column`); process.exit(1); }

const out = [];
for (const line of rows) {
  const f = line.split(",").map((c) => c.trim());
  const client = f[idx("client")], pack = f[idx("pack")], expires = f[idx("expires")];
  const grace = idx("grace_days") >= 0 ? f[idx("grace_days")] : "";
  const s = planStatus({ INVENTO_PLAN_EXPIRES: expires, INVENTO_GRACE_DAYS: grace || undefined, INVENTO_PLAN_WARN_DAYS: String(within) });
  const phone = idx("contact") >= 0 ? f[idx("contact")] : "";
  if (s.state === "none") out.push([0, `?   ${client} (${pack}): no valid date "${expires}" - fix it in the register`]);
  else if (s.state === "expired") out.push([1, `END ${client} (${pack}): ended ${s.date}, READ-ONLY now. ${phone}`]);
  else if (s.state === "grace") out.push([2, `OVR ${client} (${pack}): ended ${s.date}, ${s.graceDaysLeft} grace day(s) left. ${phone}`]);
  else if (s.state === "expiring") out.push([3, `DUE ${client} (${pack}): ends ${s.date} in ${s.daysLeft} day(s). ${phone}`]);
}
out.sort((a, b) => a[0] - b[0]);
console.log(out.length ? out.map((o) => o[1]).join("\n") : `Nobody is due in the next ${within} days.`);
