import { connectToDB } from "@/core/platform/connectDb";
import Product from "@/core/products/models/Products";
import StockAdjustment from "@/core/products/models/StockAdjustment";
import { NextResponse } from "next/server";
import { getUserFromCookie } from "@/core/platform/auth";
import { logActivity } from "@/core/audit/activityLog";
import { extraChange } from "@/core/audit/audit";
import { requirePermission } from "@/core/platform/permissions";
import { STOCK_EPS } from "@/core/products/pieces";
import { roundStock } from "@/core/orders/pieceLines";

const VALID_TYPES = ["damaged", "lost", "expired", "correction", "other"];

// Record a stock adjustment (damaged/lost/expired/corrected goods) and
// apply it to the product's quantity in one place, so the quantity and
// the audit trail can never drift apart.
export async function POST(req, { params }) {
  await connectToDB();
  const forbidden = await requirePermission(await getUserFromCookie(), "canEditProducts");
  if (forbidden) return forbidden;

  try {
    const { id } = params;
    const { type, quantityChange, reason, unit } = await req.json();

    if (!VALID_TYPES.includes(type)) {
      return NextResponse.json(
        { error: `Type must be one of: ${VALID_TYPES.join(", ")}` },
        { status: 400 }
      );
    }

    const enteredChange = parseInt(quantityChange, 10);
    if (isNaN(enteredChange) || enteredChange === 0) {
      return NextResponse.json(
        { error: "Quantity change must be a non-zero whole number." },
        { status: 400 }
      );
    }

    const product = await Product.findById(id);
    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    // Entered in pieces: a fraction of a box (needs pieces per box on the product).
    const ppb = Number(product.piecesPerBox) || 0;
    const byPiece = unit === "piece";
    if (byPiece && ppb < 1) {
      return NextResponse.json({ error: "This product has no pieces per box set." }, { status: 400 });
    }
    const parsedChange = byPiece ? enteredChange / ppb : enteredChange;

    const quantityBefore = product.quantity;
    const quantityAfter = quantityBefore + parsedChange;

    if (quantityAfter < -STOCK_EPS) {
      return NextResponse.json(
        {
          error: `That would bring stock below zero (currently ${quantityBefore}).`,
        },
        { status: 400 }
      );
    }

    // In one step, so a sale at the same moment isn't overwritten.
    await Product.updateOne({ _id: product._id }, { $inc: { quantity: parsedChange } });
    product.quantity = quantityAfter;
    if (byPiece) await roundStock([product._id]);

    const admin = await getUserFromCookie();

    const adjustment = await StockAdjustment.create({
      product: id,
      type,
      quantityChange: parsedChange,
      ...(byPiece ? { pieces: enteredChange } : {}),
      quantityBefore,
      quantityAfter,
      reason: reason?.trim() || undefined,
      admin: admin?.id,
      adminName: admin?.adminname || "unknown",
    });

    await logActivity({
      admin,
      action: "product.stockAdjustment",
      entityType: "Product",
      entityId: product._id,
      entityLabel: product.name,
      changes: [
        extraChange("quantity", "Stock quantity", quantityBefore, quantityAfter, "number"),
        extraChange("adjustment.type", "Adjustment type", null, type),
        extraChange("adjustment.reason", "Reason", null, reason?.trim() || null),
      ],
      summary: `Adjusted stock of "${product.name}" by ${enteredChange > 0 ? "+" : ""}${enteredChange}${byPiece ? " pcs" : ""} (${type}): ${quantityBefore} → ${Math.round(quantityAfter * 1e6) / 1e6}`,
      metadata: { type, quantityChange: parsedChange, quantityBefore, quantityAfter, reason },
    });

    return NextResponse.json({ adjustment, product }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { message: "Error recording stock adjustment", error: error.message },
      { status: 500 }
    );
  }
}

// List adjustment history for a product, newest first.
export async function GET(req, { params }) {
  await connectToDB();
  try {
    const { id } = params;
    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page")) || 1;
    const limit = parseInt(searchParams.get("limit")) || 20;
    const skip = (page - 1) * limit;

    const query = { product: id };
    const total = await StockAdjustment.countDocuments(query);
    const adjustments = await StockAdjustment.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return NextResponse.json(
      { adjustments, total, page, totalPages: Math.ceil(total / limit) },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching stock adjustments", error: error.message },
      { status: 500 }
    );
  }
}
