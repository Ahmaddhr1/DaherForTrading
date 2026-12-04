import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDB } from "@/core/platform/connectDb";
import { getUserFromCookie } from "@/core/platform/auth";
import { logActivity } from "@/core/audit/activityLog";
import { extraChange } from "@/core/audit/audit";

// "Delete all data": empties every collection EXCEPT the users and the
// configuration (admin accounts, login-attempt state, business/store settings
// and option lists). Owner only (also listed in middleware.js) and it needs the
// confirmation phrase, so a stray request can never wipe a business.
const KEEP = new Set(["admins", "loginattempts", "appsettings", "storesettings", "optionlists"]);
const PHRASE = "DELETE ALL DATA";

export async function POST(req) {
  await connectToDB();
  const user = await getUserFromCookie();
  if (!user || user.role !== "owner") {
    return NextResponse.json({ error: "Only the owner can delete all data" }, { status: 403 });
  }
  let body = {};
  try {
    body = await req.json();
  } catch {}
  if (body?.confirm !== PHRASE) {
    return NextResponse.json({ error: "Type the confirmation phrase to continue" }, { status: 400 });
  }

  try {
    const db = mongoose.connection.db;
    const summary = {};
    for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
      if (KEEP.has(name) || name.startsWith("system.")) continue;
      const res = await db.collection(name).deleteMany({});
      if (res.deletedCount) summary[name] = res.deletedCount;
    }
    // Written after the wipe (the old activity log is gone too) so there is a trace of who did it.
    await logActivity({
      admin: user,
      action: "settings.wipe",
      entityType: "Settings",
      entityLabel: "Delete all data",
      summary: `Deleted all data (${Object.entries(summary).map(([k, n]) => `${n} ${k}`).join(", ") || "nothing to delete"})`,
      changes: Object.entries(summary).map(([k, n]) => extraChange(`wipe.${k}`, `Deleted ${k}`, n, 0, "number")),
    });
    return NextResponse.json({ message: "All data deleted", summary });
  } catch (error) {
    console.error("Delete all data failed:", error);
    return NextResponse.json({ error: "Delete failed - some data may remain", message: error.message }, { status: 500 });
  }
}
