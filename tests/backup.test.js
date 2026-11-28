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
    expect(backup.collections.admins).toBeUndefined();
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
});
