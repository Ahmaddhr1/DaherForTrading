import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { getUserFromCookie } from "@/core/platform/auth";
import { requirePermission } from "@/core/platform/permissions";
import { respondError } from "@/core/shared/serviceError";
import { requireModule } from "@/modules/server";
import { styleSales } from "@/modules/variants/service";

// GET ?from=ISO&to=ISO: units sold per variant of this style.
export async function GET(req, { params }) {
  const off = requireModule("variants");
  if (off) return off;
  await connectToDB();
  const forbidden = await requirePermission(await getUserFromCookie(), "canViewStats");
  if (forbidden) return forbidden;
  try {
    const { id } = await params;
    const sp = req.nextUrl?.searchParams;
    return NextResponse.json(await styleSales(id, { from: sp?.get("from") || undefined, to: sp?.get("to") || undefined }));
  } catch (e) {
    return respondError(e, { error: "Couldn't load sales" });
  }
}
