import { connectToDB } from "@/core/platform/connectDb";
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
import mongoose from "mongoose";

// Collections never put in a backup: logins and the activity log.
const NOT_BACKED_UP = new Set(["admins", "loginattempts", "activitylogs"]);

// Shared by the manual "Download Backup" button (/api/settings/backup) and
// the automated/scheduled backup (/api/cron/backup) so both always produce
// the exact same shape of file. Deliberately excludes the Admin collection
// - password hashes should never leave the server in a backup file.
export async function generateBackupPayload() {
  await connectToDB();

  const [
    customers,
    orders,
    products,
    categories,
    companies,
    purchases,
    payments,
    supplierPayments,
    disbursements,
    stockAdjustments,
    appSettings,
    returns,
    recurringDisbursements,
  ] = await Promise.all([
    Customer.find({}).lean(),
    Order.find({}).lean(),
    Product.find({}).lean(),
    Category.find({}).lean(),
    Company.find({}).lean(),
    Purchase.find({}).lean(),
    Payment.find({}).lean(),
    SupplierPayment.find({}).lean(),
    Disbursement.find({}).lean(),
    StockAdjustment.find({}).lean(),
    AppSettings.find({}).lean(),
    Return.find({}).lean(),
    RecurringDisbursement.find({}).lean(),
  ]);

  // Add-on data (option lists, styles, serial units...) and anything else
  // stored later is included by collection name, so a backup is always
  // complete without core knowing every add-on.
  const covered = new Set(
    [Customer, Order, Product, Category, Company, Purchase, Payment, SupplierPayment, Disbursement, StockAdjustment, AppSettings, Return, RecurringDisbursement].map(
      (M) => M.collection.collectionName
    )
  );
  const extras = {};
  for (const { name } of await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray()) {
    if (covered.has(name) || NOT_BACKED_UP.has(name) || name.startsWith("system.")) continue;
    extras[name] = await mongoose.connection.db.collection(name).find({}).toArray();
  }

  const generatedAt = new Date().toISOString();
  const backup = {
    generatedAt,
    collections: {
      customers,
      orders,
      products,
      categories,
      companies,
      purchases,
      payments,
      supplierPayments,
      disbursements,
      stockAdjustments,
      appSettings,
      returns,
      recurringDisbursements,
      ...extras,
    },
  };

  return {
    generatedAt,
    filename: `invento-backup-${generatedAt.slice(0, 10)}.json`,
    json: JSON.stringify(backup, null, 2),
  };
}
