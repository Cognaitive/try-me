import { createHash } from "crypto";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getGateSecret, getSupabaseServer } from "@/lib/supabase";
import { clientIp, ipHash, sameOrigin } from "@/lib/request-guard";
import type { FormValues } from "@/lib/candidate-forms";

// Server-side plumbing for the candidate's stage 2/3 session (see site_candidate_login).

export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-cand_session" : "cand_session";
export const SESSION_SECONDS = 2 * 60 * 60;

export const isToken = (t: unknown): t is string => typeof t === "string" && /^[0-9a-f]{64}$/.test(t);
export const trackingHash = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

export type CandidateData = {
  stage: "review" | "shortlisted" | "offered" | "offer_accepted" | "joined" | "closed";
  offerHtml?: string | null;
  stipendInr?: number | null;
  references?: { details: FormValues; hasUan: boolean; submittedAt: string; locked: boolean } | null;
  verification?: {
    details: FormValues;
    aadhaarLast4: string;
    has: { pan: boolean; passport: boolean; voterId: boolean; dl: boolean };
    submittedAt: string;
    locked: boolean;
  } | null;
  documents?: { id: string; kind: string; ext: string; sizeBytes: number; uploadedAt: string }[];
};

const MESSAGES: Record<string, [string, number]> = {
  no_session: ["Your secure session has expired. Confirm your email again to continue.", 401],
  no_match: ["That email doesn't match this application.", 403],
  not_available: ["This step isn't available for your application right now.", 409],
  locked: ["Our team has already reviewed this section, so it can no longer be changed. Email us if something is wrong.", 409],
  rate_limited: ["Too many requests from your network. Please try again later.", 429],
  invalid_input: ["Please check your details and try again.", 400],
  aadhaar_last4: ["Enter only the last 4 digits of your Aadhaar number.", 400],
  pan_required: ["PAN is required.", 400],
  too_many_files: ["You've reached the maximum number of files for this document.", 409],
  not_found: ["That file was not found.", 404],
};

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Maps a database error to a candidate-safe response (never echoes input or internals). */
export function rpcFailure(scope: string, err: { code?: string; message: string }) {
  const known = MESSAGES[err.message];
  if (known) return fail(known[0], known[1]);
  console.error(`[${scope}] rpc failed:`, err.code);
  return fail("Something went wrong. Please try again or email us.", 500);
}

export type CandidateContext = {
  supabase: SupabaseClient;
  gate: string;
  ipHash: string;
  session: string | null;
};

/** Origin check + configured backend. Returns a response to send back on failure. */
export function candidateContext(req: Request): CandidateContext | NextResponse {
  if (!sameOrigin(req)) return fail("Forbidden.", 403);
  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (!supabase || !gate) return fail("This service is temporarily unavailable. Please email us.", 503);
  const session = readSessionCookie(req.headers.get("cookie"));
  return { supabase, gate, ipHash: ipHash(clientIp(req), gate), session };
}

export function readSessionCookie(header: string | null): string | null {
  const m = header?.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE.replace(/[-]/g, "\\-")}=([0-9a-f]{64})(?:;|$)`));
  return m ? m[1] : null;
}

/** Candidate's own stage 2/3 data, or null without a valid session. Used by the progress page. */
export async function getCandidateData(token: string, session: string | null, ip: string) {
  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (!supabase || !gate || !session || !isToken(token)) return null;
  const { data, error } = await supabase.rpc("site_candidate_data", {
    p_gate: gate,
    p_token: token,
    p_session: session,
    p_ip_hash: ipHash(ip, gate),
  });
  if (error) {
    if (error.message !== "no_session") console.error("[applications] candidate data failed:", error.code);
    return null;
  }
  return data as CandidateData;
}
