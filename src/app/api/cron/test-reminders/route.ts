import { NextResponse } from "next/server";
import { sendDueTestReminders } from "@/lib/candidate-mail";
import { cronAuthorized } from "@/lib/cron";
import { getGateSecret, getSupabaseServer } from "@/lib/supabase";

/** Daily: remind applicants who have not started the screening test ~3 days after apply. */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (!supabase || !gate) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  try {
    const result = await sendDueTestReminders(supabase, gate);
    if (result.failed) console.error(`[cron] test reminders: ${result.failed} not sent; retried on the next run.`);
    return NextResponse.json(result);
  } catch (e) {
    console.error("[cron] test reminders failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Test reminders failed." }, { status: 500 });
  }
}
