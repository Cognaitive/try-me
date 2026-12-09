import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { decryptField, encryptionReady, type SensitiveField } from "@/lib/candidate-crypto";
import { sameOrigin } from "@/lib/request-guard";

const FIELDS = new Set<SensitiveField>(["pan", "passport", "voterId", "dl", "uan"]);

/**
 * Decrypts one sensitive field for a signed-in admin, on demand. The admin's own Supabase JWT is
 * forwarded, so site_admin_sensitive_cipher enforces the allow-list and logs the access.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const jwt = req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9._-]{20,4096})$/)?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!jwt) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  if (!url || !key || !encryptionReady()) return NextResponse.json({ error: "Not configured." }, { status: 503 });

  const body = (await req.json().catch(() => null)) as { applicationId?: unknown; field?: unknown } | null;
  const id = typeof body?.applicationId === "string" && /^[0-9a-f-]{36}$/.test(body.applicationId) ? body.applicationId : null;
  const field = FIELDS.has(body?.field as SensitiveField) ? (body!.field as SensitiveField) : null;
  if (!id || !field) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data, error } = await supabase.rpc("site_admin_sensitive_cipher", { p_id: id, p_field: field });
  if (error) {
    const status = error.message === "not_admin" ? 403 : 400;
    return NextResponse.json({ error: error.message === "not_admin" ? "Not an admin." : "Could not load." }, { status });
  }
  const row = data as { cipher: string | null; binding: string | null } | null;
  if (!row?.cipher || !row.binding) return NextResponse.json({ value: null });
  try {
    return NextResponse.json({ value: decryptField(row.cipher, row.binding, field) });
  } catch {
    console.error("[admin-reveal] decrypt failed");
    return NextResponse.json({ error: "Could not decrypt this value." }, { status: 500 });
  }
}
