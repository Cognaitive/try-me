import { createHash } from "crypto";

export function clientIp(req: { headers: Pick<Headers, "get"> }): string {
  const h = req.headers;
  return (
    h.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
    h.get("x-real-ip")?.trim() ||
    h.get("x-forwarded-for")?.split(",")[0].trim() ||
    "unknown"
  );
}

/** Salted so stored hashes can't be reversed by enumerating IPv4 space. */
export function ipHash(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

/** Rejects cross-site form posts (browsers always send Origin on POST fetches). */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") || req.headers.get("host"));
  } catch {
    return false;
  }
}

const PRODUCTION_HOSTS = new Set(["www.cognaitive.in", "cognaitive.in"]);

export async function verifyTurnstile(token: string, ip: string, action: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || !token || token.length > 2048) return false;
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip !== "unknown") body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      cache: "no-store",
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { success?: boolean; hostname?: string; action?: string };
    if (json.success !== true) return false;
    // Cloudflare's test keys report hostname "example.com" and no action, so only pin both in production.
    if (process.env.VERCEL_ENV !== "production") return !json.action || json.action === action;
    return json.action === action && PRODUCTION_HOSTS.has(json.hostname ?? "");
  } catch {
    return false;
  }
}

/** Strips CR/LF and other control chars, e.g. before putting user input in an email subject. */
export function singleLine(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
}
