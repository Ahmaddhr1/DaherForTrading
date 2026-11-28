import mongoose from "mongoose";
import { connectToDB } from "@/core/platform/connectDb";
import Company from "@/core/suppliers/models/Company";
import Purchase from "@/core/suppliers/models/Purchase";
import { NextResponse } from "next/server";
import SupplierPayment from "@/core/payments/models/SupplierPayment";
import { getUserFromCookie } from "@/core/platform/auth";
import { logActivity } from "@/core/audit/activityLog";
import { auditView, diffViews, snapshotChanges, extraChange, describeChanges } from "@/core/audit/audit";
import { requirePermission } from "@/core/platform/permissions";

// GET one company
export async function GET(req, { params }) {
  await connectToDB();
  // A malformed id is simply "not found", not a server error.
  if (!mongoose.isValidObjectId((await params)?.id)) {
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  }
  try {
    const { id } = params;
    const company = await Company.findById(id);
    if (!company) {
      return NextResponse.json({ message: "Company not found" }, { status: 404 });
    }
    return NextResponse.json(company, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching company", error: error.message },
      { status: 500 }
    );
  }
}

// UPDATE company info (debt is not editable here — managed by purchases)
export async function PUT(req, { params }) {
  await connectToDB();
  const forbidden = await requirePermission(await getUserFromCookie(), "canEditCompanies");
  if (forbidden) return forbidden;

  try {
    const { id } = params;
    const body = await req.json();
    delete body.debt;
    delete body.purchases;

    const beforeCompany = await Company.findById(id);
    if (!beforeCompany) {
      return NextResponse.json({ message: "Company not found" }, { status: 404 });
    }
    const updatedCompany = await Company.findByIdAndUpdate(id, body, {
      new: true,
    });

    const changes = diffViews("Company", beforeCompany.toObject(), updatedCompany.toObject());
    if (changes.length > 0) {
      await logActivity({
        admin: await getUserFromCookie(),
        action: "company.edit",
        entityType: "Company",
        entityId: updatedCompany._id,
        entityLabel: updatedCompany.name,
        summary: `Edited supplier "${updatedCompany.name}": ${describeChanges(changes)}`,
        changes,
      });
    }

    return NextResponse.json(
      { message: "Company updated successfully", company: updatedCompany },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Error updating company", error: error.message },
      { status: 500 }
    );
  }
}

// DELETE company
export async function DELETE(req, { params }) {
  await connectToDB();
  const admin = await getUserFromCookie();
  const forbidden = await requirePermission(admin, "canDelete");
  if (forbidden) return forbidden;

  try {
    const { id } = params;
    // A supplier with purchases or payments keeps its history: deleting it
    // would remove stock-in records, costs and expiry batches.
    const [hasPurchases, hasPayments] = await Promise.all([Purchase.exists({ company: id }), SupplierPayment.exists({ company: id })]);
    if (hasPurchases || hasPayments) {
      return NextResponse.json(
        { message: "This company has purchases or payments, so it can't be deleted. Its history stays in your reports." },
        { status: 400 }
      );
    }
    const deletedCompany = await Company.findByIdAndDelete(id);
    if (!deletedCompany) {
      return NextResponse.json({ message: "Company not found" }, { status: 404 });
    }
    const { deletedCount: purchasesDeleted } = await Purchase.deleteMany({ company: id });

    await logActivity({
      admin,
      action: "company.delete",
      entityType: "Company",
      entityId: id,
      entityLabel: deletedCompany.name,
      summary: `Deleted supplier "${deletedCompany.name}" (and their purchase history)`,
      changes: [
        ...snapshotChanges("Company", deletedCompany.toObject(), "delete"),
        extraChange("purchases", "Purchases removed", purchasesDeleted, null, "number"),
      ],
    });

    return NextResponse.json(
      { message: "Company deleted successfully" },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Error deleting company", error: error.message },
      { status: 500 }
    );
  }
}
