import { NextResponse } from "next/server";
import { candidateContext, fail, isToken, rpcFailure } from "@/lib/candidate";

/** Candidate accepts (offered -> offer_accepted) or declines (offered -> offer_declined) an offer from their private page. */
export async function POST(req: Request) {
  const ctx = candidateContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const body = (await req.json().catch(() => null)) as { token?: unknown; decline?: unknown } | null;
  if (!isToken(body?.token)) return fail("Invalid request.");
  if (!ctx.session) return rpcFailure("offer", { message: "no_session" });

  const { error } = await ctx.supabase.rpc(body.decline === true ? "site_candidate_decline_offer" : "site_candidate_accept_offer", {
    p_gate: ctx.gate,
    p_token: body.token,
    p_session: ctx.session,
    p_ip_hash: ctx.ipHash,
  });
  if (error) return rpcFailure("offer", error);
  return NextResponse.json({ ok: true });
}
