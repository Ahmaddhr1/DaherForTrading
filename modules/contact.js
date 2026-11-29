// INVENTO_SUPPORT_CONTACT can be a link, an email address or a phone number;
// this turns it into something an <a href> can open.
export function contactHref(value) {
  const v = String(value || "").trim();
  if (!v) return "";
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  if (v.includes("@")) return `mailto:${v}`;
  const digits = v.replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : "";
}
