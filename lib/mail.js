// Email to clients (meeting confirmations, follow-ups, replies to website inquiries).
// Sent from the connected Gmail account; if Gmail is not connected, through Resend when RESEND_API_KEY and MAIL_FROM are set.
import "server-only";
import { appKeys } from "./appkeys";
import { sendGmail, gmailAccount } from "./integrations/gmail";

export async function sendEmail({ to, subject, text, html, threadId, inReplyTo, references, attachments, headers }) {
  if (await gmailAccount()) {
    const r = await sendGmail({ to, subject, text, html, threadId, inReplyTo, references, attachments, headers });
    return { via: "gmail", id: r.id, threadId: r.threadId };
  }
  const { resend } = await appKeys();
  if (resend.apiKey && resend.from) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${resend.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: resend.from, to: [to], subject, text, ...(html ? { html } : {}), ...(headers ? { headers } : {}), ...(attachments && attachments.length ? { attachments: attachments.map((a) => ({ filename: a.name, content: a.data.toString("base64") })) } : {}) }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.id) throw new Error(`Email not sent: ${data.message || res.status}`);
    return { via: "resend", id: data.id };
  }
  throw new Error("No way to send email yet: connect Gmail on the Integrations page.");
}

// True when an email can go out (Gmail connected, or Resend set up).
export async function mailReady() {
  const { resend } = await appKeys();
  if (resend.apiKey && resend.from) return true;
  try { return Boolean(await gmailAccount()); } catch { return false; }
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// A simple branded email body: a title, paragraphs, and [label, value] rows.
export function brandedHtml(title, paragraphs, rows = []) {
  const tr = rows.map(([k, v]) => `<tr><td style="padding:8px 14px 8px 0;color:#66655f;vertical-align:top;width:34%">${esc(k)}</td><td style="padding:8px 0;color:#0c0e0d">${/^https?:\/\//.test(v) ? `<a href="${esc(v)}" style="color:#096b6d">${esc(v)}</a>` : esc(v)}</td></tr>`).join("");
  return `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#ebe9e4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="padding:20px 26px;background:#0c0e0f;color:#ffffff"><div style="font-size:12px;letter-spacing:.06em;color:#7fd6cc">My Scale Media</div><div style="margin-top:6px;font-size:19px;font-weight:700;line-height:1.3">${esc(title)}</div></td></tr>
<tr><td style="padding:18px 26px 6px;font-size:15px;line-height:1.6;color:#0c0e0d">${paragraphs.map((p) => `<p style="margin:0 0 12px">${esc(p)}</p>`).join("")}</td></tr>
${tr ? `<tr><td style="padding:0 26px 22px"><table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px;line-height:1.5">${tr}</table></td></tr>` : ""}
</table></body></html>`;
}
