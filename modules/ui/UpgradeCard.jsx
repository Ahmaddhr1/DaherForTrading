"use client";
// Shown instead of a page whose module isn't in the customer's pack
// (e.g. Settings -> Website on Starter): what the pack adds and how to upgrade.
import { Lock, Sparkles, ArrowRight } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useModules } from "../ModulesProvider";
import { MODULES } from "../registry";
import { PACKS } from "../packs";
import { contactHref } from "../contact";

export function UpgradeCard({ moduleId }) {
  const t = useT();
  const { plan } = useModules();
  const mod = MODULES[moduleId];
  const href = contactHref(plan.contact);
  return (
    <div className="mx-auto max-w-xl py-10">
      <Card className="shadow-sm border-amber-200 dark:border-amber-900">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <Lock className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">{t("{0} is part of the Business pack", { 0: t(mod?.name || "This feature") })}</CardTitle>
          <CardDescription>{t("You're on the {0} pack.", { 0: plan.packName })}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 text-center">
          {mod?.description && <p className="text-sm text-gray-600 dark:text-gray-300">{t(mod.description)}</p>}
          <p className="flex items-center justify-center gap-2 text-sm font-medium">
            <Sparkles className="h-4 w-4 text-amber-600" />
            {t(PACKS.business.summary)}
          </p>
          {href ? (
            <Button asChild className="gap-2">
              <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer">
                {t("Upgrade to Business")}
                <ArrowRight className="rtl-flip h-4 w-4" />
              </a>
            </Button>
          ) : (
            <p className="text-sm text-gray-500">{t("Contact us to upgrade your pack.")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
