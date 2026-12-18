"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { ThemeProvider } from "@/components/theme-provider";
import { LangProvider } from "@/core/shared/i18n/LangProvider";

export default function Providers({ children, lang = "en" }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Run requests even with no connection, so a screen can fall back to
          // the offline copy instead of waiting forever; and don't retry for
          // seconds when the device is known to be offline.
          queries: { networkMode: "always", retry: (n) => (typeof navigator !== "undefined" && navigator.onLine === false ? false : n < 3) },
          mutations: { networkMode: "always" },
        },
      })
  );

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <LangProvider lang={lang}>{children}</LangProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
