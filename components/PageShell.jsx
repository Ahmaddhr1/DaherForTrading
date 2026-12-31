// The standard dashboard page frame (background, width, padding), so every
// page fills the same area instead of some being narrow and centered.
export default function PageShell({ children }) {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
      <div className="container mx-auto px-4">{children}</div>
    </div>
  );
}
