"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Check } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { PALETTES, paletteKey } from "@/core/shared/palettes";

const LINE = "rgb(128 128 128 / 0.35)"; // the same on every preview, whatever theme is on

// A miniature of the app in the theme's own colours: menu, card and button.
function Preview({ colors: [page, menu, card, button] }) {
  return (
    <span aria-hidden="true" className="flex h-20 w-full overflow-hidden rounded-md border" style={{ background: page, borderColor: LINE }}>
      <span className="flex w-1/4 flex-col gap-1.5 border-e pt-3" style={{ background: menu, borderColor: LINE }}>
        <span className="h-3 w-full" style={{ background: button }} />
        <span className="mx-1.5 h-1 rounded bg-gray-500/50" />
        <span className="mx-1.5 h-1 rounded bg-gray-500/50" />
      </span>
      <span className="flex flex-1 flex-col justify-between p-2">
        <span className="h-8 rounded border" style={{ background: card, borderColor: LINE }} />
        <span className="h-4 w-1/2 self-end rounded" style={{ background: button }} />
      </span>
    </span>
  );
}

// The accent for light mode and the theme for dark mode. Picking one also
// switches to its mode.
export function PalettePicker() {
  const t = useT();
  const { resolvedTheme, setTheme } = useTheme();
  const [chosen, setChosen] = useState(null);

  // The saved choice is only known in the browser.
  useEffect(() => {
    const saved = (mode) => {
      const id = document.documentElement.getAttribute(`data-${mode}`);
      return PALETTES[mode].some((p) => p.id === id) ? id : PALETTES[mode][0].id;
    };
    setChosen({ light: saved("light"), dark: saved("dark") });
  }, []);

  const pick = (mode, id) => {
    document.documentElement.setAttribute(`data-${mode}`, id);
    try { localStorage.setItem(paletteKey(mode), id); } catch {}
    setChosen((cur) => ({ ...cur, [mode]: id }));
    setTheme(mode);
  };

  const isOn = (mode, id) => !!chosen && resolvedTheme === mode && chosen[mode] === id;
  const ring = (on) =>
    `rounded-lg border text-start text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? "ring-2 ring-primary" : "hover:bg-muted"}`;

  return (
    <div className="mt-5 space-y-5">
      <div role="group" aria-label={t("Light")}>
        <p className="mb-2 text-sm font-medium">{t("Light")}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {PALETTES.light.map((p) => {
            const on = isOn("light", p.id);
            return (
              <button key={p.id} type="button" aria-pressed={on} onClick={() => pick("light", p.id)} className={`flex items-center gap-2 p-2 ${ring(on)}`}>
                <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border" style={{ background: p.color, color: p.text, borderColor: LINE }}>
                  {on && <Check className="h-4 w-4" />}
                </span>
                {t(p.label)}
              </button>
            );
          })}
        </div>
      </div>
      <div role="group" aria-label={t("Dark")}>
        <p className="mb-2 text-sm font-medium">{t("Dark")}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {PALETTES.dark.map((p) => {
            const on = isOn("dark", p.id);
            return (
              <button key={p.id} type="button" aria-pressed={on} onClick={() => pick("dark", p.id)} className={`p-2 ${ring(on)}`}>
                <Preview colors={p.colors} />
                <span className="mt-2 flex items-start justify-between gap-1">
                  {t(p.label)}
                  {on && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
