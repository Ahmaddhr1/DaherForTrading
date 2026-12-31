import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { respondError } from "@/core/shared/serviceError";
import { isEnabled } from "@/modules/server";
import { publicProducts } from "@/modules/store/service";
import { storeKeyRejected } from "@/modules/store/http";

// GET ?q=&category=&department=&room=&brand=&sale=1&inStock=1&sort=relevance|new|asc|desc&page=1&limit=24
// One page of the online shop (see publicProducts). Public, like the catalog.
export async function GET(req) {
  if (!isEnabled("store")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rejected = storeKeyRejected(req);
  if (rejected) return rejected;
  await connectToDB();
  try {
    const query = Object.fromEntries(new URL(req.url).searchParams);
    return NextResponse.json(await publicProducts(query), { headers: { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=60" } });
  } catch (e) {
    return respondError(e, { error: "Couldn't load the products" });
  }
}
