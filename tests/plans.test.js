// Packs and the subscription date: which modules each pack runs, the upgrade
// lock, the renewal states, and the read-only mode once a plan has ended.
import { describe, it, expect, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { EDITIONS } from "@/modules/registry";
import { PACK_KEYS, EDITION_KEYS, normalizePack, combineOverrides } from "@/modules/packs";
import { parsePlanDate, planStatus } from "@/modules/plan";
import { contactHref } from "@/modules/contact";
import { enabledModules, lockedModules, planInfo } from "@/modules/config";
import { requireModule } from "@/modules/server";
import { middleware } from "@/middleware";

const KEYS = ["INVENTO_EDITION", "INVENTO_PACK", "INVENTO_MODULES", "INVENTO_PLAN_EXPIRES", "INVENTO_GRACE_DAYS", "INVENTO_PLAN_WARN_DAYS", "INVENTO_SUPPORT_CONTACT"];
afterEach(() => KEYS.forEach((k) => delete process.env[k]));

const DAY = 86400000;
const at = (ymd, hours = 12) => Date.parse(`${ymd}T${String(hours).padStart(2, "0")}:00:00Z`);

describe("packs", () => {
  it("keeps the script's edition list in step with the registry", () => {
    expect([...EDITION_KEYS].sort()).toEqual(Object.keys(EDITIONS).sort());
    expect(PACK_KEYS).toEqual(["starter", "business"]);
  });

  it("an unset or unknown pack is Business, so existing customers are untouched", () => {
    expect(normalizePack(undefined)).toBe("business");
    expect(normalizePack("gold")).toBe("business");
    process.env.INVENTO_EDITION = "clothing";
    expect(enabledModules()).toEqual(["catalog", "variants", "apparel", "store"]);
    expect(lockedModules()).toEqual([]);
  });

  it("Starter is the edition without the online store, and the store shows as locked", () => {
    process.env.INVENTO_EDITION = "electronics";
    process.env.INVENTO_PACK = "starter";
    expect(enabledModules()).toEqual(["catalog", "variants", "electronics", "serials"]);
    expect(lockedModules()).toEqual(["store"]);
    expect(planInfo()).toMatchObject({ pack: "starter", packName: "Starter", locked: ["store"] });
  });

  it("INVENTO_MODULES is applied after the pack, so a one-off +store wins", () => {
    process.env.INVENTO_PACK = "starter";
    process.env.INVENTO_MODULES = "+store,+serials";
    expect(enabledModules()).toContain("store");
    expect(enabledModules()).toContain("serials");
    expect(lockedModules()).toEqual([]);
    expect(combineOverrides("starter", "")).toBe("-store");
  });

  it("a locked module answers 402 (upgrade), a module not in the edition still 404", async () => {
    process.env.INVENTO_PACK = "starter";
    expect((await requireModule("store")).status).toBe(402);
    expect((await requireModule("serials")).status).toBe(404);
    process.env.INVENTO_PACK = "business";
    expect(requireModule("store")).toBeNull();
  });

  it("turns the support contact into a link", () => {
    expect(contactHref("https://example.com/renew")).toBe("https://example.com/renew");
    expect(contactHref("me@example.com")).toBe("mailto:me@example.com");
    expect(contactHref("+961 70 000 000")).toBe("tel:+96170000000");
    expect(contactHref("")).toBe("");
  });
});

describe("renewal date", () => {
  it("only accepts real YYYY-MM-DD dates", () => {
    expect(parsePlanDate("2027-01-31")).toBe(Date.UTC(2027, 0, 31, 23, 59, 59, 999));
    for (const bad of ["", undefined, "31/01/2027", "2027-1-5", "2027-02-30", "soon"]) expect(parsePlanDate(bad)).toBeNull();
  });

  it("no date, or a mistyped one, never locks anyone out", () => {
    expect(planStatus({}, at("2030-01-01")).state).toBe("none");
    expect(planStatus({ INVENTO_PLAN_EXPIRES: "next friday" }, at("2030-01-01")).state).toBe("none");
  });

  it("goes active -> expiring -> grace -> expired around the date", () => {
    const env = { INVENTO_PLAN_EXPIRES: "2027-01-31" };
    expect(planStatus(env, at("2026-12-01")).state).toBe("active");
    const soon = planStatus(env, at("2027-01-20"));
    expect(soon).toMatchObject({ state: "expiring", date: "2027-01-31" });
    expect(soon.daysLeft).toBe(12);
    expect(planStatus(env, at("2027-01-31", 22)).state).toBe("expiring"); // the last day still counts
    const grace = planStatus(env, at("2027-02-03"));
    expect(grace.state).toBe("grace");
    expect(grace.graceDaysLeft).toBe(5);
    expect(planStatus(env, at("2027-02-10")).state).toBe("expired");
  });

  it("the grace and warning windows come from the environment", () => {
    const env = { INVENTO_PLAN_EXPIRES: "2027-01-31", INVENTO_GRACE_DAYS: "0", INVENTO_PLAN_WARN_DAYS: "3" };
    expect(planStatus(env, at("2027-01-20")).state).toBe("active");
    expect(planStatus(env, at("2027-01-29")).state).toBe("expiring");
    expect(planStatus(env, at("2027-02-01")).state).toBe("expired");
    expect(planStatus({ ...env, INVENTO_GRACE_DAYS: "30" }, at("2027-02-20")).state).toBe("grace");
  });
});

describe("read-only mode after the plan ends", () => {
  const post = (path, method = "POST") => middleware(new NextRequest(`http://localhost${path}`, { method }));
  const ended = () => {
    process.env.INVENTO_PLAN_EXPIRES = new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10);
    process.env.INVENTO_GRACE_DAYS = "7";
  };

  it("refuses writes with 402 and an explanation", async () => {
    ended();
    for (const [path, method] of [["/api/orders", "POST"], ["/api/products/123", "PUT"], ["/api/customers/1", "DELETE"], ["/api/settings/business", "PATCH"]]) {
      const res = await post(path, method);
      expect(res.status, `${method} ${path}`).toBe(402);
      expect((await res.json()).code).toBe("plan_expired");
    }
  });

  it("keeps login, the public store and cron working, and never blocks reading", async () => {
    ended();
    for (const path of ["/api/admin/login", "/api/admin/logout", "/api/public/store/orders", "/api/cron/backup"]) {
      expect((await post(path)).status, path).not.toBe(402);
    }
    expect((await post("/api/orders", "GET")).status).not.toBe(402); // GET still goes on to the normal checks (401 without a session)
  });

  it("changes nothing while the plan is active, in grace, or has no date", async () => {
    expect((await post("/api/orders")).status).not.toBe(402);
    process.env.INVENTO_PLAN_EXPIRES = new Date(Date.now() + 40 * DAY).toISOString().slice(0, 10);
    expect((await post("/api/orders")).status).not.toBe(402);
    process.env.INVENTO_PLAN_EXPIRES = new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10);
    expect((await post("/api/orders")).status).not.toBe(402); // inside the 7-day grace
  });
});
