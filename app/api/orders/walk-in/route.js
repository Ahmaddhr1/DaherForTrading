import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { getUserFromCookie } from "@/core/platform/auth";
import { requirePermission } from "@/core/platform/permissions";
import { respondError } from "@/core/shared/serviceError";
import { createWalkInSale } from "@/core/orders/walkInSale";
import { isEnabled } from "@/modules/server";
import { checkUnitsForSale, assignToOrder } from "@/modules/serials/service";

// POST /api/orders/walk-in  { products, notes?, customerName?, taxRate?, serials?: [{ productId, unitIds }] }
// A Quick Sale: no customer, paid in full now. With the serials add-on, the
// units scanned at the till are checked first and linked to the sale.
export async function POST(req) {
  await connectToDB();
  const user = await getUserFromCookie();
  const forbidden = await requirePermission(user, "canCreateOrders");
  if (forbidden) return forbidden;
  try {
    const body = await req.json();
    const serialLines = isEnabled("serials") && Array.isArray(body.serials) ? body.serials.filter((s) => s?.unitIds?.length) : [];
    if (serialLines.length) {
      const qty = (pid) => (body.products || []).filter((p) => String(p.productId) === String(pid)).reduce((n, p) => n + (Number(p.quantity) || 0), 0);
      await checkUnitsForSale(serialLines.map((s) => ({ ...s, quantity: qty(s.productId) })));
    }
    const order = await createWalkInSale({ input: body, user });
    for (const s of serialLines) {
      await assignToOrder({ orderId: order._id, productId: s.productId, unitIds: s.unitIds }, user);
    }
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return respondError(error, { message: "Error recording the sale" });
  }
}
