import { NextResponse } from "next/server";
import { STAGE2, validateForm } from "@/lib/candidate-forms";
import { encryptField, encryptionReady } from "@/lib/candidate-crypto";
import { candidateContext, fail, isToken, rpcFailure, trackingHash } from "@/lib/candidate";

/** Stage 2: professional references + previous employment. Saved repeatedly until an admin locks it. */
export async function POST(req: Request) {
  const ctx = candidateContext(req);
  if (ctx instanceof NextResponse) return ctx;
  if (Number(req.headers.get("content-length") || 0) > 64_000) return fail("Form is too large.", 413);
  const body = (await req.json().catch(() => null)) as { token?: unknown; values?: unknown } | null;
  if (!isToken(body?.token)) return fail("Invalid request.");
  if (!ctx.session) return rpcFailure("references", { message: "no_session" });

  const v = validateForm(STAGE2, body.values);
  if (!v.ok) return fail(v.error);
  const uan = v.sensitive["employment.uan"];
  if (uan && !encryptionReady()) return fail("This form is temporarily unavailable. Please email us.", 503);

  const { error } = await ctx.supabase.rpc("site_candidate_save_references", {
    p_gate: ctx.gate,
    p_token: body.token,
    p_session: ctx.session,
    p_ip_hash: ctx.ipHash,
    p_details: v.values,
    p_uan_enc: uan ? encryptField(uan, trackingHash(body.token), "uan") : null,
  });
  if (error) return rpcFailure("references", error);
  return NextResponse.json({ ok: true });
}
