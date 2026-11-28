import NotFoundView from "@/components/NotFoundView";

export const metadata = { title: "Page not found · Invento" };

// Any address that doesn't exist.
export default function NotFound() {
  return <NotFoundView />;
}
