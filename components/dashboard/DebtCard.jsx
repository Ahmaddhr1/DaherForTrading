// components/dashboard/DebtCard.jsx
"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import InfoTip from "./InfoTip";
import { Skeleton } from "@/components/ui/skeleton";
import { CreditCard } from "lucide-react";

const fetchDebtData = async () => {
  const response = await axios.get("/api/dashboard/debts");
  return response.data;
};

const DebtCard = () => {
  const t = useT();
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-debt"],
    queryFn: fetchDebtData,
  });

  if (error) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="text-red-500">{t("Error loading debt data")}</div>
        </CardContent>
      </Card>
    );
  }

  const totalDebt = data?.totalDebt || 0;

  return (
    <Card className="shadow-sm border-gray-200 dark:border-gray-800 h-full">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-lg font-medium">
          <CreditCard className="h-5 w-5 text-primary" />
          {t("Total Debt")}
          <InfoTip text={t("Sum of what every customer currently owes: their orders minus their payments. Always the current balance, not limited by the date filter.")} />
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-8 w-32" />
        ) : (
          <>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              ${totalDebt.toLocaleString()}
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{t("Amount owed by customers")}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default DebtCard;