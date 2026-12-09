import { NextResponse } from "next/server";
import { sendDueRejectionEmails } from "@/lib/candidate-mail";
import { cronAuthorized } from "@/lib/cron";
import { getGateSecret, getSupabaseServer } from "@/lib/supabase";

/** Backup / catch-up: failed screening attempts and admin rejects not yet emailed. */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (!supabase || !gate) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  try {
    const result = await sendDueRejectionEmails(supabase, gate);
    if (result.failed) console.error(`[cron] rejection emails: ${result.failed} not sent; retried on the next run.`);
    return NextResponse.json(result);
  } catch (e) {
    console.error("[cron] rejection emails failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Rejection emails failed." }, { status: 500 });
  }
}
