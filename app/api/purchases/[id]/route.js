import mongoose from "mongoose";
import { connectToDB } from "@/core/platform/connectDb";
import Purchase from "@/core/suppliers/models/Purchase";
import { unitsForPurchase } from "@/modules/serials/service";
import { NextResponse } from "next/server";

// GET one purchase, with its company populated - used by the purchase
// receipt page (Print / Thermal Receipt / WhatsApp Share), which needs the
// company's name, phone number, and current total debt.
export async function GET(_, { params }) {
  await connectToDB();
  // A malformed id is simply "not found", not a server error.
  if (!mongoose.isValidObjectId((await params)?.id)) {
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  }
  try {
    const { id } = await params;
    const purchase = await Purchase.findById(id).populate("company");
    if (!purchase) {
      return NextResponse.json({ message: "Purchase not found" }, { status: 404 });
    }
    const units = (await unitsForPurchase(id)).filter((u) => u.status !== "sold");
    return NextResponse.json({ ...purchase.toObject(), ...(units.length ? { units } : {}) }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching purchase", error: error.message },
      { status: 500 }
    );
  }
}
