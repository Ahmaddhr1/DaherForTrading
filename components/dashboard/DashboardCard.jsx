// components/dashboard/DashboardCard.jsx
"use client";

import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import InfoTip from "./InfoTip";

// One look for every card: neutral number, the app's primary colour for the
// icon. `big` is the lead card of a row (larger number); the rest are small.
const DashboardCard = ({ title, value, description, icon: Icon, info, delta, big = false }) => {
  return (
    <Card className="shadow-sm border-gray-200 dark:border-gray-800 h-full">
      <CardContent className={big ? "p-5 sm:p-6 h-full flex flex-col justify-center" : "p-3.5 sm:p-4"}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p
                className={`font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide ${
                  big ? "text-xs sm:text-sm" : "text-[11px] sm:text-xs line-clamp-2"
                }`}
              >
                {title}
              </p>
              <InfoTip text={info} />
            </div>
            <div className={big ? "" : "lg:flex lg:items-end lg:gap-3"}>
            <div
              className={`font-bold text-gray-900 dark:text-gray-100 tabular-nums break-words ${
                big ? "text-5xl sm:text-6xl lg:text-7xl mt-3" : "text-2xl sm:text-3xl mt-1.5"
              }`}
            >
              {value}
            </div>
            {!big && description && (
              <p className="hidden lg:block text-xs text-gray-500 dark:text-gray-400 pb-1">{description}</p>
            )}
            </div>
            {delta && (
              <p
                title={delta.title}
                className={`mt-1.5 font-semibold ${big ? "text-sm" : "text-xs"} ${
                  delta.tone === "good" ? "text-green-600" : delta.tone === "bad" ? "text-red-600" : "text-gray-500"
                }`}
              >
                {delta.text}
              </p>
            )}
            {description && (
              <p className={`text-gray-500 dark:text-gray-400 mt-1 ${big ? "text-sm" : "text-xs lg:hidden"}`}>{description}</p>
            )}
          </div>
          {Icon && (
            <div className={`rounded-lg shrink-0 bg-primary text-primary-foreground ${big ? "p-2.5" : "p-1.5 hidden sm:block"}`}>
              <Icon className={big ? "h-5 w-5" : "h-4 w-4"} />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

// A row of cards: a big one beside two small ones (on top of them on a phone).
export const CARD_ROW =
  "grid grid-cols-2 lg:grid-rows-2 gap-3 sm:gap-4 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-1 lg:[&>*:first-child]:row-span-2";

// The same row while it loads, each box the size of the card it stands for.
// `compared`: the cards also get a "vs previous period" line.
export const CardRowSkeleton = ({ compared = false }) => {
  const small = `rounded-xl ${compared ? "h-52 lg:h-40" : "h-44 lg:h-35"}`;
  return (
    <div className={CARD_ROW}>
      <Skeleton className={`rounded-xl lg:h-full ${compared ? "h-54" : "h-48"}`} />
      <Skeleton className={small} />
      <Skeleton className={small} />
    </div>
  );
};

export default DashboardCard;
