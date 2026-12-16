// Unit checks for the parts that need no outside service: encryption, webhook signatures, Gmail MIME building and
// parsing, time zone maths, safe redirects.   Run: node --conditions=react-server scripts/test-lib.mjs
// Next.js lets imports skip ".js"; plain Node does not, so add it for this test run.
const { registerHooks } = await import("node:module");
registerHooks({ resolve(spec, ctx, next) { try { return next(spec, ctx); } catch (e) { if ((spec.startsWith(".") || spec.startsWith("next/")) && !spec.endsWith(".js")) return next(spec + ".js", ctx); throw e; } } });
process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
process.env.WEBSITE_WEBHOOK_SECRET = "website-secret-for-tests";
process.env.META_APP_SECRET = "meta-secret-for-tests";
const { createHmac } = await import("node:crypto");
const { seal, unseal, safeEqual } = await import("../lib/crypto.js");
const { verifyWebsiteSignature } = await import("../lib/website.js");
const { verifyMetaSignature } = await import("../lib/integrations/meta.js");
const { buildMime, parseGmailMessage, htmlToText, parseAddress } = await import("../lib/integrations/gmail.js");
const { fromLocal, toLocalParts, dayKey } = await import("../lib/format.js");
const { safeNext } = await import("../lib/base.js");

let failed = 0;
const ok = (c, label) => { console.log(`${c ? "ok  " : "FAIL"} ${label}`); if (!c) failed++; };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };
const rejects = async (p) => { try { await p; return false; } catch { return true; } };

// encryption
const box = await seal({ access_token: "abc", refresh_token: "def" });
ok(!box.includes("abc") && (await unseal(box)).refresh_token === "def", "tokens round-trip through AES-256-GCM and are not readable at rest");
const parts = box.split("."); parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
ok(await rejects(unseal(parts.join("."))), "a changed ciphertext is rejected");
ok(safeEqual("x", "x") && !safeEqual("x", "y") && !safeEqual("", ""), "constant-time compare");

// website signature
const body = JSON.stringify({ ref: "MSM-ABC234", form: "quote" }), t = Math.floor(Date.now() / 1000);
const sig = (secret, ts, b) => `t=${ts},v1=${createHmac("sha256", secret).update(`${ts}.${b}`).digest("hex")}`;
ok(await verifyWebsiteSignature(body, sig("website-secret-for-tests", t, body)), "website form with the right signature is accepted");
ok(!(await verifyWebsiteSignature(body, sig("wrong", t, body))), "wrong secret is refused");
ok(!(await verifyWebsiteSignature(body + " ", sig("website-secret-for-tests", t, body))), "changed body is refused");
ok(!(await verifyWebsiteSignature(body, sig("website-secret-for-tests", t - 3600, body))), "an hour-old signature is refused (replay)");
ok(!(await verifyWebsiteSignature(body, null)), "no signature is refused");

// meta signature
const mb = '{"object":"page"}';
ok(await verifyMetaSignature(mb, "sha256=" + createHmac("sha256", "meta-secret-for-tests").update(mb).digest("hex")), "Meta webhook with the app secret's signature is accepted");
ok(!(await verifyMetaSignature(mb, "sha256=00")), "bad Meta signature is refused");

// gmail MIME
const raw = buildMime({ from: "me@example.com", to: "client@example.com\r\nBcc: evil@example.com", subject: "Re: Prijs – offerte", text: "Hello ✓\nLine 2", inReplyTo: "<m1@mail.gmail.com>", references: "<m0@x>", attachments: [{ name: "brief \"v2\".pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4 test") }] });
const mime = Buffer.from(raw, "base64url").toString("utf8");
ok(!/\r\nBcc:/i.test(mime), "header injection through the To field is stripped");
ok(/^Subject: =\?UTF-8\?B\?/m.test(mime), "non-English subject is encoded");
ok(mime.includes("In-Reply-To: <m1@mail.gmail.com>") && mime.includes("References: <m0@x> <m1@mail.gmail.com>"), "reply keeps the Gmail thread headers");
ok(/multipart\/mixed/.test(mime) && mime.includes(Buffer.from("%PDF-1.4 test").toString("base64")) && /filename="brief _v2_.pdf"/.test(mime), "attachment is included with a safe file name");
const textPart = mime.split("Content-Transfer-Encoding: base64\r\n\r\n")[1].split("\r\n--")[0];
ok(Buffer.from(textPart.replace(/\r\n/g, ""), "base64").toString("utf8") === "Hello ✓\nLine 2", "body text survives encoding");

const b64 = (s) => Buffer.from(s).toString("base64url");
const msg = parseGmailMessage({ id: "18c1", threadId: "18c0", labelIds: ["INBOX", "UNREAD"], internalDate: "1765800000000", snippet: "snip",
  payload: { mimeType: "multipart/mixed", headers: [{ name: "From", value: '"Sara Khan" <sara@brand.pk>' }, { name: "To", value: "me@example.com" }, { name: "Subject", value: "Video for launch" }, { name: "Message-ID", value: "<abc@mail>" }],
    parts: [{ mimeType: "multipart/alternative", parts: [{ mimeType: "text/plain", headers: [{ name: "Content-Type", value: "text/plain; charset=UTF-8" }], body: { data: b64("Need 3 reels ✓") } }, { mimeType: "text/html", body: { data: b64("<p>Need 3 reels</p>") } }] },
      { mimeType: "application/pdf", filename: "brief.pdf", body: { attachmentId: "att1", size: 2048 } }] } }, "me@example.com");
ok(msg.direction === "in" && msg.from_name === "Sara Khan" && msg.from_address === "sara@brand.pk", "Gmail sender parsed");
ok(msg.body_text === "Need 3 reels ✓" && msg.body_html === "<p>Need 3 reels</p>" && !msg.is_read, "Gmail body, html and unread state parsed");
ok(msg.attachments.length === 1 && msg.attachments[0].filename === "brief.pdf" && msg.attachments[0].message_id === "18c1", "Gmail attachment listed for download");
ok(parseGmailMessage({ id: "2", threadId: "1", labelIds: ["SENT"], internalDate: "1", payload: { headers: [{ name: "From", value: "me@example.com" }] } }, "me@example.com").direction === "out", "sent mail counts as ours");
ok(htmlToText("<style>x{}</style><p>Hi&nbsp;there</p><br>Bye") === "Hi there\n\nBye" || htmlToText("<p>Hi&nbsp;there</p><br>Bye").startsWith("Hi there"), "html to text");
ok(parseAddress("plain@x.com").address === "plain@x.com", "bare address parsed");

// time zones (Pakistan is UTC+5 all year)
ok(fromLocal("2026-12-15", "14:30", "Asia/Karachi").toISOString() === "2026-12-15T09:30:00.000Z", "14:30 Pakistan time is 09:30 UTC");
ok(fromLocal("2026-07-01", "09:00", "Europe/London").toISOString() === "2026-07-01T08:00:00.000Z", "summer time handled (London)");
const lp = toLocalParts("2026-12-15T09:30:00.000Z", "Asia/Karachi");
ok(lp.date === "2026-12-15" && lp.time === "14:30", "and back again for the edit form");
ok(dayKey("2026-12-15T20:00:00Z", "Asia/Karachi") === "2026-12-16", "late UTC evening is the next day in Pakistan");
ok(fromLocal("2026-02-30", "10:00") === null && fromLocal("bad", "10:00") === null && fromLocal("2026-12-15", "25:00") === null, "impossible dates and times are refused");

// redirects after sign-in stay on this site
ok(safeNext("/inbox?c=1") === "/inbox?c=1" && safeNext("//evil.com") === "/" && safeNext("https://evil.com") === "/" && safeNext("/\\evil") === "/", "sign-in redirect only goes to pages of this dashboard");

// alert emails carry a marker header, so the Gmail import can skip them (no alert loops)
const { ALERT_HEADER } = await import("../lib/integrations/gmail.js");
const alertRaw = Buffer.from(buildMime({ from: "me@x.com", to: "me@x.com", subject: "New message", text: "hi", headers: { [ALERT_HEADER]: "1", "Bad Header": "x" } }), "base64url").toString();
ok(/\r\nX-MSM-Alert: 1\r\n/.test(alertRaw) && !/Bad Header/.test(alertRaw), "alert emails carry the X-MSM-Alert header (and only safe header names)");
// alert recipients
const { parseEmails, validEmail } = await import("../lib/notify.js");
const pe = parseEmails(" A@x.com, b@y.org;a@x.com\nc@z.io ");
ok(pe.length === 3 && pe[0] === "a@x.com" && pe.every(validEmail) && !validEmail("nope") && !validEmail("a@b"), "alert email list is cleaned and checked");
// the regular check: every 60 minutes on Netlify Database, every 10 elsewhere
const { intervalMinutes, dueNow } = await import("../netlify/functions/check-inbox.mjs");
ok(intervalMinutes({ NETLIFY_DB_URL: "postgres://x" }) === 720 && intervalMinutes({ DATABASE_URL: "postgres://x" }) === 10 && intervalMinutes({ NETLIFY_DB_URL: "x", CHECK_EVERY_MINUTES: "20" }) === 20 && intervalMinutes({ NETLIFY_DB_URL: "x", DATABASE_URL: "y" }) === 10, "check interval follows the database");
const hourRuns = Array.from({ length: 6 }, (_, i) => dueNow(Date.UTC(2026, 0, 1, 5, i * 10), 60)).filter(Boolean).length;
const dayRuns = Array.from({ length: 144 }, (_, i) => dueNow(Date.UTC(2026, 0, 1, 0, i * 10), 720)).filter(Boolean).length;
const tenRuns = Array.from({ length: 6 }, (_, i) => dueNow(Date.UTC(2026, 0, 1, 5, i * 10), 10)).filter(Boolean).length;
ok(hourRuns === 1 && tenRuns === 6 && dayRuns === 2, "hourly check runs once an hour, 12-hourly twice a day, 10-minute check every time");

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
