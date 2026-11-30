// Backups contain everything, including returns and add-on data, and a
// restore brings it all back.
import { describe, it, expect, afterEach } from "vitest";
import { call, loginAs } from "./helpers";
import { makeProduct, makeCustomer } from "./fixtures";
import { generateBackupPayload } from "@/core/platform/backup";
import { POST as restore } from "@/app/api/settings/restore/route";
import { POST as createOrder } from "@/app/api/orders/[id]/route";
import { POST as createReturn } from "@/app/api/orders/[id]/returns/route";
import { POST as createStyle } from "@/app/api/modules/styles/route";
import { POST as addUnits } from "@/app/api/modules/serials/route";
import Return from "@/core/orders/models/Return";
import ProductGroup from "@/modules/variants/models/ProductGroup";
import SerialUnit from "@/modules/serials/models/SerialUnit";
import Admin from "@/core/platform/models/Admin";

afterEach(() => {
  delete process.env.INVENTO_EDITION;
});

describe("backup and restore", () => {
  it("include returns, styles, option lists and serial units", async () => {
    process.env.INVENTO_EDITION = "electronics";
    loginAs("owner");
    const p = await makeProduct({ quantity: 5 });
    const c = await makeCustomer();
    const o = (await call(createOrder, { params: { id: c._id }, body: { products: [{ productId: p._id, price: 10, quantity: 2 }] } })).body.order;
    await call(createReturn, { params: { id: o._id }, body: { items: [{ productId: p._id, quantity: 1 }], restocked: true } });
    await call(createStyle, { body: { name: "Backup Phone", price: 100, initialPrice: 50, options: [{ list: "storage", values: ["128GB"] }], variants: {} } });
    await call(addUnits, { body: { productId: p._id, serials: "BK-1" } });

    const { json } = await generateBackupPayload();
    const backup = JSON.parse(json);
    for (const key of ["returns", "recurringDisbursements", "optionlists", "productgroups", "serialunits"]) expect(Array.isArray(backup.collections[key])).toBe(true);
    expect(Array.isArray(backup.collections.admins)).toBe(true);
    expect(backup.collections.activitylogs).toBeUndefined();

    const counts = { r: await Return.countDocuments(), g: await ProductGroup.countDocuments(), s: await SerialUnit.countDocuments() };
    await Return.deleteMany({});
    await ProductGroup.deleteMany({});
    await SerialUnit.deleteMany({});
    const res = await call(restore, { body: backup });
    expect(res.status).toBeLessThan(300);
    expect({ r: await Return.countDocuments(), g: await ProductGroup.countDocuments(), s: await SerialUnit.countDocuments() }).toEqual(counts);
    const unit = await SerialUnit.findOne({ serial: "BK-1" });
    expect(unit.product.constructor.name).toBe("ObjectId"); // types restored, not strings
  });

  it("logins are backed up (as hashes) and a lost database gets them back", async () => {
    loginAs("owner");
    await Admin.deleteMany({});
    await Admin.create({ adminname: "boss", password: "$2a$10$ownerhashownerhashownerhashownerhashownerhashowner", role: "owner", email: "boss@shop.test" });
    await Admin.create({ adminname: "sara", password: "$2a$10$emphashemphashemphashemphashemphashemphashemphash", role: "employee", permissions: { canCreateOrders: true, canViewStats: true } });

    const { json } = await generateBackupPayload();
    const backup = JSON.parse(json);
    expect(backup.collections.admins.map((a) => a.adminname).sort()).toEqual(["boss", "sara"]);
    expect(backup.collections.admins.every((a) => String(a.password).startsWith("$2a$"))).toBe(true); // hashes only
    expect(json).not.toContain("otpHash");

    // the database is lost completely: nobody can log in any more
    await Admin.deleteMany({});
    const res = await call(restore, { body: backup });
    expect(res.status).toBeLessThan(300);
    expect(res.body.summary.admins).toBe(2);
    const sara = await Admin.findOne({ adminname: "sara" }).lean();
    expect(sara.role).toBe("employee");
    expect(sara.permissions.canCreateOrders).toBe(true);
    expect(sara.permissions.canViewStats).toBe(true);
    expect(sara.password).toBe("$2a$10$emphashemphashemphashemphashemphashemphashemphash");
    expect((await Admin.findOne({ adminname: "boss" }).lean()).email).toBe("boss@shop.test");
  });

  it("a normal restore never overwrites a login that already exists", async () => {
    loginAs("owner");
    await Admin.deleteMany({});
    await Admin.create({ adminname: "boss", password: "$2a$10$oldhasholdhasholdhasholdhasholdhasholdhasholdhasholdh", role: "owner" });
    await Admin.create({ adminname: "tony", password: "$2a$10$tonyhashtonyhashtonyhashtonyhashtonyhashtonyhashtony", role: "employee" });
    const backup = JSON.parse((await generateBackupPayload()).json);

    // after the backup: the owner changed their password, tony was deactivated, and a new employee was hired
    await Admin.updateOne({ adminname: "boss" }, { password: "$2a$10$newhashnewhashnewhashnewhashnewhashnewhashnewhashnewh" });
    await Admin.updateOne({ adminname: "tony" }, { active: false });
    await Admin.create({ adminname: "new-hire", password: "$2a$10$hirehashhirehashhirehashhirehashhirehashhirehashhire", role: "employee" });
    // and one account was deleted
    await Admin.deleteOne({ adminname: "tony" });
    await Admin.create({ adminname: "tony", password: "$2a$10$changedchangedchangedchangedchangedchangedchangedchange", role: "employee", active: false });

    const res = await call(restore, { body: backup });
    expect(res.status).toBeLessThan(300);
    expect(res.body.summary.admins).toBe(0); // everyone in the backup already exists
    expect((await Admin.findOne({ adminname: "boss" }).lean()).password).toContain("newhash"); // not reverted
    expect((await Admin.findOne({ adminname: "tony" }).lean()).active).toBe(false); // not reactivated
    expect(await Admin.findOne({ adminname: "new-hire" })).not.toBeNull(); // not removed
  });
});

describe("backup email", () => {
  it("is branded like the other emails and summarises what is inside", async () => {
    const { buildBackupEmail } = await import("@/core/platform/mailer");
    const e = buildBackupEmail({
      filename: "invento-backup-2026-11-30.json",
      jsonContent: "x".repeat(2 * 1048576),
      generatedAt: "2026-11-30T03:00:04.000Z",
      counts: { customers: 16, orders: 1261, admins: 3, unknownThing: 9 },
      shopName: "Maison <Lune>",
      hasLogo: true,
    });
    expect(e.subject).toBe("Invento backup - 30 November 2026");
    expect(e.html).toContain("#0B0B35"); // same dark header as the login-code email
    expect(e.html).toContain("cid:inventologo");
    expect(e.html).toContain("2.0 MB");
    expect(e.html).toContain("1,261");
    expect(e.html).toContain("Staff accounts");
    expect(e.html).not.toContain("unknownThing");
    expect(e.html).toContain("Maison &lt;Lune&gt;"); // escaped
    expect(e.text).toContain("Orders: 1,261");
    expect(e.text).toContain("Import Backup");
  });
});
