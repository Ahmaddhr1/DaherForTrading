"use client";
// Tells client components which edition/modules this deployment runs. The
// root layout reads the env vars on the server and passes the result in, so
// there's no extra request and no NEXT_PUBLIC_ build-time variable.
import { createContext, useContext, useMemo } from "react";
import { EDITIONS, fieldSections, listsFor, lockedNavFor, navFor } from "./registry";

const NO_PLAN = { pack: "business", packName: "Business", packSummary: "", locked: [], status: { state: "none" }, contact: "" };
const ModulesContext = createContext({ edition: "base", modules: ["expiry"], plan: NO_PLAN });

export function ModulesProvider({ edition = "base", modules = [], plan = NO_PLAN, children }) {
  const value = useMemo(() => ({ edition, modules, plan }), [edition, modules, plan]);
  return <ModulesContext.Provider value={value}>{children}</ModulesContext.Provider>;
}

export function useModules() {
  const { edition, modules, plan } = useContext(ModulesContext);
  return useMemo(
    () => ({
      edition,
      editionName: EDITIONS[edition]?.name || "Invento",
      modules,
      plan,
      has: (id) => modules.includes(id),
      sections: fieldSections(modules),
      lists: listsFor(modules),
      nav: navFor(modules),
      lockedNav: lockedNavFor(plan.locked),
    }),
    [edition, modules, plan]
  );
}

export function useModule(id) {
  return useContext(ModulesContext).modules.includes(id);
}
