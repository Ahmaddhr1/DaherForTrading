import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { requireModule } from "@/modules/server";
import { openOnlineOrders } from "@/modules/store/service";

// GET -> { count, latest: [{ id, name, total, createdAt }] }: online orders
// waiting in Drafts. Polled by the dashboard for the badge and the
// "new online order" alert.
export async function GET() {
  const off = requireModule("store");
  if (off) return off;
  await connectToDB();
  try {
    return NextResponse.json(await openOnlineOrders(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ count: 0, latest: [] });
  }
}
