import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { respondError } from "@/core/shared/serviceError";
import { isEnabled } from "@/modules/server";
import { publicProductPage } from "@/modules/store/service";
import { storeKeyRejected } from "@/modules/store/http";

// GET -> { product, siblings, related, relatedLabel }: one product page.
export async function GET(req, { params }) {
  if (!isEnabled("store")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rejected = storeKeyRejected(req);
  if (rejected) return rejected;
  await connectToDB();
  try {
    const { id } = await params;
    return NextResponse.json(await publicProductPage(id), { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } });
  } catch (e) {
    return respondError(e, { error: "Couldn't load the product" });
  }
}
