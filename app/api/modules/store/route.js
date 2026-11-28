import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { getUserFromCookie } from "@/core/platform/auth";
import { requirePermission } from "@/core/platform/permissions";
import { respondError } from "@/core/shared/serviceError";
import { logActivity } from "@/core/audit/activityLog";
import { requireModule } from "@/modules/server";
import { getSettings, updateSettings } from "@/modules/store/service";

// Settings -> Website: read and save the online store's settings.
export async function GET() {
  const off = requireModule("store");
  if (off) return off;
  await connectToDB();
  try {
    return NextResponse.json({ settings: await getSettings() });
  } catch (e) {
    return respondError(e, { error: "Couldn't load the website settings" });
  }
}

export async function PUT(req) {
  const off = requireModule("store");
  if (off) return off;
  await connectToDB();
  const admin = await getUserFromCookie();
  const forbidden = await requirePermission(admin, "canManageSettings");
  if (forbidden) return forbidden;
  try {
    const before = await getSettings();
    const wasPublished = before.published;
    const settings = await updateSettings(await req.json());
    await logActivity({
      admin,
      action: "settings.website",
      entityType: "Settings",
      entityLabel: "Website",
      summary: wasPublished !== settings.published ? (settings.published ? "Published the online store" : "Took the online store offline") : "Edited the website",
    });
    return NextResponse.json({ settings });
  } catch (e) {
    return respondError(e, { error: "Couldn't save the website settings" });
  }
}
