import mongoose from "mongoose";
import { connectToDB } from "@/core/platform/connectDb";
import Customer from "@/core/customers/models/Customers";
import Payment from "@/core/payments/models/Payment";
import { NextResponse } from "next/server";
import { getUserFromCookie } from "@/core/platform/auth";
import { logActivity } from "@/core/audit/activityLog";
import { auditView, diffViews, snapshotChanges, extraChange, describeChanges } from "@/core/audit/audit";
import { requirePermission } from "@/core/platform/permissions";
import { recordCustomerPayment, refundCustomerCredit } from "@/core/payments/recordPayment";
import { applyUnallocatedPayments } from "@/core/payments/applyPayments";

// Create a payment against a customer's outstanding debt.
export async function POST(req) {
  await connectToDB();
  const forbidden = await requirePermission(await getUserFromCookie(), "canManagePayments");
  if (forbidden) return forbidden;

  try {
    const { customerId, amount, refund } = await req.json();

    if (!customerId) {
      return NextResponse.json({ error: "Customer is required" }, { status: 400 });
    }

    const paymentAmount = parseFloat(amount);
    if (!paymentAmount || paymentAmount <= 0) {
      return NextResponse.json(
        { error: "Payment amount must be greater than 0" },
        { status: 400 }
      );
    }

    const customer = await Customer.findById(customerId);
    if (!customer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    // Giving a customer's credit back to them in cash.
    if (refund) {
      const result = await refundCustomerCredit({ customerId, amount: paymentAmount });
      if (!result) {
        return NextResponse.json({ error: `This customer's credit is $${Math.max(0, -(customer.debt || 0)).toFixed(2)}` }, { status: 400 });
      }
      await logActivity({
        admin: await getUserFromCookie(),
        action: "payment.refund",
        entityType: "Payment",
        entityId: result.payment._id,
        entityLabel: customer.fullName,
        summary: `Gave $${paymentAmount} back in cash to ${customer.fullName}`,
        changes: [
          extraChange("amount", "Cash given back", null, paymentAmount, "money"),
          extraChange("customer.debt", "Customer debt", result.previousDebt, result.newDebt, "money"),
        ],
        metadata: { customerId, previousDebt: result.previousDebt, newDebt: result.newDebt },
      });
      return NextResponse.json({ message: "Cash refund recorded", payment: result.payment, newDebt: result.newDebt, remaining: result.newDebt }, { status: 201 });
    }

    const previousDebt = customer.debt || 0;

    if (paymentAmount > previousDebt + 0.005) {
      return NextResponse.json(
        { error: `Payment cannot exceed the current debt of $${previousDebt.toFixed(2)}` },
        { status: 400 }
      );
    }

    // One call: lowers the debt once and records one payment.
    const { payment, newDebt } = await recordCustomerPayment({ customerId, amount: paymentAmount });
    // Apply it to the customer's oldest open orders so their status follows.
    await applyUnallocatedPayments(customerId);

    await logActivity({
      admin: await getUserFromCookie(),
      action: "payment.create",
      entityType: "Payment",
      entityId: payment._id,
      entityLabel: customer.fullName,
      summary: `Recorded a $${paymentAmount} payment from ${customer.fullName}`,
      changes: [
        extraChange("amount", "Payment amount", null, paymentAmount, "money"),
        extraChange("customer.debt", "Customer debt", previousDebt, newDebt, "money"),
      ],
      metadata: { customerId, previousDebt, newDebt },
    });

    return NextResponse.json(
      { message: "Payment recorded successfully", payment, newDebt, remaining: newDebt },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Error recording payment", error: error.message },
      { status: 500 }
    );
  }
}

// List payments across all customers (or one customer), paginated & filterable.
export async function GET(req) {
  await connectToDB();
  try {
    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get("customerId");
    const search = searchParams.get("search")?.trim() || "";
    const startDateParam = searchParams.get("startDate");
    const endDateParam = searchParams.get("endDate");
    const sort = searchParams.get("sort") || "newest";
    const page = parseInt(searchParams.get("page")) || 1;
    const limit = parseInt(searchParams.get("limit")) || 10;
    const skip = (page - 1) * limit;

    const SORT_MAP = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      amountDesc: { amount: -1 },
      amountAsc: { amount: 1 },
    };

    const query = {};

    if (customerId) {
      query.customer = new mongoose.Types.ObjectId(customerId);
    } else if (search) {
      const matchingCustomers = await Customer.find({
        fullName: { $regex: new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
      }).select("_id");
      query.customer = { $in: matchingCustomers.map((c) => c._id) };
    }

    if (startDateParam || endDateParam) {
      // The client resolves these to precise instants (see
      // core/shared/dateUtils.js localDayStartISO/localDayEndISO) before sending
      // them, so they're parsed directly here rather than re-derived
      // from a bare calendar date.
      query.createdAt = {};
      if (startDateParam) {
        query.createdAt.$gte = new Date(startDateParam);
      }
      if (endDateParam) {
        query.createdAt.$lte = new Date(endDateParam);
      }
    }

    const total = await Payment.countDocuments(query);
    const payments = await Payment.find(query)
      .populate({ path: "customer", select: "fullName phoneNumber" })
      .sort(SORT_MAP[sort] || SORT_MAP.newest)
      .skip(skip)
      .limit(limit);

    // Sum of all payments matching the filters (not just the current page)
    const totalsAgg = await Payment.aggregate([
      { $match: query },
      { $group: { _id: null, totalCollected: { $sum: "$amount" } } },
    ]);

    return NextResponse.json(
      {
        payments,
        total,
        page,
        totalPages: Math.ceil(total / limit),
        totalCollected: totalsAgg[0]?.totalCollected || 0,
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Error fetching payments", error: error.message },
      { status: 500 }
    );
  }
}
