// Encryption for stored OAuth tokens (AES-256-GCM) and signatures for webhooks.
import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { secrets } from "./secrets";

async function key() {
  const k = (await secrets()).token_key;
  if (!k) throw new Error("The encryption key is missing. Open /setup.");
  if (/^[0-9a-f]{64}$/i.test(k)) return Buffer.from(k, "hex");
  return createHash("sha256").update(k).digest();
}

export async function seal(value) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", await key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export async function unseal(text) {
  const [v, iv, tag, body] = String(text || "").split(".");
  if (v !== "v1" || !iv || !tag || !body) throw new Error("Unreadable stored secret");
  const d = createDecipheriv("aes-256-gcm", await key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8"));
}

export const hmacHex = (secret, data) => createHmac("sha256", secret).update(data).digest("hex");
export const randomToken = (bytes = 24) => randomBytes(bytes).toString("base64url");
export const sha256b64url = (s) => createHash("sha256").update(s).digest("base64url");

export function safeEqual(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
