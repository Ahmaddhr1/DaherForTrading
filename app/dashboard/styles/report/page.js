import PageShell from "@/components/PageShell";
import { notFound } from "next/navigation";
import { isEnabled } from "@/modules/server";
import OptionReport from "@/modules/variants/ui/OptionReport";

export default function SizesReportPage() {
  if (!isEnabled("variants")) notFound();
  return (
    <PageShell>
      <OptionReport />
    </PageShell>
  );
}
