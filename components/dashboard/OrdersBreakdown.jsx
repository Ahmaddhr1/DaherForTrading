// components/dashboard/OrdersBreakdown.jsx
"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import DashboardCard from "./DashboardCard";
import { Skeleton } from "@/components/ui/skeleton";

const fetchOrdersData = async (range, startDate, endDate) => {
  const response = await axios.get("/api/dashboard/profit", {
    params: { range, startDate: startDate || undefined, endDate: endDate || undefined },
  });
  return response.data;
};

const OrdersBreakdown = ({ range = "all", startDate, endDate }) => {
  const t = useT();
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-orders", range, startDate, endDate],
    queryFn: () => fetchOrdersData(range, startDate, endDate),
  });

  if (error) {
    return <div className="text-red-500">{t("Error loading orders data")}</div>;
  }

  const ordersData = data?.data?.selected || {};

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-5 lg:grid-rows-2 gap-3 sm:gap-4 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-3 lg:[&>*:first-child]:row-span-2 lg:[&>*:not(:first-child)]:col-span-2">
        {[1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-32 rounded-lg" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 lg:grid-rows-2 gap-3 sm:gap-4 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-3 lg:[&>*:first-child]:row-span-2 lg:[&>*:not(:first-child)]:col-span-2">
      <DashboardCard
        big
        title={t("Paid Orders")}
        info={t("Orders fully paid in the range, including orders that received enough account payments. The amount below is their total value.")}
        value={(ordersData.paidOrdersCount || 0).toLocaleString()}
        description={`$${(ordersData.paidOrdersTotal || 0).toLocaleString()}`}
        
      />

      <DashboardCard
        title={t("Pending Orders")}
        info={t("Orders with nothing paid yet. The amount below is their total value.")}
        value={(ordersData.pendingOrdersCount || 0).toLocaleString()}
        description={`$${(ordersData.pendingOrdersTotal || 0).toLocaleString()}`}
        
      />

      <DashboardCard
        title={t("Partial Orders")}
        info={t("Orders that are partly paid. The amount below is their total value, not just the paid part.")}
        value={(ordersData.partialOrdersCount || 0).toLocaleString()}
        description={`$${(ordersData.partialOrdersTotal || 0).toLocaleString()}`}
        
      />
    </div>
  );
};

export default OrdersBreakdown;
