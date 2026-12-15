// Makes the random keys the dashboard needs and writes them to private-keys-for-vercel.txt (never committed:
// see .gitignore). Paste that file's lines into Vercel (Project > Settings > Environment Variables). It never
// overwrites an existing file, because TOKEN_ENCRYPTION_KEY must stay the same forever.   Run: npm run secrets
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { generateVAPIDKeys } from "web-push";

const file = new URL("../private-keys-for-vercel.txt", import.meta.url);
if (existsSync(file)) { console.log("private-keys-for-vercel.txt already exists; nothing changed."); process.exit(0); }
const r = (n) => randomBytes(n).toString("base64url");
const vapid = generateVAPIDKeys();
writeFileSync(file, `# PRIVATE. Paste these into Vercel (the dashboard project > Settings > Environment Variables), then delete this file.
# WEBSITE_WEBHOOK_SECRET also goes into the WEBSITE's Vercel project, with ADMIN_WEBHOOK_URL=https://admin.myscalemedia.com/api/webhooks/website
TOKEN_ENCRYPTION_KEY=${randomBytes(32).toString("hex")}
WEBSITE_WEBHOOK_SECRET=${r(32)}
META_WEBHOOK_VERIFY_TOKEN=${r(24)}
GMAIL_PUSH_TOKEN=${r(24)}
CRON_SECRET=${r(32)}
NEXT_PUBLIC_VAPID_PUBLIC_KEY=${vapid.publicKey}
VAPID_PRIVATE_KEY=${vapid.privateKey}
VAPID_SUBJECT=https://admin.myscalemedia.com
APP_URL=https://admin.myscalemedia.com
APP_TIMEZONE=Asia/Karachi
`, { mode: 0o600 });
console.log("Wrote private-keys-for-vercel.txt");
