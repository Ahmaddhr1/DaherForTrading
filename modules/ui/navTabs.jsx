"use client";
// Adds the enabled modules' pages (Styles, Serials & Warranty...) to the
// core navigation tabs, as children of their parent tab (e.g. Products).
import { useMemo } from "react";
import { Shirt, ScanLine, Puzzle, BarChart3, Globe, Lock } from "lucide-react";
import { useModules } from "../ModulesProvider";

const ICONS = { Shirt, ScanLine, BarChart3, Globe };

export function useModuleTabs(tabs) {
  const { nav, lockedNav } = useModules();
  return useMemo(() => {
    const all = [...nav, ...lockedNav];
    if (!all.length) return tabs;
    return tabs.map((tab) => {
      const extra = all.filter((n) => n.parent === tab.label);
      if (!extra.length) return tab;
      const Icon = (n) => (n.locked ? Lock : ICONS[n.icon] || Puzzle);
      const children = extra.map((n) => {
        const I = Icon(n);
        // A page from a pack the customer doesn't have: listed with a lock; it opens an upgrade card.
        return { label: n.label, path: n.path, icon: <I />, permission: n.permission, ownerOnly: n.locked ? true : undefined };
      });
      return { ...tab, children: [...(tab.children || []), ...children] };
    });
  }, [tabs, nav, lockedNav]);
}

// Labels of module pages that belong to a mobile bottom-bar section.
export function useModuleNavLabels(parent) {
  const { nav, lockedNav } = useModules();
  return [...nav, ...lockedNav].filter((n) => n.parent === parent).map((n) => n.label);
}
