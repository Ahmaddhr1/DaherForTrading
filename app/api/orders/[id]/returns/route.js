import { connectToDB } from "@/core/platform/connectDb";
import Return from "@/core/orders/models/Return";
import { NextResponse } from "next/server";
import { getUserFromCookie } from "@/core/platform/auth";
import { requirePermission } from "@/core/platform/permissions";
import { processReturn } from "@/core/orders/returnService";
import { respondError } from "@/core/shared/serviceError";
import Order from "@/core/orders/models/Orders";
import { planReturnedUnits, markUnitsReturned } from "@/modules/serials/service";

export async function GET(_, { params }) {
  await connectToDB();
  try {
    const { id } = await params;
    const returns = await Return.find({ order: id }).sort({ createdAt: -1 }).lean();
    return NextResponse.json({ returns }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching returns", error: error.message },
      { status: 500 }
    );
  }
}

export async function POST(req, { params }) {
  await connectToDB();
  const admin = await getUserFromCookie();
  const forbidden = await requirePermission(admin, "canProcessReturns");
  if (forbidden) return forbidden;

  try {
    const { id } = await params;
    const input = await req.json();
    // Serial / IMEI units sold on this order: decide which come back before
    // anything is saved (the user ticks them when there's a choice).
    const order = await Order.findById(id).select("products").lean();
    const soldQty = {};
    for (const l of order?.products || []) if (l.productId) soldQty[String(l.productId)] = (soldQty[String(l.productId)] || 0) + l.quantity;
    const alreadyReturned = {};
    for (const r of await Return.find({ order: id }).select("items").lean())
      for (const it of r.items) if (it.productId) alreadyReturned[String(it.productId)] = (alreadyReturned[String(it.productId)] || 0) + it.quantity;
    const unitIds = order ? await planReturnedUnits({ orderId: id, items: input.items, alreadyReturned, soldQty, chosen: input.unitIds }) : [];
    const returnDoc = await processReturn({ orderId: id, input, admin });
    if (unitIds.length) await markUnitsReturned(unitIds, admin);
    return NextResponse.json({ message: "Return processed", return: returnDoc }, { status: 201 });
  } catch (error) {
    return respondError(error, { message: "Error processing return" });
  }
}
