// Phone numbers as people type them ("76 522 837", "03-123456",
// "+961 70 555 111") turned into what WhatsApp and the customer list need.
// `cc` is the business's country calling code (Settings -> Business,
// default 961).

export const digitsOf = (phone) => String(phone ?? "").replace(/\D/g, "");

// The number as it's dialed inside the country: no country code, no leading 0.
export function localNumber(phone, cc = "961") {
  let d = digitsOf(phone);
  if (d.startsWith("00")) d = d.slice(2);
  else if (String(phone ?? "").trim().startsWith("+") === false && d.startsWith("0")) d = d.replace(/^0+/, "");
  if (cc && d.startsWith(cc) && d.length > cc.length + 6) d = d.slice(cc.length);
  return d.replace(/^0+/, "");
}

// Full international number for wa.me links ("96176522837").
export function intlNumber(phone, cc = "961") {
  const raw = String(phone ?? "").trim();
  const d = digitsOf(raw);
  if (!d) return "";
  if (raw.startsWith("+")) return d;
  if (d.startsWith("00")) return d.slice(2);
  return `${cc}${localNumber(raw, cc)}`;
}

export function whatsappLink(phone, text, cc = "961") {
  const n = intlNumber(phone, cc);
  if (!n) return null;
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
