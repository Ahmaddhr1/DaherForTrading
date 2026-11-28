import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { respondError } from "@/core/shared/serviceError";
import { isEnabled } from "@/modules/server";
import { placeOrder } from "@/modules/store/service";
import { storeKeyRejected } from "@/modules/store/http";

// POST { customer: { name, phone, address, notes }, items: [{ productId, quantity }] }
// An order from the online store. Saved as a draft (Drafts tab) with the
// store's prices; stock and debts change only when the shop finalizes it.
export async function POST(req) {
  if (!isEnabled("store")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rejected = storeKeyRejected(req);
  if (rejected) return rejected;
  await connectToDB();
  try {
    return NextResponse.json({ order: await placeOrder(await req.json()) }, { status: 201 });
  } catch (e) {
    return respondError(e, { error: "Couldn't place the order" });
  }
}
