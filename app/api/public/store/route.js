import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { respondError } from "@/core/shared/serviceError";
import { isEnabled } from "@/modules/server";
import { publicCatalog } from "@/modules/store/service";
import { storeKeyRejected } from "@/modules/store/http";

// GET: the whole public catalog for the online store (site settings,
// categories, visible products with store prices). No login - only what a
// shopper may see. 404 until the store is published in Settings -> Website.
export async function GET(req) {
  if (!isEnabled("store")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rejected = storeKeyRejected(req);
  if (rejected) return rejected;
  await connectToDB();
  try {
    return NextResponse.json(await publicCatalog(), { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } });
  } catch (e) {
    return respondError(e, { error: "Couldn't load the store" });
  }
}
