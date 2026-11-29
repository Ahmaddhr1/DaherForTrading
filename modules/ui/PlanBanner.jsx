"use client";
// A bar at the top of the dashboard that counts down the subscription (set by
// INVENTO_PLAN_EXPIRES) and, once it has ended, says the app is read-only.
// Owners see the reminders; everyone sees the read-only notice.
import { AlertTriangle, Clock, Lock } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { useIsOwner } from "@/core/platform/useIsOwner";
import { useModules } from "../ModulesProvider";
import { contactHref } from "../contact";

export function PlanBanner() {
  const t = useT();
  const { plan } = useModules();
  const { isOwner } = useIsOwner();
  const s = plan.status;
  if (!s || s.state === "none" || s.state === "active") return null;
  if (s.state !== "expired" && !isOwner) return null;

  const tone = s.state === "expired" ? "red" : s.state === "grace" ? "orange" : "amber";
  const Icon = s.state === "expired" ? Lock : s.state === "grace" ? AlertTriangle : Clock;
  const text =
    s.state === "expired"
      ? t("Your subscription ended on {0}. Your data is safe and you can still view everything, but changes are turned off until you renew.", { 0: s.date })
      : s.state === "grace"
        ? t("Your subscription ended on {0}. Everything keeps working for {1} more day(s). Renew to avoid interruption.", { 0: s.date, 1: s.graceDaysLeft })
        : t("Your subscription ends on {0} ({1} day(s) left). Contact us to renew.", { 0: s.date, 1: s.daysLeft });
  const href = contactHref(plan.contact);
  const colors = {
    red: "border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200",
    orange: "border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-900 dark:bg-orange-950/50 dark:text-orange-200",
    amber: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200",
  }[tone];
  return (
    <div role="status" className={`mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-4 py-3 text-sm ${colors}`}>
      <Icon className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">{text}</span>
      {href && (
        <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="shrink-0 rounded-md bg-white/70 px-3 py-1 font-semibold underline-offset-2 hover:underline dark:bg-black/30">
          {t("Renew")}
        </a>
      )}
    </div>
  );
}
