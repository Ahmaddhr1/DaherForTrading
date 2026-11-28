import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { getUserFromCookie } from "@/core/platform/auth";
import { requirePermission } from "@/core/platform/permissions";
import { respondError } from "@/core/shared/serviceError";
import { requireModule } from "@/modules/server";
import { optionReport } from "@/modules/variants/service";

// GET ?list=size&from=ISO&to=ISO: units sold / stock / sell-through per size (or color...).
export async function GET(req) {
  const off = requireModule("variants");
  if (off) return off;
  await connectToDB();
  const forbidden = await requirePermission(await getUserFromCookie(), "canViewStats");
  if (forbidden) return forbidden;
  try {
    const sp = req.nextUrl?.searchParams;
    return NextResponse.json(await optionReport({ list: sp?.get("list") || "", from: sp?.get("from") || undefined, to: sp?.get("to") || undefined }));
  } catch (e) {
    return respondError(e, { error: "Couldn't build the report" });
  }
}
