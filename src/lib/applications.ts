import { getGateSecret, getSupabaseServer } from "@/lib/supabase";
import { ipHash } from "@/lib/request-guard";

export type ApplicationStatus = {
  jobTitle: string;
  appliedAt: string;
  /** created_at + 5 days; screening / tracking link expiry for new starts. */
  expiresAt: string;
  /** True when the page should show the expired wall (past day 5, early stage, no attempt). */
  expired: boolean;
  stage: "review" | "shortlisted" | "offered" | "offer_accepted" | "joined" | "declined" | "closed";
  screening: { state: "not_started" | "not_required" | "in_progress" } | { state: "completed"; completedAt: string };
  screeningUrl: string | null;
};

export type StatusLookup = { kind: "found"; status: ApplicationStatus } | { kind: "not_found" } | { kind: "rate_limited" };

/** Candidate-safe status for a private tracking token (see site_application_status). */
export async function getApplicationStatus(token: string, ip: string): Promise<StatusLookup> {
  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (!supabase || !gate) return { kind: "not_found" };
  const { data, error } = await supabase.rpc("site_application_status", {
    p_gate: gate,
    p_token: /^[0-9a-f]{64}$/.test(token) ? token : null,
    p_ip_hash: ipHash(ip, gate),
  });
  if (error) {
    if (error.message === "rate_limited") return { kind: "rate_limited" };
    console.error("[applications] lookup failed:", error.code, error.message);
    return { kind: "not_found" };
  }
  return data ? { kind: "found", status: data as ApplicationStatus } : { kind: "not_found" };
}
