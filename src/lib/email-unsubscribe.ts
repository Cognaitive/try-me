import { createHmac, timingSafeEqual } from "crypto";

// Token = "<application id>.<base64url HMAC-SHA256>" over the purpose + id, keyed with EMAIL_UNSUBSCRIBE_SECRET.
// It can only opt that one application out of emails; it carries no email address.
const PURPOSE = "cognaitive:email-unsubscribe:v1:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const mac = (secret: string, id: string) => createHmac("sha256", secret).update(PURPOSE + id).digest("base64url");

export function unsubscribeSecret(): string | null {
  const s = process.env.EMAIL_UNSUBSCRIBE_SECRET;
  return s && s.length >= 32 ? s : null;
}

export function signUnsubscribe(applicationId: string, secret: string): string {
  if (!UUID.test(applicationId)) throw new Error("invalid application id");
  return `${applicationId}.${mac(secret, applicationId)}`;
}

/** Returns the application id if the token is genuine, otherwise null. */
export function verifyUnsubscribe(token: unknown, secret: string): string | null {
  if (typeof token !== "string" || token.length > 120) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !UUID.test(parts[0])) return null;
  const given = Buffer.from(parts[1]);
  const expected = Buffer.from(mac(secret, parts[0]));
  return given.length === expected.length && timingSafeEqual(given, expected) ? parts[0] : null;
}
