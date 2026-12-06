import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDB } from "@/core/platform/connectDb";
import { getUserFromCookie } from "@/core/platform/auth";
import { applyAllUnallocatedPayments } from "@/core/payments/applyPayments";
import { logActivity } from "@/core/audit/activityLog";
import { extraChange } from "@/core/audit/audit";
import Customer from "@/core/customers/models/Customers";
import Order from "@/core/orders/models/Orders";
import Product from "@/core/products/models/Products";
import Category from "@/core/products/models/Category";
import Company from "@/core/suppliers/models/Company";
import Purchase from "@/core/suppliers/models/Purchase";
import Payment from "@/core/payments/models/Payment";
import SupplierPayment from "@/core/payments/models/SupplierPayment";
import Disbursement from "@/core/expenses/models/Disbursement";
import StockAdjustment from "@/core/products/models/StockAdjustment";
import AppSettings from "@/core/settings/models/AppSettings";
import Return from "@/core/orders/models/Return";
import RecurringDisbursement from "@/core/expenses/models/RecurringDisbursement";
import Admin from "@/core/platform/models/Admin";
import OptionList from "@/modules/lists/models/OptionList";
import ProductGroup from "@/modules/variants/models/ProductGroup";
import SerialUnit from "@/modules/serials/models/SerialUnit";
import StoreSettings from "@/modules/store/models/StoreSettings";

// Business data is replaced by the backup. Admin accounts are handled
// separately below (they are only ever ADDED, never overwritten), and
// LoginAttempt (rate-limit state) is never touched.
const COLLECTION_MODELS = {
  customers: Customer,
  orders: Order,
  products: Product,
  categories: Category,
  companies: Company,
  purchases: Purchase,
  payments: Payment,
  supplierPayments: SupplierPayment,
  disbursements: Disbursement,
  stockAdjustments: StockAdjustment,
  appSettings: AppSettings,
  returns: Return,
  recurringDisbursements: RecurringDisbursement,
  // add-on data (keyed by collection name in the backup file)
  optionlists: OptionList,
  productgroups: ProductGroup,
  serialunits: SerialUnit,
  storesettings: StoreSettings,
};

export async function POST(req) {
  await connectToDB();

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON file" }, { status: 400 });
  }

  const collections = body?.collections;
  if (!collections || typeof collections !== "object") {
    return NextResponse.json(
      { error: "This doesn't look like a valid backup file" },
      { status: 400 }
    );
  }

  const recognizedKeys = Object.keys(COLLECTION_MODELS).filter((key) =>
    Array.isArray(collections[key])
  );
  const backupAdmins = Array.isArray(collections.admins) ? collections.admins : [];

  if (recognizedKeys.length === 0 && backupAdmins.length === 0) {
    return NextResponse.json(
      { error: "Backup file has no recognizable data to restore" },
      { status: 400 }
    );
  }

  const runRestore = async (session) => {
    const summary = {};
    for (const key of recognizedKeys) {
      const Model = COLLECTION_MODELS[key];
      const docs = collections[key];

      await Model.deleteMany({}, session ? { session } : undefined);
      if (docs.length > 0) {
        await Model.insertMany(docs, {
          ...(session ? { session } : {}),
          ordered: true,
          timestamps: false,
        });
      }
      summary[key] = docs.length;
    }

    // Logins: bring back accounts that are missing (a fresh or rebuilt
    // database), but never overwrite or remove an existing one. Replacing them
    // could undo a password change or deactivation made after the backup, or
    // lock out the owner who is restoring right now.
    if (backupAdmins.length > 0) {
      const opts = session ? { session } : {};
      const existing = await Admin.find({}, "_id adminname").setOptions(opts).lean();
      const haveIds = new Set(existing.map((a) => String(a._id)));
      const haveNames = new Set(existing.map((a) => String(a.adminname).toLowerCase()));
      const missing = backupAdmins.filter(
        (a) => a && a.adminname && a.password && !haveIds.has(String(a._id)) && !haveNames.has(String(a.adminname).toLowerCase())
      );
      if (missing.length > 0) {
        await Admin.insertMany(missing, { ...opts, ordered: false, timestamps: false });
      }
      summary.admins = missing.length;
    }
    return summary;
  };

  const session = await mongoose.startSession();
  try {
    let summary;
    try {
      await session.withTransaction(async () => {
        summary = await runRestore(session);
      });
    } catch (txError) {
      // Self-hosted, non-replica-set MongoDB deployments don't support
      // transactions at all (every write throws immediately), so a backup
      // taken from an Atlas/replica-set deployment can never be restored
      // there via withTransaction. Fall back to a best-effort sequential
      // restore instead of failing the import outright.
      const transactionsUnsupported =
        txError?.code === 20 ||
        /Transaction numbers are only allowed on a replica set member or mongos/i.test(
          txError?.message || ""
        );
      if (!transactionsUnsupported) throw txError;
      summary = await runRestore(null);
    }

    // Backups made before payments were applied to orders: bring the order
    // statuses in line with the customers' account payments (idempotent).
    try {
      await applyAllUnallocatedPayments();
    } catch (e) {
      console.error("Applying payments after restore failed:", e);
    }

    // Written after the restore so it survives a backup that replaces the
    // activity log itself.
    await logActivity({
      admin: await getUserFromCookie(),
      action: "settings.restore",
      entityType: "Settings",
      entityLabel: "Backup restore",
      summary: `Restored a backup (${Object.entries(summary)
        .map(([key, count]) => `${count} ${key}`)
        .join(", ")})`,
      changes: Object.entries(summary).map(([key, count]) =>
        extraChange(`restore.${key}`, `Restored ${key}`, null, count, "number")
      ),
    });

    return NextResponse.json({ message: "Backup restored successfully", summary });
  } catch (error) {
    console.error("Restore failed:", error);
    return NextResponse.json(
      { message: "Restore failed - data may be incomplete", error: error.message },
      { status: 500 }
    );
  } finally {
    await session.endSession();
  }
}
