import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { getUserFromCookie } from "@/core/platform/auth";
import { requirePermission } from "@/core/platform/permissions";
import { respondError } from "@/core/shared/serviceError";
import { returnPurchase } from "@/core/suppliers/purchaseChanges";
import { netQuantity } from "@/core/suppliers/purchaseBalance";
import Purchase from "@/core/suppliers/models/Purchase";
import { planSupplierReturn, removeUnits } from "@/modules/serials/service";

// Sends goods back to the supplier, or cancels a purchase entered by mistake.
// { quantity, cashBack, cancel, reason, unitIds }
export async function POST(req, { params }) {
  await connectToDB();
  const admin = await getUserFromCookie();
  const forbidden = await requirePermission(admin, "canRecordPurchases");
  if (forbidden) return forbidden;

  try {
    const { id } = await params;
    const input = await req.json();
    // Serial / IMEI numbers that leave with the goods, decided before saving.
    const purchase = await Purchase.findById(id).lean();
    const left = purchase ? netQuantity(purchase) : 0;
    const units = purchase
      ? await planSupplierReturn({ purchaseId: id, keep: input.cancel ? 0 : left - (Number(input.quantity) || 0), cancel: !!input.cancel, chosen: input.unitIds })
      : [];
    const result = await returnPurchase({ ...input, purchaseId: id, admin });
    if (units.length) await removeUnits(units, admin);
    return NextResponse.json({ message: input.cancel ? "Purchase cancelled" : "Return recorded", ...result }, { status: 201 });
  } catch (error) {
    return respondError(error, { message: "Error returning purchase" });
  }
}
