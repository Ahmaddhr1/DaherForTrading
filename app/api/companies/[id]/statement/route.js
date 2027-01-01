import { BALANCE_FIELDS, forStatement, statementTotals } from "@/core/suppliers/purchaseBalance";
import { connectToDB } from "@/core/platform/connectDb";
import Company from "@/core/suppliers/models/Company";
import Purchase from "@/core/suppliers/models/Purchase";
import { NextResponse } from "next/server";

// Full statement for one company: every purchase made from them with
// whether it's been paid, plus running totals. Used both by the
// authenticated dashboard statement page and as the source the public
// share link is built from.
export async function GET(req, { params }) {
  await connectToDB();
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const company = await Company.findById(id).select("name phoneNumber debt");
    if (!company) {
      return NextResponse.json({ message: "Company not found" }, { status: 404 });
    }

    const query = { company: company._id };
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }

    const found = await Purchase.find(query)
      .select(`${BALANCE_FIELDS} productName unitPrice createdAt batchId`)
      .sort({ createdAt: -1 })
      .lean();
    // What was sent back (or cancelled) isn't part of the account any more.
    const purchases = found.map((p) => ({ ...forStatement(p), batchId: p.batchId || null })).filter((p) => p.quantity > 0);
    const totals = statementTotals(purchases);

    return NextResponse.json(
      {
        name: company.name,
        phoneNumber: company.phoneNumber,
        debt: company.debt,
        purchases,
        totals,
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching company statement", error: error.message },
      { status: 500 }
    );
  }
}
