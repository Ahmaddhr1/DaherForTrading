// The colours offered in Settings > Appearance: an accent for light mode and a
// whole theme for dark mode. They take effect through app/palettes.css (the
// default accent is in globals.css); the values here only draw the picker -
// for a dark theme: page, menu, card, button.
export const PALETTES = {
  light: [
    { id: "navy", label: "Navy", color: "#080833", text: "#ffffff" },
    { id: "burgundy", label: "Burgundy", color: "#9f1239", text: "#ffffff" },
    { id: "orange", label: "Orange", color: "#f79a2e", text: "#1a1206" },
  ],
  dark: [
    { id: "navy", label: "Navy, blue & orange", colors: ["#050814", "#0d1533", "#0a112b", "#f79a2e"] },
    { id: "mono", label: "Black & white", colors: ["#000000", "#000000", "#0f0f0f", "#ffffff"] },
    { id: "ember", label: "Black, white & orange", colors: ["#000000", "#000000", "#0f0f0f", "#f79a2e"] },
  ],
};

// Per device, like next-themes' own "theme" key.
export const paletteKey = (mode) => `invento_palette_${mode}`;

// Runs inline at the top of <body>, before the first paint. An unknown value
// simply matches no CSS, so the default theme shows.
export const PALETTE_SCRIPT = `try{["light","dark"].forEach(function(m){var v=localStorage.getItem("invento_palette_"+m);if(v)document.documentElement.setAttribute("data-"+m,v)})}catch(e){}`;
