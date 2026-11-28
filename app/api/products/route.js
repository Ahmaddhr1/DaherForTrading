import { connectToDB } from "@/core/platform/connectDb";
import Product from "@/core/products/models/Products";
import { NextResponse } from "next/server";
import { withHeld } from "@/core/orders/heldStock";

export async function GET() {
  await connectToDB();
  try {
    // `held`: units promised to online orders not finalized yet.
    const products = await withHeld(await Product.find({}).lean());
    return NextResponse.json(products, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching products", error: error.message },
      { status: 500 }
    );
  }
}
