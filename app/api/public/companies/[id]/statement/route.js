import { BALANCE_FIELDS, forStatement, statementTotals } from "@/core/suppliers/purchaseBalance";
import { connectToDB } from "@/core/platform/connectDb";
import Company from "@/core/suppliers/models/Company";
import Purchase from "@/core/suppliers/models/Purchase";
import { NextResponse } from "next/server";

// Public, unauthenticated, read-only statement for sharing (e.g. via a
// WhatsApp link). Exposes only what's needed to read the statement - no
// phone number, no way to list or enumerate anything beyond this company's
// own purchases.
export async function GET(req, { params }) {
  await connectToDB();
  try {
    const { id } = await params;

    const company = await Company.findById(id).select("name");
    if (!company) {
      return NextResponse.json({ message: "Company not found" }, { status: 404 });
    }

    const found = await Purchase.find({ company: company._id })
      .select(`${BALANCE_FIELDS} productName unitPrice createdAt batchId`)
      .sort({ createdAt: -1 })
      .lean();
    // What was sent back (or cancelled) isn't part of the account any more.
    const purchases = found.map((p) => ({ ...forStatement(p), batchId: p.batchId || null })).filter((p) => p.quantity > 0);
    const totals = statementTotals(purchases);

    return NextResponse.json(
      {
        name: company.name,
        purchases,
        totals,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json({ message: "Statement not found" }, { status: 404 });
  }
}
