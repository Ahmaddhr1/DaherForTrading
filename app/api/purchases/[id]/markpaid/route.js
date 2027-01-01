import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { getUserFromCookie } from "@/core/platform/auth";
import { requirePermission } from "@/core/platform/permissions";
import { respondError } from "@/core/shared/serviceError";
import { payPurchase } from "@/core/suppliers/purchaseChanges";

// Pays a purchase: all that's left on it, or part of it ({ amount }). Lowers
// what we owe the company and records a SupplierPayment (Payments tab,
// "Supplier payments").
export async function PUT(req, { params }) {
  await connectToDB();
  const admin = await getUserFromCookie();
  const forbidden = await requirePermission(admin, "canRecordPurchases");
  if (forbidden) return forbidden;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const { purchase, payment } = await payPurchase({ purchaseId: id, amount: body?.amount, admin });
    return NextResponse.json({ message: purchase.paid ? "Purchase marked as paid" : "Payment recorded", purchase, payment }, { status: 200 });
  } catch (error) {
    return respondError(error, { message: "Error marking purchase as paid" });
  }
}
