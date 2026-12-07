// components/dashboard/DashboardCard.jsx
"use client";

import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import InfoTip from "./InfoTip";

const DashboardCard = ({ title, value, description, color, icon: Icon, info, delta }) => {
  const colorClasses = {
    green: "text-green-600",
    blue: "text-blue-600",
    purple: "text-purple-600",
    orange: "text-orange-600",
    red: "text-red-600",
    yellow: "text-yellow-600",
  };

  const iconBg = {
    green: "bg-green-100 dark:bg-green-900/30 text-green-600",
    blue: "bg-blue-100 dark:bg-blue-900/30 text-blue-600",
    purple: "bg-purple-100 dark:bg-purple-900/30 text-purple-600",
    orange: "bg-orange-100 dark:bg-orange-900/30 text-orange-600",
    red: "bg-red-100 dark:bg-red-900/30 text-red-600",
    yellow: "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600",
  };

  return (
    <Card className="shadow-sm border-gray-200 dark:border-gray-800 h-full">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide truncate">
                {title}
              </p>
              <InfoTip text={info} />
            </div>
            <div className={`text-2xl font-bold mt-1 ${colorClasses[color] || "text-gray-900 dark:text-gray-100"}`}>
              {value}
            </div>
            {delta && (
              <p
                title={delta.title}
                className={`mt-1 text-xs font-semibold ${delta.tone === "good" ? "text-green-600" : delta.tone === "bad" ? "text-red-600" : "text-gray-500"}`}
              >
                {delta.text}
              </p>
            )}
            {description && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{description}</p>
            )}
          </div>
          {Icon && (
            <div className={`p-2 rounded-lg shrink-0 ${iconBg[color] || "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400"}`}>
              <Icon className="h-4 w-4" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default DashboardCard;
