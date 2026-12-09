import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { getGateSecret, getSupabaseServer } from "@/lib/supabase";
import { purgeQueuedFiles } from "@/lib/file-purge";

/** Daily (vercel.json), after the database retention job: deletes queued resume and document files. */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (!supabase || !gate) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  try {
    return NextResponse.json(await purgeQueuedFiles(supabase, gate));
  } catch (e) {
    console.error("[cron] purge failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Purge failed." }, { status: 500 });
  }
}
