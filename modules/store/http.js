import { NextResponse } from "next/server";

// Optional shared key between this app and the store website: when
// STORE_KEY is set here, the store must send it (x-store-key). The store
// talks to these endpoints from its server, so the key never reaches a browser.
export function storeKeyRejected(req) {
  const key = (process.env.STORE_KEY || "").trim();
  if (!key) return null;
  if (req.headers.get("x-store-key") === key) return null;
  return NextResponse.json({ error: "Not allowed" }, { status: 401 });
}
