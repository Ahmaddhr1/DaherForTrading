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
  TrendingDown,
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

const SummaryCards = ({ range = "all", startDate, endDate }) => {
  const t = useT();
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-summary", range, startDate, endDate],
    queryFn: () => fetchSummaryData(range, startDate, endDate),
  });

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
            <div className="m-swipe grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((item) => (
                <Skeleton key={item} className="h-28 rounded-lg" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  const netRevenue = profitData.netRevenue || 0;
  const revenueInHand = profitData.revenueInHand || 0;
  const salesMinusPayments = profitData.salesMinusPayments || 0;

  const signed = (value) => `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString()}`;

  return (
    <div className="space-y-6 mb-8">
      {/* Sales & Orders */}
      <div>
        <SectionHeading>{t("Sales & Orders")}</SectionHeading>
        <div className="m-swipe grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <DashboardCard
            icon={Package}
            title={t("Total Orders")}
            value={(profitData.totalAllOrders || 0).toLocaleString()}
            description={t("Orders in selected range")}
            color="purple"
          />
          <DashboardCard
            icon={ShoppingCart}
            title={t("Total Sales")}
            value={`$${(profitData.totalAllOrdersValue || 0).toLocaleString()}`}
            description={t("Sales amount in selected range, before refunds")}
            color="orange"
          />
          <DashboardCard
            icon={Receipt}
            title={t("Total Purchases")}
            value={`$${(profitData.purchasesTotal || 0).toLocaleString()}`}
            description={t("Spent restocking from companies")}
            color="orange"
          />
        </div>
      </div>

      {/* Profit */}
      <div>
        <SectionHeading>{t("Profit")}</SectionHeading>
        <div className="m-swipe grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <DashboardCard
            icon={TrendingUp}
            title={t("Realized Profit")}
            value={`$${(profitData.realProfit || 0).toLocaleString()}`}
            description={t("Profit on orders already paid")}
            color="green"
          />
          <DashboardCard
            icon={TrendingUp}
            title={t("Expected Profit")}
            value={`$${(profitData.expectedProfit || 0).toLocaleString()}`}
            description={t("Profit still to come from unpaid orders")}
            color="blue"
          />
          <DashboardCard
            icon={Scale}
            title={t("Unpaid by customers")}
            value={signed(salesMinusPayments)}
            description={t("Sales minus refunds minus cash collected")}
            color={salesMinusPayments < 0 ? "red" : "yellow"}
          />
        </div>
      </div>

      {/* Cash Flow */}
      <div>
        <SectionHeading>{t("Cash Flow")}</SectionHeading>
        <div className="m-swipe grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <DashboardCard
            icon={netRevenue < 0 ? TrendingDown : TrendingUp}
            title={t("Sales − Purchases")}
            value={signed(netRevenue)}
            description={t("Sales minus refunds minus purchases (can be negative)")}
            color={netRevenue < 0 ? "red" : "green"}
          />
          <DashboardCard
            icon={PiggyBank}
            title={t("After Disbursements")}
            value={signed(revenueInHand)}
            description={t("Sales − Purchases minus disbursements (can be negative)")}
            color={revenueInHand < 0 ? "red" : "green"}
          />
          <DashboardCard
            icon={Wallet}
            title={t("Cash Collected")}
            value={`$${(profitData.paymentsCollected || 0).toLocaleString()}`}
            description={t("Customer payments plus walk-in cash, minus walk-in refunds")}
            color="blue"
          />
        </div>
      </div>
    </div>
  );
};

export default SummaryCards;
