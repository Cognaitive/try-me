import { NextResponse } from "next/server";
import { unsubscribeSecret, verifyUnsubscribe } from "@/lib/email-unsubscribe";
import { getGateSecret, getSupabaseServer } from "@/lib/supabase";

// The signed token is the only authorisation and its sole effect is opting that application out of emails,
// so there is no same-origin check: RFC 8058 one-click POSTs come from mail providers' servers.

/** Opens the confirmation page; GET never changes anything. */
export function GET(req: Request) {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  return NextResponse.redirect(new URL(`/email/unsubscribe?t=${encodeURIComponent(t)}`, req.url), 303);
}

/** One-click (List-Unsubscribe-Post) and the confirmation page's button. */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const fromPage = form?.get("source") === "page";
  const t = new URL(req.url).searchParams.get("t") ?? "";
  const reply = (status: "done" | "gone" | "invalid" | "error", code: number) =>
    fromPage
      ? NextResponse.redirect(new URL(`/email/unsubscribe?t=${encodeURIComponent(t)}&status=${status}`, req.url), 303)
      : NextResponse.json({ status }, { status: code });

  const secret = unsubscribeSecret();
  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (!secret || !supabase || !gate) return reply("error", 503);
  const id = verifyUnsubscribe(t, secret);
  if (!id) return reply("invalid", 400);
  const { data, error } = await supabase.rpc("site_email_opt_out", { p_gate: gate, p_id: id });
  if (error) {
    console.error("[unsubscribe] rpc failed:", error.code ?? "unknown");
    return reply("error", 500);
  }
  return data ? reply("done", 200) : reply("gone", 200);
}
