import { connectToDB } from "@/core/platform/connectDb";
import AppSettings from "@/core/settings/models/AppSettings";
import { NextResponse } from "next/server";
import { getUserFromCookie } from "@/core/platform/auth";
import { logActivity } from "@/core/audit/activityLog";
import { diffViews, snapshotChanges, extraChange, describeChanges } from "@/core/audit/audit";
import { requirePermission } from "@/core/platform/permissions";

// Business-wide settings (dollar->LL rate, default tax rate). Viewable (GET)
// by any logged-in admin - see middleware.js, which does not list this path
// as owner-only, since the exchange rate is day-to-day operational data
// rather than an admin/security setting. Editing (PUT) still needs the
// canManageSettings permission, same opt-in-extra-capability pattern as
// canManageDisbursements etc. (see core/platform/permissions.js).

async function getOrCreateSettings() {
  let settings = await AppSettings.findOne({ key: "app" });
  if (!settings) {
    settings = await AppSettings.create({ key: "app" });
  }
  return settings;
}

export async function GET() {
  await connectToDB();
  try {
    const settings = await getOrCreateSettings();
    return NextResponse.json(settings, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching settings", error: error.message },
      { status: 500 }
    );
  }
}

export async function PUT(req) {
  await connectToDB();
  const forbidden = await requirePermission(await getUserFromCookie(), "canManageSettings");
  if (forbidden) return forbidden;

  try {
    const { dollarRate, taxRate, expiryAlertDays, businessName, businessPhone, phoneCountryCode, maxCounterDiscount, maxCounterDiscountKind } = await req.json();

    if (dollarRate !== undefined && (typeof dollarRate !== "number" || isNaN(dollarRate) || dollarRate < 0)) {
      return NextResponse.json({ error: "Dollar rate must be a non-negative number" }, { status: 400 });
    }
    if (taxRate !== undefined && (typeof taxRate !== "number" || isNaN(taxRate) || taxRate < 0 || taxRate > 100)) {
      return NextResponse.json({ error: "Tax rate must be a number between 0 and 100" }, { status: 400 });
    }
    if (
      expiryAlertDays !== undefined &&
      (!Number.isInteger(expiryAlertDays) || expiryAlertDays < 1 || expiryAlertDays > 365)
    ) {
      return NextResponse.json({ error: "Expiry alert must be between 1 and 365 days" }, { status: 400 });
    }

    const limit = maxCounterDiscount === "" || maxCounterDiscount === null ? null : maxCounterDiscount === undefined ? undefined : Number(maxCounterDiscount);
    if (limit !== undefined && limit !== null && (!Number.isFinite(limit) || limit < 0)) {
      return NextResponse.json({ message: "The counter discount limit must be 0 or more (leave it empty for no limit)" }, { status: 400 });
    }
    if (limit != null && maxCounterDiscountKind !== "amount" && limit > 100) {
      return NextResponse.json({ message: "A percent limit can't be more than 100%" }, { status: 400 });
    }
    if (phoneCountryCode !== undefined && !/^\d{1,4}$/.test(String(phoneCountryCode).replace(/^\+/, ""))) {
      return NextResponse.json({ error: "Country code must be 1 to 4 digits, like 961" }, { status: 400 });
    }

    const settings = await getOrCreateSettings();
    const before = { dollarRate: settings.dollarRate, taxRate: settings.taxRate, expiryAlertDays: settings.expiryAlertDays, businessName: settings.businessName, businessPhone: settings.businessPhone, phoneCountryCode: settings.phoneCountryCode, maxCounterDiscount: settings.maxCounterDiscount, maxCounterDiscountKind: settings.maxCounterDiscountKind };
    if (dollarRate !== undefined) settings.dollarRate = dollarRate;
    if (taxRate !== undefined) settings.taxRate = taxRate;
    if (expiryAlertDays !== undefined) settings.expiryAlertDays = expiryAlertDays;
    if (typeof businessName === "string") settings.businessName = businessName.trim().slice(0, 80);
    if (typeof businessPhone === "string") settings.businessPhone = businessPhone.trim().slice(0, 30);
    if (phoneCountryCode !== undefined) settings.phoneCountryCode = String(phoneCountryCode).replace(/^\+/, "");
    if (limit !== undefined) settings.maxCounterDiscount = limit;
    if (maxCounterDiscountKind !== undefined) settings.maxCounterDiscountKind = maxCounterDiscountKind === "amount" ? "amount" : "percent";
    await settings.save();

    const changes = diffViews("Settings", before, settings.toObject());
    if (changes.length === 0) {
      return NextResponse.json(settings, { status: 200 });
    }

    await logActivity({
      admin: await getUserFromCookie(),
      action: "settings.update",
      entityLabel: "Business settings",
      changes,
      entityType: "Settings",
      entityId: settings._id,
      summary: `Updated business settings: ${describeChanges(changes)}`,
      metadata: { before, after: { dollarRate: settings.dollarRate, taxRate: settings.taxRate, expiryAlertDays: settings.expiryAlertDays } },
    });

    return NextResponse.json(settings, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { message: "Error updating settings", error: error.message },
      { status: 500 }
    );
  }
}
