import { notFound } from "next/navigation";
import { isEnabled } from "@/modules/server";
import WebsiteSettings from "@/modules/store/ui/WebsiteSettings";

export default function WebsitePage() {
  if (!isEnabled("store")) notFound();
  return <WebsiteSettings />;
}
