"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import React, { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Package, Clock, DollarSign, ListOrdered, Globe, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useOnlineOrders } from "@/modules/store/ui/OnlineOrderAlerts";
import AllOrders from "./components/AllOrders";
import TodaysOrders from "./components/TodaysOrders";
import PendingOrders from "./components/PendingOrders";
import PartiallyPaidOrders from "./components/PartiallyPaidOrders";

const OrdersPage = () => {
  const t = useT();
  const [activeTab, setActiveTab] = useState("all");
  // The number on the Orders tab counts online orders - they wait in
  // Drafts (not in these lists) until they're finalized, so say so here.
  const { count: onlineWaiting, latest } = useOnlineOrders();

  const renderActiveComponent = () => {
    switch (activeTab) {
      case "all":
        return <AllOrders />;
      case "today":
        return <TodaysOrders />;
      case "pending":
        return <PendingOrders />;
      case "partially-paid":
        return <PartiallyPaidOrders />;
      default:
        return <AllOrders />;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
      <div className="container mx-auto px-4">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-primary text-primary-foreground rounded-lg">
              <Package className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">{t("Orders Management")}</h1>
              <p className="text-gray-600 dark:text-gray-400">{t("View and manage all customer orders")}</p>
            </div>
          </div>
        </div>

        {onlineWaiting > 0 && (
          <Link
            href="/dashboard/drafts"
            className="mb-6 flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 p-4 text-violet-900 transition hover:border-violet-400 hover:bg-violet-100 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-100"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-violet-600 text-white">
              <Globe className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                {onlineWaiting === 1 ? t("1 online order is waiting in Drafts") : t("{0} online orders are waiting in Drafts", { 0: onlineWaiting })}
              </span>
              <span className="block text-sm opacity-80">
                {latest?.[0] ? t("Newest: {0}. ", { 0: latest[0].name }) : ""}
                {t("They show in Drafts, not in these lists, until you confirm and finalize them.")}
              </span>
            </span>
            <span className="hidden items-center gap-1 whitespace-nowrap text-sm font-semibold sm:inline-flex">
              {t("Open drafts")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </span>
          </Link>
        )}

        <Card className="shadow-sm border-gray-200 dark:border-gray-800">
          <CardHeader>
            <CardTitle className="text-xl">{t("Order Overview")}</CardTitle>
            <CardDescription>
              {t("Browse all orders, or narrow down by payment status and timeline")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-6">
              <TabsList className="grid grid-cols-1 sm:grid-cols-4 gap-1 w-full h-auto p-1">
                <TabsTrigger
                  value="all"
                  className="flex flex-row items-center justify-start sm:justify-center gap-2 h-11 sm:h-9 px-3 sm:px-1 text-xs sm:text-sm whitespace-normal sm:whitespace-nowrap"
                >
                  <ListOrdered className="h-4 w-4" />
                  {t("All Orders")}
                </TabsTrigger>
                <TabsTrigger
                  value="today"
                  className="flex flex-row items-center justify-start sm:justify-center gap-2 h-11 sm:h-9 px-3 sm:px-1 text-xs sm:text-sm whitespace-normal sm:whitespace-nowrap"
                >
                  <Package className="h-4 w-4" />
                  {t("Today's Orders")}
                </TabsTrigger>
                <TabsTrigger
                  value="pending"
                  className="flex flex-row items-center justify-start sm:justify-center gap-2 h-11 sm:h-9 px-3 sm:px-1 text-xs sm:text-sm whitespace-normal sm:whitespace-nowrap"
                >
                  <Clock className="h-4 w-4" />
                  {t("Pending")}
                </TabsTrigger>
                <TabsTrigger
                  value="partially-paid"
                  className="flex flex-row items-center justify-start sm:justify-center gap-2 h-11 sm:h-9 px-3 sm:px-1 text-xs sm:text-sm whitespace-normal sm:whitespace-nowrap"
                >
                  <DollarSign className="h-4 w-4" />
                  {t("Partially Paid")}
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {renderActiveComponent()}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default OrdersPage;
