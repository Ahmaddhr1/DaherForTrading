// Barcode labels -> printer commands for thermal label printers.
//   TSPL: Xprinter, TSC, Gprinter, HPRT, iDPRT and most other label printers
//   ZPL:  Zebra
// Each label is rendered as a black-and-white bitmap at 203 dpi (8 dots/mm),
// so Arabic names and the exact on-screen layout print as they look.
import { toCanvas } from "html-to-image";

export const DOTS_PER_MM = 8; // 203 dpi
export const LABEL_LANGUAGES = [
  { key: "escpos", label: "Receipt style (ESC/POS) - same as invoices" },
  { key: "tspl", label: "TSPL (Xprinter, TSC, Gprinter...)" },
  { key: "zpl", label: "ZPL (Zebra)" },
];

// Renders one label element to a canvas of exactly w x h mm in printer dots.
export async function labelCanvas(el, widthMm, heightMm) {
  try {
    await document.fonts?.ready;
  } catch {}
  const w = widthMm * DOTS_PER_MM;
  const rect = el.getBoundingClientRect();
  const src = await toCanvas(el, { backgroundColor: "#ffffff", pixelRatio: w / (rect.width || w), cacheBust: true });
  const c = document.createElement("canvas");
  c.width = Math.round(widthMm * DOTS_PER_MM);
  c.height = Math.round(heightMm * DOTS_PER_MM);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

// 1 bit per dot, rows padded to whole bytes; `black` is the bit value for ink.
function packBits(canvas, black) {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  const bytesPerRow = Math.ceil(width / 8);
  const out = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y++) {
    for (let bx = 0; bx < bytesPerRow; bx++) {
      let byte = black ? 0x00 : 0xff;
      for (let bit = 0; bit < 8; bit++) {
        const x = bx * 8 + bit;
        if (x >= width) continue;
        const i = (y * width + x) * 4;
        const dark = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] < 160;
        if (dark) byte = black ? byte | (0x80 >> bit) : byte & ~(0x80 >> bit);
      }
      out[y * bytesPerRow + bx] = byte;
    }
  }
  return { bytes: out, bytesPerRow, height };
}

const ascii = (s) => new TextEncoder().encode(s);
function concat(parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// TSPL: in BITMAP data a 0 bit prints black. `invert` flips it for the few
// printers that read it the other way round.
export function tsplLabel(canvas, { widthMm, heightMm, gapMm = 2, copies = 1, invert = false }) {
  const { bytes, bytesPerRow, height } = packBits(canvas, invert);
  return concat([
    ascii(`SIZE ${widthMm} mm,${heightMm} mm\r\nGAP ${gapMm} mm,0 mm\r\nDIRECTION 1\r\nREFERENCE 0,0\r\nCLS\r\n`),
    ascii(`BITMAP 0,0,${bytesPerRow},${height},0,`),
    bytes,
    ascii(`\r\nPRINT 1,${Math.max(1, copies)}\r\n`),
  ]);
}

// ZPL: ^GFA graphic, 1 bit = black, hex encoded.
export function zplLabel(canvas, { copies = 1, invert = false }) {
  const { bytes, bytesPerRow } = packBits(canvas, !invert);
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0").toUpperCase();
  return ascii(
    `^XA^PW${canvas.width}^LL${canvas.height}^LH0,0^FO0,0^GFA,${bytes.length},${bytes.length},${bytesPerRow},${hex}^FS^PQ${Math.max(1, copies)}^XZ\r\n`
  );
}

// ESC/POS raster ("GS v 0"), exactly like receipts: works on receipt printers
// and "Generic / Text Only" queues that understand ESC/POS image data.
export function escposLabel(canvas, { copies = 1 }) {
  const MAX = 576; // 80mm printer, 203 dpi
  let src = canvas;
  if (canvas.width > MAX) {
    src = document.createElement("canvas");
    src.width = MAX;
    src.height = Math.round((canvas.height * MAX) / canvas.width);
    const x = src.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#fff";
    x.fillRect(0, 0, src.width, src.height);
    x.drawImage(canvas, 0, 0, src.width, src.height);
  }
  const { bytes, bytesPerRow, height } = packBits(src, true);
  const one = [new Uint8Array([0x1b, 0x61, 0x01])]; // centre
  for (let y0 = 0; y0 < height; y0 += 128) {
    const lines = Math.min(128, height - y0);
    one.push(new Uint8Array([0x1d, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8, lines & 0xff, lines >> 8]));
    one.push(bytes.subarray(y0 * bytesPerRow, (y0 + lines) * bytesPerRow));
  }
  one.push(new Uint8Array([0x1b, 0x64, 0x03, 0x1d, 0x56, 0x42, 0x00])); // feed, then cut after EVERY label copy
  const label = concat(one);
  return concat(Array.from({ length: Math.max(1, copies) }, () => label));
}

export async function labelsToCommands(elements, { language = "escpos", widthMm, heightMm, copies = 1, invert = false }) {
  const parts = [];
  for (const el of elements) {
    // A label can carry its own count (data-copies), e.g. 3 of size S and 5 of M.
    const own = Number(el.dataset?.copies);
    const copiesHere = Number.isFinite(own) && own > 0 ? own : copies;
    const canvas = await labelCanvas(el, widthMm, heightMm);
    if (language === "escpos") {
      parts.push(escposLabel(canvas, { copies: copiesHere }));
      continue;
    }
    parts.push(language === "zpl" ? zplLabel(canvas, { copies: copiesHere, invert }) : tsplLabel(canvas, { widthMm, heightMm, copies: copiesHere, invert }));
  }
  if (language === "escpos") return concat([new Uint8Array([0x1b, 0x40]), ...parts]);
  return concat(parts);
}
