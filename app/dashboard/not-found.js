import NotFoundView from "@/components/NotFoundView";

// Inside the dashboard (a deleted record, or an add-on page this edition
// doesn't have): keep the menu and show the message in the content area.
export default function DashboardNotFound() {
  return <NotFoundView inDashboard />;
}
