import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { getUserFromCookie } from "@/core/platform/auth";
import { requirePermission } from "@/core/platform/permissions";
import { respondError } from "@/core/shared/serviceError";
import { logActivity } from "@/core/audit/activityLog";
import { extraChange, snapshotChanges } from "@/core/audit/audit";
import { requireModule } from "@/modules/server";
import { listBrands, getBrand, createBrand, renameBrand, deleteBrand } from "@/modules/catalog/brands";

const num = (v, fallback, max) => Math.min(max, Math.max(1, parseInt(v) || fallback));

// Checks the edition, connects, then (for changes) the permission.
async function start(permission) {
  const off = requireModule("catalog");
  if (off) return { stop: off };
  await connectToDB();
  if (!permission) return {};
  const admin = await getUserFromCookie();
  return { admin, stop: await requirePermission(admin, permission) };
}

// GET ?page=&limit=&search=   all brands with their number of products
// GET ?name=                  one brand and its products, a page at a time
export async function GET(req) {
  const { stop } = await start();
  if (stop) return stop;
  const q = new URL(req.url).searchParams;
  try {
    const page = num(q.get("page"), 1, 100000);
    if (q.get("name")) return NextResponse.json(await getBrand(q.get("name"), { page }));
    return NextResponse.json(await listBrands({ page, limit: num(q.get("limit"), 12, 100), search: q.get("search") || "" }));
  } catch (e) {
    return respondError(e, { error: "Failed to load brands" });
  }
}

export async function POST(req) {
  const { admin, stop } = await start("canCreateCategories");
  if (stop) return stop;
  try {
    const brand = await createBrand((await req.json()).name);
    await logActivity({ admin, action: "brand.create", entityType: "Brand", entityLabel: brand.name, summary: `Created brand "${brand.name}"`, changes: snapshotChanges("Brand", brand, "create") });
    return NextResponse.json(brand, { status: 201 });
  } catch (e) {
    return respondError(e, { error: "Failed to create the brand" });
  }
}

// PUT { name, newName }
export async function PUT(req) {
  const { admin, stop } = await start("canEditCategories");
  if (stop) return stop;
  try {
    const { name, newName } = await req.json();
    const brand = await renameBrand(String(name || ""), newName);
    if (brand.changed) {
      await logActivity({ admin, action: "brand.edit", entityType: "Brand", entityLabel: brand.name, summary: `Renamed brand "${name}" to "${brand.name}"`, changes: [extraChange("name", "Name", name, brand.name)] });
    }
    return NextResponse.json(brand);
  } catch (e) {
    return respondError(e, { error: "Failed to update the brand" });
  }
}

// DELETE ?name=
export async function DELETE(req) {
  const { admin, stop } = await start("canDelete");
  if (stop) return stop;
  try {
    const name = new URL(req.url).searchParams.get("name") || "";
    const products = await deleteBrand(name);
    await logActivity({
      admin,
      action: "brand.delete",
      entityType: "Brand",
      entityLabel: name,
      summary: `Deleted brand "${name}" (${products.length} product${products.length === 1 ? "" : "s"} kept without a brand)`,
      changes: [...snapshotChanges("Brand", { name }, "delete"), ...products.map((p) => extraChange(`product.${p._id}`, `Brand removed from: ${p.name}`, name, null))],
    });
    return NextResponse.json({ message: "Deleted" });
  } catch (e) {
    return respondError(e, { error: "Failed to delete the brand" });
  }
}
