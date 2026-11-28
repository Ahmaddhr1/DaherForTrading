import { NextResponse } from "next/server";
import { uploadImage } from "@/core/platform/uploadthing";
import { getUserFromCookie } from "@/core/platform/auth";
import { requireAnyPermission } from "@/core/platform/permissions";
import { enabledModules } from "@/modules/server";
import { MODULES } from "@/modules/registry";

const MAX_BYTES = 16 * 1024 * 1024;
const ALLOWED = /^(application\/pdf|image\/)/;

// POST (multipart "file"): a document for a "files" field, e.g. a furniture
// assembly guide. Only in editions that have such a field.
export async function POST(req) {
  const hasFiles = enabledModules().some((id) => (MODULES[id].fields || []).some((f) => f.type === "files"));
  if (!hasFiles) return NextResponse.json({ error: "This feature isn't part of this edition." }, { status: 404 });
  const forbidden = await requireAnyPermission(await getUserFromCookie(), ["canCreateProducts", "canEditProducts"]);
  if (forbidden) return forbidden;
  try {
    const file = (await req.formData()).get("file");
    if (!file || typeof file === "string") return NextResponse.json({ error: "No file provided." }, { status: 400 });
    if (!ALLOWED.test(file.type || "")) return NextResponse.json({ error: "Only PDF or image files are allowed." }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "The file must be 16MB or smaller." }, { status: 400 });
    const { url } = await uploadImage(file);
    return NextResponse.json({ url, name: file.name || "document.pdf" });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Upload failed." }, { status: 500 });
  }
}
