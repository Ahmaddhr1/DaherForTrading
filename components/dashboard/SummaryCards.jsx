// components/dashboard/SummaryCards.jsx
"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import DashboardCard from "./DashboardCard";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ShoppingCart,
  Receipt,
  TrendingUp,
  Wallet,
  PiggyBank,
  Package,
  Scale,
} from "lucide-react";

const fetchSummaryData = async (range, startDate, endDate) => {
  const response = await axios.get("/api/dashboard/profit", {
    params: { range, startDate: startDate || undefined, endDate: endDate || undefined },
  });
  return response.data;
};

const SectionHeading = ({ children }) => (
  <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">
    {children}
  </h3>
);

const SummaryCards = ({ range = "all", startDate, endDate, prev }) => {
  const t = useT();
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-summary", range, startDate, endDate],
    queryFn: () => fetchSummaryData(range, startDate, endDate),
  });
  // Same numbers for the period just before, to show how things moved.
  const { data: prevData } = useQuery({
    queryKey: ["dashboard-summary-prev", prev?.startISO, prev?.endISO],
    queryFn: () => fetchSummaryData("custom", prev.startISO, prev.endISO),
    enabled: !!prev,
  });
  const prevStats = prev ? prevData?.data?.selected : null;

  if (error) {
    return <div className="text-red-500 mb-8">{t("Error loading summary")}</div>;
  }

  const profitData = data?.data?.selected || {};

  if (isLoading) {
    return (
      <div className="space-y-6 mb-8">
        {[1, 2, 3].map((section) => (
          <div key={section}>
            <Skeleton className="h-4 w-32 mb-3" />
            <div className="grid grid-cols-2 lg:grid-cols-5 lg:grid-rows-2 gap-3 sm:gap-4 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-3 lg:[&>*:first-child]:row-span-2 lg:[&>*:not(:first-child)]:col-span-2">
              {[1, 2, 3].map((item) => (
                <Skeleton key={item} className="h-28 rounded-lg" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  const cashInHand = profitData.cashInHand || 0;
  const salesMinusPayments = profitData.salesMinusPayments || 0;

  const num = (v) => Number(v) || 0;
  const netSales = (x) => num(x?.totalAllOrdersValue) - num(x?.refundsTotal);
  // kind: "up" = higher is better, "down" = lower is better, "neutral" = just show the change
  const delta = (cur, before, kind = "up") => {
    if (!prevStats) return null;
    const diff = cur - before;
    const title = `${t("Previous period")}: ${signed(before)}`;
    if (Math.abs(diff) < 0.005) return { text: `= ${t("same as previous period")}`, tone: "neutral", title };
    if (!before) return { text: `${diff > 0 ? "▲" : "▼"} ${t("new vs previous period")}`, tone: "neutral", title };
    const pct = (diff / Math.abs(before)) * 100;
    const better = kind === "neutral" ? null : kind === "up" ? diff > 0 : diff < 0;
    return {
      text: `${diff > 0 ? "▲" : "▼"} ${Math.abs(pct).toLocaleString(undefined, { maximumFractionDigits: 1 })}% ${t("vs previous period")}`,
      tone: better === null ? "neutral" : better ? "good" : "bad",
      title,
    };
  };

  const signed = (value) => `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString()}`;

  return (
    <div className="space-y-6 mb-8">
      {/* Sales & Orders */}
      <div>
        <SectionHeading>{t("Sales & Orders")}</SectionHeading>
        <div className="grid grid-cols-2 lg:grid-cols-5 lg:grid-rows-2 gap-3 sm:gap-4 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-3 lg:[&>*:first-child]:row-span-2 lg:[&>*:not(:first-child)]:col-span-2">
          <DashboardCard
            big
            icon={Package}
            title={t("Total Orders")}
            info={t("Number of finalized orders (drafts excluded) placed in the selected date range.")}
            value={(profitData.totalAllOrders || 0).toLocaleString()}
            delta={delta(num(profitData.totalAllOrders), num(prevStats?.totalAllOrders))}
            description={t("Orders in selected range")}
          />
          <DashboardCard
            icon={ShoppingCart}
            title={t("Total Sales")}
            info={t("Sum of the totals of all finalized orders in the range, including tax and after discounts.")}
            value={signed((profitData.totalAllOrdersValue || 0) - (profitData.refundsTotal || 0))}
            delta={delta(netSales(profitData), netSales(prevStats))}
            description={t("Orders in selected range")}
          />
          <DashboardCard
            icon={Receipt}
            title={t("Total Purchases")}
            info={t("Sum of all purchases recorded from companies in the range, whether you have paid for them or not.")}
            value={`$${(profitData.purchasesTotal || 0).toLocaleString()}`}
            delta={delta(num(profitData.purchasesTotal), num(prevStats?.purchasesTotal), "neutral")}
            description={t("Spent restocking from companies")}
          />
        </div>
      </div>

      {/* Profit */}
      <div>
        <SectionHeading>{t("Profit")}</SectionHeading>
        <div className="grid grid-cols-2 lg:grid-cols-5 lg:grid-rows-2 gap-3 sm:gap-4 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-3 lg:[&>*:first-child]:row-span-2 lg:[&>*:not(:first-child)]:col-span-2">
          <DashboardCard
            big
            icon={TrendingUp}
            title={t("Realized Profit")}
            info={t("Profit already earned: for each order, selling price minus its cost at the time of sale, counted for paid orders and for the paid share of partly paid orders. Payments from the Payments tab are applied to the oldest open orders first.")}
            value={`$${(profitData.realProfit || 0).toLocaleString()}`}
            delta={delta(num(profitData.realProfit), num(prevStats?.realProfit))}
            description={t("Profit on orders already paid")}
          />
          <DashboardCard
            icon={TrendingUp}
            title={t("Expected Profit")}
            info={t("Profit on orders that are not paid yet (and the unpaid share of partly paid orders). It becomes Realized Profit as customers pay.")}
            value={`$${(profitData.expectedProfit || 0).toLocaleString()}`}
            delta={delta(num(profitData.expectedProfit), num(prevStats?.expectedProfit))}
            description={t("Profit still to come from unpaid orders")}
          />
          <DashboardCard
            icon={Scale}
            title={t("Unpaid by customers")}
            info={t("Total Sales minus Cash Collected. For all time it equals the Total Debt customers owe you.")}
            value={signed(salesMinusPayments)}
            delta={delta(salesMinusPayments, num(prevStats?.salesMinusPayments), "down")}
            description={t("Sales minus cash collected")}
          />
        </div>
      </div>

      {/* Cash Flow (cash basis - same figures as the Daily Closing report) */}
      <div>
        <SectionHeading>{t("Cash Flow")}</SectionHeading>
        <div className="grid grid-cols-2 lg:grid-cols-5 lg:grid-rows-2 gap-3 sm:gap-4 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-3 lg:[&>*:first-child]:row-span-2 lg:[&>*:not(:first-child)]:col-span-2">
          <DashboardCard
            big
            icon={Wallet}
            title={t("Cash Collected")}
            info={t("Money actually received: customer payments plus walk-in cash sales. Same as Collected from customers in the Daily Closing.")}
            value={`$${(profitData.paymentsCollected || 0).toLocaleString()}`}
            delta={delta(num(profitData.paymentsCollected), num(prevStats?.paymentsCollected))}
            description={t("Customer payments plus walk-in cash")}
          />
          <DashboardCard
            icon={Receipt}
            title={t("Paid to Suppliers")}
            info={t("Money actually paid to companies in the range (every supplier payment, including purchases paid upfront). Unpaid purchases are not counted until you pay them.")}
            value={`$${(profitData.supplierPaymentsTotal || 0).toLocaleString()}`}
            delta={delta(num(profitData.supplierPaymentsTotal), num(prevStats?.supplierPaymentsTotal), "neutral")}
            description={t("Cash paid out for purchases")}
          />
          <DashboardCard
            icon={PiggyBank}
            title={t("Cash in Hand")}
            info={t("Cash Collected minus Paid to Suppliers minus Disbursements (expenses). Real cash movement only, so unpaid sales and unpaid purchases are not included.")}
            value={signed(cashInHand)}
            delta={delta(cashInHand, num(prevStats?.cashInHand))}
            description={t("Collected − paid to suppliers − disbursements")}
          />
        </div>
      </div>
    </div>
  );
};

export default SummaryCards;
