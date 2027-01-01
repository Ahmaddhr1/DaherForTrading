import { netTotal } from "@/core/suppliers/purchaseBalance";
import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import Order from "@/core/orders/models/Orders";
import Purchase from "@/core/suppliers/models/Purchase";
import Disbursement from "@/core/expenses/models/Disbursement";
import SupplierPayment from "@/core/payments/models/SupplierPayment";
import { returnsForReports } from "@/core/reports/returnProfit";
import Payment from "@/core/payments/models/Payment";
import { resolveDateRange } from "@/core/shared/dashboardRange";

export async function GET(req) {
  try {
    await connectToDB();

    const { searchParams } = new URL(req.url);
    const range = searchParams.get("range") || "all";
    const startDateParam = searchParams.get("startDate");
    const endDateParam = searchParams.get("endDate");

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    // Calculate time periods
    const startOfLastWeek = new Date(now);
    startOfLastWeek.setDate(startOfLastWeek.getDate() - 7 - startOfLastWeek.getDay() + 1);
    startOfLastWeek.setHours(0, 0, 0, 0);

    const endOfLastWeek = new Date(startOfLastWeek);
    endOfLastWeek.setDate(endOfLastWeek.getDate() + 6);
    endOfLastWeek.setHours(23, 59, 59, 999);

    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0);
    endOfLastMonth.setHours(23, 59, 59, 999);

    // Everything is read once, in parallel, and only the fields the maths
    // below uses (orders carry their whole item list, which is not needed).
    const [allOrders, allPurchases, allDisbursements, allPayments, allSupplierPayments, allReturns] = await Promise.all([
      Order.find({}).select("status profit amountpaid total createdAt walkIn walkInPaidAt").lean(),
      Purchase.find({}).select("total returnedTotal createdAt").lean(),
      Disbursement.find({}).select("amount createdAt").lean(),
      Payment.find({}).select("amount createdAt").lean(),
      SupplierPayment.find({}).select("amount createdAt").lean(),
      returnsForReports(),
    ]);

    const { start: selectedStart, end: selectedEnd } = resolveDateRange(
      range,
      startDateParam,
      endDateParam
    );

    // Initialize all required variables
    // Money returned on each order: it's no longer part of what must be paid.
    const returnedOn = new Map();
    allReturns.forEach((r) => returnedOn.set(r.order, (returnedOn.get(r.order) || 0) + r.refund));
    // Share of an order's profit that's been earned: all of it once paid,
    // the paid part while it's partly paid.
    const earnedShare = (o) => {
      if (o.status === "paid") return 1;
      const due = (o.total || 0) - (returnedOn.get(String(o._id)) || 0);
      return o.status === "partiallyPaid" && due > 0 ? Math.min(1, (o.amountpaid || 0) / due) : 0;
    };
    const shareOf = new Map(allOrders.map((o) => [String(o._id), earnedShare(o)]));

    const timePeriods = {
      today: initStats(),
      lastWeek: initStats(),
      lastMonth: initStats(),
      allTime: initStats(),
      selected: initStats(),
    };

    // Adds cash received/refunded to every period the date falls in.
    const addCash = (date, amount) => {
      const d = new Date(date);
      updateStats(timePeriods.allTime, { paymentsCollected: amount });
      if (d >= startOfToday) updateStats(timePeriods.today, { paymentsCollected: amount });
      if (d >= startOfLastWeek && d <= endOfLastWeek) updateStats(timePeriods.lastWeek, { paymentsCollected: amount });
      if (d >= startOfLastMonth && d <= endOfLastMonth) updateStats(timePeriods.lastMonth, { paymentsCollected: amount });
      if (d >= selectedStart && d <= selectedEnd) updateStats(timePeriods.selected, { paymentsCollected: amount });
    };

    // Process all orders
    allOrders.forEach((order) => {
      const { status, profit, amountpaid, total, createdAt } = order;
      const isToday = createdAt >= startOfToday;
      const isLastWeek = createdAt >= startOfLastWeek && createdAt <= endOfLastWeek;
      const isLastMonth = createdAt >= startOfLastMonth && createdAt <= endOfLastMonth;
      const isSelected = createdAt >= selectedStart && createdAt <= selectedEnd;

      // A walk-in sale is paid in cash on the spot and has no Payment record,
      // so its cash is counted here (same rule as the Daily Closing report),
      // on the day it was paid.
      if (order.walkIn && status === "paid") {
        const paidAt = order.walkInPaidAt || createdAt;
        addCash(paidAt, total || 0);
      }

      // Process based on status
      if (status === "paid") {
        updateStats(timePeriods.allTime, {
          realProfit: profit,
          paidOrdersTotal: total,
          paidOrdersCount: 1
        });

        if (isToday) updateStats(timePeriods.today, {
          realProfit: profit,
          paidOrdersTotal: total,
          paidOrdersCount: 1
        });
        if (isLastWeek) updateStats(timePeriods.lastWeek, {
          realProfit: profit,
          paidOrdersTotal: total,
          paidOrdersCount: 1
        });
        if (isLastMonth) updateStats(timePeriods.lastMonth, {
          realProfit: profit,
          paidOrdersTotal: total,
          paidOrdersCount: 1
        });
        if (isSelected) updateStats(timePeriods.selected, {
          realProfit: profit,
          paidOrdersTotal: total,
          paidOrdersCount: 1
        });
      }
      else if (status === "pending") {
        updateStats(timePeriods.allTime, {
          expectedProfit: profit,
          pendingOrdersTotal: total,
          pendingOrdersCount: 1
        });

        if (isToday) updateStats(timePeriods.today, {
          expectedProfit: profit,
          pendingOrdersTotal: total,
          pendingOrdersCount: 1
        });
        if (isLastWeek) updateStats(timePeriods.lastWeek, {
          expectedProfit: profit,
          pendingOrdersTotal: total,
          pendingOrdersCount: 1
        });
        if (isLastMonth) updateStats(timePeriods.lastMonth, {
          expectedProfit: profit,
          pendingOrdersTotal: total,
          pendingOrdersCount: 1
        });
        if (isSelected) updateStats(timePeriods.selected, {
          expectedProfit: profit,
          pendingOrdersTotal: total,
          pendingOrdersCount: 1
        });
      }
      else if (status === "partiallyPaid") {
        // For partially paid, real profit is based on paid ratio
        const paidRatio = earnedShare(order);
        const realizedProfit = profit * paidRatio;
        const expectedProfit = profit - realizedProfit;

        updateStats(timePeriods.allTime, {
          realProfit: realizedProfit,
          expectedProfit: expectedProfit,
          partialOrdersTotal: total,
          partialPaidAmount: amountpaid,
          partialOrdersCount: 1
        });

        if (isToday) updateStats(timePeriods.today, {
          realProfit: realizedProfit,
          expectedProfit: expectedProfit,
          partialOrdersTotal: total,
          partialPaidAmount: amountpaid,
          partialOrdersCount: 1
        });
        if (isLastWeek) updateStats(timePeriods.lastWeek, {
          realProfit: realizedProfit,
          expectedProfit: expectedProfit,
          partialOrdersTotal: total,
          partialPaidAmount: amountpaid,
          partialOrdersCount: 1
        });
        if (isLastMonth) updateStats(timePeriods.lastMonth, {
          realProfit: realizedProfit,
          expectedProfit: expectedProfit,
          partialOrdersTotal: total,
          partialPaidAmount: amountpaid,
          partialOrdersCount: 1
        });
        if (isSelected) updateStats(timePeriods.selected, {
          realProfit: realizedProfit,
          expectedProfit: expectedProfit,
          partialOrdersTotal: total,
          partialPaidAmount: amountpaid,
          partialOrdersCount: 1
        });
      }
    });

    // Process all purchases (money spent restocking from companies)
    allPurchases.forEach((purchase) => {
      const { createdAt } = purchase;
      const total = netTotal(purchase);
      const isToday = createdAt >= startOfToday;
      const isLastWeek = createdAt >= startOfLastWeek && createdAt <= endOfLastWeek;
      const isLastMonth = createdAt >= startOfLastMonth && createdAt <= endOfLastMonth;
      const isSelected = createdAt >= selectedStart && createdAt <= selectedEnd;

      updateStats(timePeriods.allTime, { purchasesTotal: total });
      if (isToday) updateStats(timePeriods.today, { purchasesTotal: total });
      if (isLastWeek) updateStats(timePeriods.lastWeek, { purchasesTotal: total });
      if (isLastMonth) updateStats(timePeriods.lastMonth, { purchasesTotal: total });
      if (isSelected) updateStats(timePeriods.selected, { purchasesTotal: total });
    });

    // Process all disbursements (cash paid out of the business)
    allDisbursements.forEach((disbursement) => {
      const { amount, createdAt } = disbursement;
      const isToday = createdAt >= startOfToday;
      const isLastWeek = createdAt >= startOfLastWeek && createdAt <= endOfLastWeek;
      const isLastMonth = createdAt >= startOfLastMonth && createdAt <= endOfLastMonth;
      const isSelected = createdAt >= selectedStart && createdAt <= selectedEnd;

      updateStats(timePeriods.allTime, { disbursementsTotal: amount });
      if (isToday) updateStats(timePeriods.today, { disbursementsTotal: amount });
      if (isLastWeek) updateStats(timePeriods.lastWeek, { disbursementsTotal: amount });
      if (isLastMonth) updateStats(timePeriods.lastMonth, { disbursementsTotal: amount });
      if (isSelected) updateStats(timePeriods.selected, { disbursementsTotal: amount });
    });

    // Process all customer payments actually collected (cash basis)
    allPayments.forEach((payment) => {
      const { amount, createdAt } = payment;
      const isToday = createdAt >= startOfToday;
      const isLastWeek = createdAt >= startOfLastWeek && createdAt <= endOfLastWeek;
      const isLastMonth = createdAt >= startOfLastMonth && createdAt <= endOfLastMonth;
      const isSelected = createdAt >= selectedStart && createdAt <= selectedEnd;

      updateStats(timePeriods.allTime, { paymentsCollected: amount });
      if (isToday) updateStats(timePeriods.today, { paymentsCollected: amount });
      if (isLastWeek) updateStats(timePeriods.lastWeek, { paymentsCollected: amount });
      if (isLastMonth) updateStats(timePeriods.lastMonth, { paymentsCollected: amount });
      if (isSelected) updateStats(timePeriods.selected, { paymentsCollected: amount });
    });

    // Cash paid to suppliers (every payment made against a purchase, whether
    // paid upfront or later) - same source as the Daily Closing report.
    allSupplierPayments.forEach((sp) => {
      const amount = sp.amount || 0;
      const d = sp.createdAt;
      updateStats(timePeriods.allTime, { supplierPaymentsTotal: amount });
      if (d >= startOfToday) updateStats(timePeriods.today, { supplierPaymentsTotal: amount });
      if (d >= startOfLastWeek && d <= endOfLastWeek) updateStats(timePeriods.lastWeek, { supplierPaymentsTotal: amount });
      if (d >= startOfLastMonth && d <= endOfLastMonth) updateStats(timePeriods.lastMonth, { supplierPaymentsTotal: amount });
      if (d >= selectedStart && d <= selectedEnd) updateStats(timePeriods.selected, { supplierPaymentsTotal: amount });
    });

    // Refunds: every return lowers net sales. A walk-in refund is also cash
    // paid back out, so it lowers cash collected (customer refunds instead
    // reduce the customer's debt, not cash).
    allReturns.forEach((ret) => {
      const amount = ret.refund;
      // The profit on what came back is gone too (earned or still expected).
      const share = shareOf.get(ret.order) ?? 1;
      const gone = { refundsTotal: amount, realProfit: -ret.profitLost * share, expectedProfit: -ret.profitLost * (1 - share) };
      const d = ret.createdAt;
      const isToday = d >= startOfToday;
      const isLastWeek = d >= startOfLastWeek && d <= endOfLastWeek;
      const isLastMonth = d >= startOfLastMonth && d <= endOfLastMonth;
      const isSelected = d >= selectedStart && d <= selectedEnd;
      updateStats(timePeriods.allTime, gone);
      if (isToday) updateStats(timePeriods.today, gone);
      if (isLastWeek) updateStats(timePeriods.lastWeek, gone);
      if (isLastMonth) updateStats(timePeriods.lastMonth, gone);
      if (isSelected) updateStats(timePeriods.selected, gone);
      if (ret.walkIn) addCash(d, -amount);
    });

    // Calculate derived values
    calculateDerivedStats(timePeriods.allTime);
    calculateDerivedStats(timePeriods.today);
    calculateDerivedStats(timePeriods.lastWeek);
    calculateDerivedStats(timePeriods.lastMonth);
    calculateDerivedStats(timePeriods.selected);

    return NextResponse.json({
      success: true,
      range,
      data: timePeriods
    });

  } catch (error) {
    console.error("Error in profit dashboard:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch profit statistics" },
      { status: 500 }
    );
  }
}

// Helper functions
function initStats() {
  return {
    // Profit
    realProfit: 0,
    expectedProfit: 0,
    
    // Paid orders
    paidOrdersTotal: 0,
    paidOrdersCount: 0,
    
    // Pending orders
    pendingOrdersTotal: 0,
    pendingOrdersCount: 0,
    
    // Partially paid orders
    partialOrdersTotal: 0,
    partialPaidAmount: 0,
    partialOrdersCount: 0,
    
    // Purchases (money spent restocking from companies)
    purchasesTotal: 0,

    // Disbursements (cash paid out of the business)
    disbursementsTotal: 0,

    // Cash actually collected: customer payments + walk-in cash sales, minus
    // walk-in refunds (same definition as the Daily Closing report)
    paymentsCollected: 0,

    // Value of items customers returned
    refundsTotal: 0,

    // Cash actually paid out to suppliers
    supplierPaymentsTotal: 0,

    // Calculated fields (will be added later)
    totalAllOrders: 0,
    totalAllOrdersValue: 0,
    totalReceivedAmount: 0,
    totalPendingAmount: 0,
    netRevenue: 0,
    revenueInHand: 0,
    cashInHand: 0,
    salesMinusPayments: 0
  };
}

function updateStats(stats, updates) {
  Object.keys(updates).forEach(key => {
    stats[key] += updates[key];
  });
}

function calculateDerivedStats(stats) {
  stats.totalAllOrders = stats.paidOrdersCount + stats.pendingOrdersCount + stats.partialOrdersCount;
  stats.totalAllOrdersValue = stats.paidOrdersTotal + stats.pendingOrdersTotal + stats.partialOrdersTotal;
  stats.totalReceivedAmount = stats.paidOrdersTotal + stats.partialPaidAmount;
  stats.totalPendingAmount = stats.pendingOrdersTotal + (stats.partialOrdersTotal - stats.partialPaidAmount);
  // Net revenue nets sales revenue against money spent on purchases from
  // companies. This is allowed to go negative when purchases outweigh sales.
  stats.netRevenue = stats.totalAllOrdersValue - stats.refundsTotal - stats.purchasesTotal;
  // Revenue in hand further deducts disbursements (cash paid out) from net
  // revenue. Can go negative.
  stats.revenueInHand = stats.netRevenue - stats.disbursementsTotal;
  // Cash basis: cash collected, minus cash paid to suppliers, minus
  // disbursements. Unpaid purchases don't count until they are paid.
  stats.cashInHand = stats.paymentsCollected - stats.supplierPaymentsTotal - stats.disbursementsTotal;
  // Sales vs actual cash collected from customers (cash-basis gap). Can go negative.
  // Net sales still to be collected = sales - refunds - cash collected.
  // Equals what customers still owe when the range is "all time".
  stats.salesMinusPayments = stats.totalAllOrdersValue - stats.refundsTotal - stats.paymentsCollected;
}