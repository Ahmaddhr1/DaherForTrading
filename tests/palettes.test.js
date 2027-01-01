// Every colour theme must stay readable: button text, links and body text
// reach the 4.5:1 contrast ratio on the surfaces they are used on.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PALETTES } from "@/core/shared/palettes";

const css = readFileSync("app/palettes.css", "utf8");
const vars = (selector) => {
  const at = css.indexOf(`  ${selector} {`);
  if (at < 0) return null;
  return Object.fromEntries([...css.slice(at, css.indexOf("}", at)).matchAll(/--([\w-]+): (#\w{6});/g)].map((m) => [m[1], m[2]]));
};
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("colour themes", () => {
  const base = vars("html.dark");
  it.each(PALETTES.dark.map((p) => p.id))("dark %s is readable", (id) => {
    const v = { ...base, ...(vars(`html.dark[data-dark="${id}"]`) || {}) };
    const pairs = [["primary-foreground", "primary"]];
    for (const surface of ["background", "card", "muted", "sidebar"]) pairs.push(["primary", surface], ["foreground", surface], ["muted-foreground", surface]);
    for (const [text, surface] of pairs) expect(ratio(v[text], v[surface]), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
  });

  it.each(PALETTES.light)("light accent $id works as button and as text", ({ id, color, text }) => {
    // The default accent is the one in globals.css.
    const v = id === "navy" ? { primary: color } : vars(`html[data-light="${id}"]:not(.dark)`);
    expect(v.primary).toBe(color);
    const tint = "#" + [1, 3, 5].map((i) => Math.round(parseInt(color.slice(i, i + 2), 16) * 0.1 + 255 * 0.9).toString(16).padStart(2, "0")).join("");
    for (const surface of ["#ffffff", "#f5f5f5", tint]) expect(ratio(v["primary-ink"] || color, surface), surface).toBeGreaterThanOrEqual(4.5);
    // globals.css gives the button text #fafafa unless the accent sets its own.
    expect(ratio(v["primary-foreground"] || "#fafafa", color), "button text").toBeGreaterThanOrEqual(4.5);
    expect(ratio(text, color), "picker tick").toBeGreaterThanOrEqual(4.5);
  });
});
