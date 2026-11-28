import { notFound } from "next/navigation";

// Any unknown address under /dashboard shows the 404 inside the dashboard
// (menu included) instead of the full-screen one.
export default function MissingDashboardPage() {
  notFound();
}
