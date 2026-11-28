// Client for the Invento Print Helper (print-helper/ in this repo): a small
// program on the shop's Windows PC that listens on 127.0.0.1 and sends raw
// printer commands through the printer's own Windows driver. It needs no
// WebUSB/Web Serial and avoids the "Windows is using this printer's driver"
// problem. Browsers allow an https page to call http://127.0.0.1.
export const HELPER_URL = "http://127.0.0.1:17777";

let cache = { at: 0, printers: null };

async function call(path, init = {}, timeoutMs = 1500) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(HELPER_URL + path, { ...init, signal: ctl.signal });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Print helper error ${res.status}`);
    return body;
  } finally {
    clearTimeout(timer);
  }
}

// Printers the helper sees, or [] when it isn't running. Cached a few
// seconds so opening a printer menu doesn't wait on a closed port each time.
export async function helperPrinters({ fresh = false } = {}) {
  if (typeof window === "undefined") return [];
  if (!fresh && cache.printers && Date.now() - cache.at < 5000) return cache.printers;
  try {
    const body = await call("/printers");
    cache = { at: Date.now(), printers: Array.isArray(body.printers) ? body.printers : [] };
  } catch {
    cache = { at: Date.now(), printers: [] };
  }
  return cache.printers;
}

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function helperPrint(printerName, bytes, title = "Invento") {
  await call(
    "/print",
    { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ printer: printerName, title, data: toBase64(bytes) }) },
    30000
  );
}
