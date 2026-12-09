import { NextResponse } from "next/server";
import { sendRetentionReminders } from "@/lib/candidate-mail";
import { cronAuthorized } from "@/lib/cron";
import { getGateSecret, getSupabaseServer } from "@/lib/supabase";

/** Daily (vercel.json): emails candidates ~30 days before each scheduled deletion of their data. */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (!supabase || !gate) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  try {
    const result = await sendRetentionReminders(supabase, gate);
    if (result.failed) console.error(`[cron] retention reminders: ${result.failed} not sent; retried on the next run.`);
    return NextResponse.json(result);
  } catch (e) {
    console.error("[cron] retention reminders failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Reminders failed." }, { status: 500 });
  }
}
