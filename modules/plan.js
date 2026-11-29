// The subscription date. One environment variable controls it:
//
//   INVENTO_PLAN_EXPIRES   2027-01-31   the last day the plan is paid for (end of that day, UTC)
//   INVENTO_GRACE_DAYS     7            days after it that everything still works (default 7)
//   INVENTO_PLAN_WARN_DAYS 14           how many days before the end the banner starts (default 14)
//
// States: none (no date set - nothing ever locks), active, expiring (inside
// the warning window), grace (past the date but still working, with a
// warning) and expired (past the grace period: the app is read-only - it can
// still be opened and read, but changes are refused until the date is moved).
// A mistyped date counts as "none", so a typo never locks a customer out.
//
// No imports: it runs in middleware (Edge runtime) and in scripts.

const DAY = 24 * 60 * 60 * 1000;

export function parsePlanDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const end = Date.UTC(y, mo - 1, d, 23, 59, 59, 999);
  const check = new Date(end);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null; // e.g. 2027-02-30
  return end;
}

const days = (value, fallback, max = 90) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : fallback;
};

export function planStatus(env = process.env, now = Date.now()) {
  const endsAt = parsePlanDate(env.INVENTO_PLAN_EXPIRES);
  if (endsAt === null) return { state: "none" };
  const grace = days(env.INVENTO_GRACE_DAYS, 7);
  const warn = days(env.INVENTO_PLAN_WARN_DAYS, 14);
  const graceEndsAt = endsAt + grace * DAY;
  const date = new Date(endsAt).toISOString().slice(0, 10);
  if (now <= endsAt) {
    const daysLeft = Math.max(0, Math.ceil((endsAt - now) / DAY));
    return { state: daysLeft <= warn ? "expiring" : "active", date, daysLeft, grace };
  }
  if (now <= graceEndsAt) return { state: "grace", date, graceDaysLeft: Math.max(0, Math.ceil((graceEndsAt - now) / DAY)), grace };
  return { state: "expired", date, grace };
}

export const isReadOnly = (status) => status?.state === "expired";
