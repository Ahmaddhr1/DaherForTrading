import PageShell from "@/components/PageShell";
import { notFound } from "next/navigation";
import { isEnabled, isLockedByPack } from "@/modules/server";
import WebsiteSettings from "@/modules/store/ui/WebsiteSettings";
import { UpgradeCard } from "@/modules/ui/UpgradeCard";

export default function WebsitePage() {
  if (isLockedByPack("store")) return <UpgradeCard moduleId="store" />; // Starter pack: show what Business adds
  if (!isEnabled("store")) notFound();
  return (
    <PageShell>
      <WebsiteSettings />
    </PageShell>
  );
}
