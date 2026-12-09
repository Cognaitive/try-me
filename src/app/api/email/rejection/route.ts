import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { sendRejectionEmail } from "@/lib/candidate-mail";
import { cronAuthorized } from "@/lib/cron";
import { getGateSecret, getSupabaseServer } from "@/lib/supabase";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** True when the Bearer token is a signed-in allow-listed admin (www admin dashboard). */
async function adminAuthorized(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(auth)) return false;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return false;
  const supabase = createClient(url, key, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc("site_is_admin");
  return !error && data === true;
}

/**
 * Send the rejection email for one application if eligible (failed screening or status rejected).
 * Auth: Vercel Cron / Worker hook (`CRON_SECRET`) or a www admin session JWT.
 * Never fails the caller on mailer errors; returns whether a send was attempted successfully.
 */
export async function POST(req: Request) {
  const cronOk = cronAuthorized(req);
  const adminOk = cronOk ? false : await adminAuthorized(req);
  if (!cronOk && !adminOk) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  let id: string | undefined;
  try {
    const body = (await req.json()) as { id?: unknown };
    id = typeof body?.id === "string" ? body.id : undefined;
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  if (!id || !UUID.test(id)) return NextResponse.json({ error: "Bad request." }, { status: 400 });

  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (!supabase || !gate) return NextResponse.json({ error: "Not configured." }, { status: 503 });

  try {
    const sent = await sendRejectionEmail(supabase, gate, id);
    return NextResponse.json({ sent });
  } catch (e) {
    console.error("[mail] rejection route failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ sent: false });
  }
}
