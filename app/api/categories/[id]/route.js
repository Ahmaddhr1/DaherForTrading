import mongoose from 'mongoose';
import { connectToDB } from '@/core/platform/connectDb';
import Category from '@/core/products/models/Category';
import Product from '@/core/products/models/Products';
import { NextResponse } from 'next/server';
import ProductGroup from '@/modules/variants/models/ProductGroup';
import { getUserFromCookie } from '@/core/platform/auth';
import { requirePermission } from '@/core/platform/permissions';
import { logActivity } from "@/core/audit/activityLog";
import { auditView, diffViews, snapshotChanges, extraChange, describeChanges } from "@/core/audit/audit";

export async function GET(_, { params }) {
  await connectToDB();
  if (!mongoose.isValidObjectId(params.id)) {
    return NextResponse.json({ error: 'Category not found' }, { status: 404 });
  }
  const category = await Category.findById(params.id).populate({
    path:"products",
    select:"name price quantity"
  });
  if (!category) {
    return NextResponse.json({ error: 'Category not found' }, { status: 404 });
  }
  return NextResponse.json(category);
}

export async function PUT(req, { params }) {
  await connectToDB();
  const forbidden = await requirePermission(await getUserFromCookie(), 'canEditCategories');
  if (forbidden) return forbidden;

  const { name } = await req.json();

  if (!name) {
    return NextResponse.json({ error: 'Name and image are required' }, { status: 400 });
  }

  const before = await Category.findById(params.id);
  if (!before) {
    return NextResponse.json({ error: 'Category not found' }, { status: 404 });
  }

  const updated = await Category.findByIdAndUpdate(
    params.id,
    { name },
    { new: true }
  );

  const changes = diffViews('Category', before.toObject(), updated.toObject());
  if (changes.length > 0) {
    await logActivity({
      admin: await getUserFromCookie(),
      action: 'category.edit',
      entityType: 'Category',
      entityId: updated._id,
      entityLabel: updated.name,
      summary: `Renamed category "${before.name}" to "${updated.name}"`,
      changes,
    });
  }

  return NextResponse.json(updated);
}

export async function DELETE(_, { params }) {
  await connectToDB();
  const forbidden = await requirePermission(await getUserFromCookie(), 'canDelete');
  if (forbidden) return forbidden;

  const category = await Category.findById(params.id);
  if (!category) {
    return NextResponse.json({ error: 'Category not found' }, { status: 404 });
  }

  // The products stay (they may have orders, purchases and stock); they
  // just have no category any more. Styles in it lose the category too.
  const movedProducts = await Product.find({ category: params.id }).select('name').lean();
  await Product.updateMany({ category: params.id }, { $unset: { category: 1 } });
  await ProductGroup.updateMany({ category: params.id }, { $set: { category: null } });
  await Category.findByIdAndDelete(params.id);

  await logActivity({
    admin: await getUserFromCookie(),
    action: 'category.delete',
    entityType: 'Category',
    entityId: params.id,
    entityLabel: category.name,
    summary: `Deleted category "${category.name}" (${movedProducts.length} product${movedProducts.length === 1 ? '' : 's'} kept without a category)`,
    changes: [
      ...snapshotChanges('Category', category.toObject(), 'delete'),
      ...movedProducts.map((p) => extraChange(`product.${p._id}`, `Category removed from: ${p.name}`, category.name, null)),
    ],
  });

  return NextResponse.json({ message: 'Deleted' });
}