import { NextResponse } from "next/server";
import { STAGE3, validateForm, type Row } from "@/lib/candidate-forms";
import { encryptField, encryptionReady, type SensitiveField } from "@/lib/candidate-crypto";
import { candidateContext, fail, isToken, rpcFailure, trackingHash } from "@/lib/candidate";

const SENSITIVE: [string, SensitiveField, string][] = [
  ["identity.pan", "pan", "p_pan_enc"],
  ["identity.passportNo", "passport", "p_passport_enc"],
  ["identity.voterId", "voterId", "p_voter_id_enc"],
  ["identity.drivingLicence", "dl", "p_dl_enc"],
];

/** Stage 3: background & police verification details (after offer acceptance). */
export async function POST(req: Request) {
  const ctx = candidateContext(req);
  if (ctx instanceof NextResponse) return ctx;
  if (Number(req.headers.get("content-length") || 0) > 96_000) return fail("Form is too large.", 413);
  const body = (await req.json().catch(() => null)) as { token?: unknown; values?: unknown; consent?: unknown } | null;
  if (!isToken(body?.token)) return fail("Invalid request.");
  if (!ctx.session) return rpcFailure("verification", { message: "no_session" });
  if (body.consent !== true) return fail("Please accept the declaration and authorisation.");
  if (!encryptionReady()) return fail("This form is temporarily unavailable. Please email us.", 503);

  // PAN may already be on file (blank = keep); the database enforces that one exists.
  const v = validateForm(STAGE3, body.values, { sensitiveOnFile: { "identity.pan": true } });
  if (!v.ok) return fail(v.error);

  const identity = v.values.identity as Row;
  const aadhaarLast4 = identity.aadhaarLast4;
  delete identity.aadhaarLast4;

  const binding = trackingHash(body.token);
  const params: Record<string, unknown> = {
    p_gate: ctx.gate,
    p_token: body.token,
    p_session: ctx.session,
    p_ip_hash: ctx.ipHash,
    p_details: v.values,
    p_aadhaar_last4: aadhaarLast4,
    p_consent: true,
  };
  for (const [key, field, param] of SENSITIVE) {
    const plain = v.sensitive[key];
    params[param] = plain ? encryptField(plain, binding, field) : null;
  }

  const { error } = await ctx.supabase.rpc("site_candidate_save_verification", params);
  if (error) return rpcFailure("verification", error);
  return NextResponse.json({ ok: true });
}
