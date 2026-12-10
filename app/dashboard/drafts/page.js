"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FileText } from "lucide-react";
import DraftOrders from "../orders/components/DraftOrders";

const DraftsPage = () => {
  const t = useT();
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
      <div className="container mx-auto px-4">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-primary text-primary-foreground rounded-lg">
              <FileText className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">{t("Draft Orders")}</h1>
              <p className="text-gray-600 dark:text-gray-400">
                {t(
                  "Orders started from the product cart, awaiting a customer and/or finalization"
                )}
              </p>
            </div>
          </div>
        </div>

        <Card className="shadow-sm border-gray-200 dark:border-gray-800">
          <CardHeader>
            <CardTitle className="text-xl">{t("Drafts")}</CardTitle>
            <CardDescription>
              {t("Link a customer, continue editing, finalize into a real order, or delete")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DraftOrders />
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default DraftsPage;
