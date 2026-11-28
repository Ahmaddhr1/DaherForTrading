import nodemailer from "nodemailer";
import fs from "fs";
import path from "path";

let transporter = null;

// Who the app's emails come from: SMTP_FROM if set (e.g. "Invento <support@getinvento.app>"),
// otherwise the SMTP login shown with the Invento name.
function senderAddress() {
  const from = (process.env.SMTP_FROM || "").trim();
  if (from) return from;
  return `"Invento" <${(process.env.SMTP_USER || "").trim()}>`;
}

// Lazily built so a missing SMTP config only breaks the backup email path
// (with a clear error) instead of crashing the whole app at import time.
function getTransporter() {
  if (transporter) return transporter;

  // Trimmed: a value pasted into Vercel with a trailing space or newline
  // otherwise fails the login with a confusing "authentication failed".
  const env = (k) => (process.env[k] || "").trim();
  const SMTP_HOST = env("SMTP_HOST"), SMTP_PORT = env("SMTP_PORT"), SMTP_USER = env("SMTP_USER");
  const SMTP_PASS = env("SMTP_PASS"), SMTP_SECURE = env("SMTP_SECURE").toLowerCase();
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    throw new Error(
      "Email is not configured - set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS in your environment."
    );
  }

  const port = SMTP_PORT ? parseInt(SMTP_PORT, 10) : 587;
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    // true for port 465 (implicit TLS), false for 587/25 (STARTTLS).
    // Zoho (support@getinvento.app): smtp.zoho.com, port 465, SMTP_SECURE=true.
    // Port 465 always needs it, so it's on there even if SMTP_SECURE is missing.
    secure: SMTP_SECURE === "true" || port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });

  return transporter;
}

// Emails a backup JSON file as an attachment. `jsonContent` is the raw
// JSON string from core/platform/backup.js's generateBackupPayload() - kept as a
// plain string/attachment rather than re-parsed, so this stays a thin
// "send whatever backup was generated" function.
export async function sendBackupEmail({ to, filename, jsonContent, generatedAt }) {
  const transport = getTransporter();
  const from = senderAddress();

  await transport.sendMail({
    from,
    to,
    subject: `Invento backup - ${new Date(generatedAt).toLocaleDateString()}`,
    text: `Automated Invento backup generated at ${generatedAt}.\n\nThe full backup is attached as ${filename}. Keep it somewhere safe - it can be restored from the Settings page (Import Backup).`,
    attachments: [
      {
        filename,
        content: jsonContent,
        contentType: "application/json",
      },
    ],
  });
}

// Sends the one-time login code used by the email-based 2FA step (see
// app/api/admin/login/route.js). Branded with the app's own icon, inlined
// via a cid attachment so it renders in the email body without depending
// on any external image host.
export async function sendOtpEmail({ to, adminname, code }) {
  const transport = getTransporter();
  const from = senderAddress();
  const logoPath = path.join(process.cwd(), "public", "icons", "icon-512.png");
  const logoBuffer = fs.existsSync(logoPath) ? fs.readFileSync(logoPath) : null;

  await transport.sendMail({
    from,
    to,
    subject: `Your Invento login code: ${code}`,
    text: `Hi ${adminname},\n\nYour Invento login code is: ${code}\n\nThis code expires in 5 minutes. If you didn't try to log in, you can ignore this email.`,
    html: `
      <div style="font-family: Arial, Helvetica, sans-serif; background-color: #f4f4f5; padding: 32px 16px;">
        <div style="max-width: 420px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e5e7eb;">
          <div style="background-color: #0B0B35; padding: 24px; text-align: center;">
            ${logoBuffer ? '<img src="cid:inventologo" alt="Invento" width="48" height="48" style="border-radius: 10px;" />' : ""}
            <div style="color: #ffffff; font-size: 20px; font-weight: bold; margin-top: 12px;">Invento</div>
          </div>
          <div style="padding: 32px 24px; text-align: center;">
            <p style="color: #374151; font-size: 15px; margin: 0 0 8px;">Hi ${adminname},</p>
            <p style="color: #374151; font-size: 15px; margin: 0 0 24px;">Use this code to finish logging in:</p>
            <div style="font-size: 36px; font-weight: bold; letter-spacing: 8px; color: #0B0B35; margin: 0 0 24px;">${code}</div>
            <p style="color: #9ca3af; font-size: 13px; margin: 0;">This code expires in 5 minutes.</p>
            <p style="color: #9ca3af; font-size: 13px; margin: 8px 0 0;">Didn't try to log in? You can safely ignore this email.</p>
          </div>
        </div>
      </div>
    `,
    attachments: logoBuffer
      ? [{ filename: "logo.png", content: logoBuffer, cid: "inventologo" }]
      : [],
  });
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// "New online order" alert for the shop: who ordered, what, the total, and
// a button straight to the order in Invento.
export async function sendNewOrderEmail({ to, shopName, number, name, phone, address, notes, lines, total, link }) {
  const transport = getTransporter();
  const money = (n) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const rows = lines
    .map((l) => `<tr><td style="padding:8px 0;color:#141413;font-size:14px;">${esc(l.quantity)} × ${esc(l.name)}</td><td style="padding:8px 0;text-align:right;color:#141413;font-size:14px;white-space:nowrap;">${money(l.amount)}</td></tr>`)
    .join("");
  await transport.sendMail({
    from: senderAddress(),
    to,
    subject: `New online order #${number} - ${name} - ${money(total)}`,
    text: [
      `New online order #${number}${shopName ? ` on ${shopName}` : ""}`,
      "",
      `${name} · ${phone}`,
      address ? `Address: ${address}` : null,
      notes ? `Note: ${notes}` : null,
      "",
      ...lines.map((l) => `${l.quantity} x ${l.name} - ${money(l.amount)}`),
      `Total: ${money(total)}`,
      "",
      `Open it in Invento: ${link}`,
    ]
      .filter((x) => x !== null)
      .join("\n"),
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;background:#f4f3ee;padding:28px 14px;">
        <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e6e3d9;">
          <div style="background:#141413;padding:20px 24px;color:#fff;">
            <div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;opacity:.7;">${esc(shopName || "Invento")}</div>
            <div style="font-size:20px;font-weight:bold;margin-top:6px;">New online order #${esc(number)}</div>
          </div>
          <div style="padding:22px 24px;">
            <p style="margin:0;font-size:16px;font-weight:bold;color:#141413;">${esc(name)}</p>
            <p style="margin:4px 0 0;font-size:14px;color:#55544f;">${esc(phone)}</p>
            ${address ? `<p style="margin:4px 0 0;font-size:14px;color:#55544f;">${esc(address)}</p>` : ""}
            ${notes ? `<p style="margin:10px 0 0;font-size:14px;color:#55544f;background:#f4f3ee;border-radius:8px;padding:8px 10px;">${esc(notes)}</p>` : ""}
            <table style="width:100%;border-collapse:collapse;margin-top:16px;border-top:1px solid #e6e3d9;">${rows}
              <tr><td style="padding:12px 0 0;border-top:1px solid #e6e3d9;font-weight:bold;font-size:16px;color:#141413;">Total</td><td style="padding:12px 0 0;border-top:1px solid #e6e3d9;text-align:right;font-weight:bold;font-size:16px;color:#141413;">${money(total)}</td></tr>
            </table>
            <a href="${esc(link)}" style="display:block;margin-top:22px;background:#d97757;color:#fff;text-decoration:none;text-align:center;font-weight:bold;font-size:15px;padding:13px;border-radius:999px;">Open the order</a>
            <p style="margin:14px 0 0;font-size:12px;color:#8a8984;text-align:center;">The items are held for this buyer until you finalize or delete the order.</p>
          </div>
        </div>
      </div>`,
  });
}
