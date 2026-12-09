import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

// AES-256-GCM for sensitive identifiers (PAN, passport, voter ID, driving licence, UAN). The key lives only
// in the server environment (BGV_ENCRYPTION_KEY, 32 random bytes as base64); the database only ever sees
// "v1.<iv>.<ciphertext+tag>". The AAD binds each value to its application and field, so ciphertext copied
// to another row or column fails to decrypt.

export type SensitiveField = "pan" | "passport" | "voterId" | "dl" | "uan" | "trackingToken";

function key(): Buffer | null {
  const raw = process.env.BGV_ENCRYPTION_KEY;
  if (!raw) return null;
  const k = Buffer.from(raw, "base64");
  return k.length === 32 ? k : null;
}

export const encryptionReady = () => key() !== null;

/** `binding` is the application's tracking hash (sha256 of the candidate's token). */
export function encryptField(plain: string, binding: string, field: SensitiveField): string {
  const k = key();
  if (!k) throw new Error("encryption_unavailable");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  c.setAAD(Buffer.from(`${binding}:${field}`));
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final(), c.getAuthTag()]);
  return `v1.${iv.toString("base64url")}.${ct.toString("base64url")}`;
}

export function decryptField(token: string, binding: string, field: SensitiveField): string {
  const k = key();
  if (!k) throw new Error("encryption_unavailable");
  const [v, ivB64, ctB64] = token.split(".");
  if (v !== "v1" || !ivB64 || !ctB64) throw new Error("bad_ciphertext");
  const ct = Buffer.from(ctB64, "base64url");
  const d = createDecipheriv("aes-256-gcm", k, Buffer.from(ivB64, "base64url"));
  d.setAAD(Buffer.from(`${binding}:${field}`));
  d.setAuthTag(ct.subarray(ct.length - 16));
  return Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]).toString("utf8");
}

/** Encrypt the tracking token for later reminder emails. Binding = sha256 hex of the plaintext token. */
export function encryptTrackingToken(plain: string, trackingHash: string): string {
  return encryptField(plain, trackingHash, "trackingToken");
}

/** Decrypt a stored tracking-token ciphertext. Returns null if unavailable or invalid; never throws. */
export function decryptTrackingToken(cipher: string, trackingHash: string): string | null {
  try {
    const plain = decryptField(cipher, trackingHash, "trackingToken");
    return /^[0-9a-f]{64}$/.test(plain) ? plain : null;
  } catch {
    return null;
  }
}
