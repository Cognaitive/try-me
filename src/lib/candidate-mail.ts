import { createHash } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptTrackingToken, encryptTrackingToken, encryptionReady } from "@/lib/candidate-crypto";
import {
  rejectionEmail,
  reminderEmail,
  screeningExpiresAt,
  testReminderEmail,
  welcomeEmail,
  type ReminderKind,
} from "@/lib/candidate-emails";
import { sendCandidateEmail } from "@/lib/mailer";
import { siteConfig } from "@/lib/site-config";

/**
 * Application confirmation, sent right after the application row is created. The plaintext tracking token
 * exists only in memory here (the database keeps its hash plus an encrypted recoverable copy for later
 * reminder emails); plaintext is never logged.
 */
export async function sendWelcomeEmail(
  supabase: SupabaseClient,
  gate: string,
  applicationId: string,
  trackingToken: string,
  screeningUrl: string | null,
  appliedAt: Date = new Date(),
): Promise<void> {
  const { data, error } = await supabase.rpc("site_email_welcome_target", { p_gate: gate, p_id: applicationId });
  if (error) return console.error("[mail] welcome lookup failed:", error.code ?? "unknown");
  if (!data) return;
  const to = data as { name: string; email: string; jobTitle: string };
  await sendCandidateEmail(applicationId, to.email, (unsubscribeUrl) =>
    welcomeEmail({
      name: to.name,
      jobTitle: to.jobTitle,
      applicationUrl: `${siteConfig.url}/applications/${trackingToken}`,
      screeningUrl: screeningUrl && /^https:\/\//.test(screeningUrl) ? screeningUrl : null,
      expiresAt: screeningExpiresAt(appliedAt).toISOString(),
      unsubscribeUrl,
    }),
  );
}

/** Store AES-GCM ciphertext of the tracking token (once). Failures are logged; apply still succeeds. */
export async function storeEncryptedTrackingToken(
  supabase: SupabaseClient,
  gate: string,
  applicationId: string,
  trackingToken: string,
): Promise<void> {
  if (!encryptionReady() || !/^[0-9a-f]{64}$/.test(trackingToken)) return;
  try {
    const trackingHash = createHash("sha256").update(trackingToken, "utf8").digest("hex");
    const cipher = encryptTrackingToken(trackingToken, trackingHash);
    const { error } = await supabase.rpc("site_store_tracking_token_encrypted", {
      p_gate: gate,
      p_id: applicationId,
      p_cipher: cipher,
    });
    if (error) console.error("[mail] tracking token store failed:", error.code ?? "unknown");
  } catch {
    console.error("[mail] tracking token encrypt failed");
  }
}

const BATCH = 40;

/**
 * One "not moving forward" email per application. Eligible when status is rejected, or a linked
 * screening attempt finished below the pass mark (voided attempts do not count). Stamp only after a
 * successful send so failures can be retried. Never throws.
 */
export async function sendRejectionEmail(supabase: SupabaseClient, gate: string, applicationId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("site_email_rejection_target", { p_gate: gate, p_id: applicationId });
  if (error) {
    console.error("[mail] rejection lookup failed:", error.code ?? "unknown");
    return false;
  }
  if (!data) return false;
  const to = data as { name: string; email: string; jobTitle: string };
  const ok = await sendCandidateEmail(applicationId, to.email, (unsubscribeUrl) =>
    rejectionEmail({ name: to.name, jobTitle: to.jobTitle, unsubscribeUrl }),
  );
  if (!ok) return false;
  const { error: markErr } = await supabase.rpc("site_email_rejection_sent", { p_gate: gate, p_id: applicationId });
  if (markErr) console.error("[mail] rejection mark failed:", markErr.code ?? "unknown");
  return !markErr;
}

/** Batch of due rejection emails (failed screening and/or status rejected). Retries unstamped rows. */
export async function sendDueRejectionEmails(supabase: SupabaseClient, gate: string): Promise<{ sent: number; failed: number }> {
  const { data, error } = await supabase.rpc("site_email_rejections_due", { p_gate: gate, p_limit: BATCH });
  if (error) throw new Error(`rejection lookup failed: ${error.code ?? "unknown"}`);
  const due = (data ?? []) as { id: string }[];
  let sent = 0;
  for (const r of due) {
    if (await sendRejectionEmail(supabase, gate, r.id)) sent++;
  }
  return { sent, failed: due.length - sent };
}

/** One reminder per scheduled deletion, ~30 days ahead. Unsent ones stay due and are retried on the next run. */
export async function sendRetentionReminders(supabase: SupabaseClient, gate: string): Promise<{ sent: number; failed: number }> {
  const { data, error } = await supabase.rpc("site_email_reminders_due", { p_gate: gate, p_limit: BATCH });
  if (error) throw new Error(`reminders lookup failed: ${error.code ?? "unknown"}`);
  const due = (data ?? []) as { id: string; kind: ReminderKind; deleteOn: string; name: string; email: string; jobTitle: string }[];
  let sent = 0;
  for (const r of due) {
    const ok = await sendCandidateEmail(r.id, r.email, (unsubscribeUrl) =>
      reminderEmail({ name: r.name, jobTitle: r.jobTitle, kind: r.kind, deleteOn: r.deleteOn, unsubscribeUrl }),
    );
    if (!ok) continue;
    const { error: markErr } = await supabase.rpc("site_email_reminder_sent", { p_gate: gate, p_id: r.id, p_kind: r.kind });
    if (markErr) console.error("[mail] reminder mark failed:", markErr.code ?? "unknown");
    else sent++;
  }
  return { sent, failed: due.length - sent };
}

type TestReminderRow = {
  id: string;
  name: string;
  email: string;
  jobTitle: string;
  screeningUrl: string | null;
  trackingHash: string | null;
  trackingTokenEncrypted: string | null;
  expiresAt: string;
};

/**
 * ~3 days after apply (window 3d +/- 12h), if the candidate has not started the screening test.
 * Decrypts the stored tracking token server-side for deep links; never logs plaintext.
 */
export async function sendDueTestReminders(supabase: SupabaseClient, gate: string): Promise<{ sent: number; failed: number }> {
  const { data, error } = await supabase.rpc("site_email_test_reminders_due", { p_gate: gate, p_limit: BATCH });
  if (error) throw new Error(`test reminder lookup failed: ${error.code ?? "unknown"}`);
  const due = (data ?? []) as TestReminderRow[];
  let sent = 0;
  for (const r of due) {
    let token: string | null = null;
    if (r.trackingTokenEncrypted && r.trackingHash) {
      token = decryptTrackingToken(r.trackingTokenEncrypted, r.trackingHash);
    }
    const applicationUrl = token ? `${siteConfig.url}/applications/${token}` : null;
    const screeningUrl =
      token && r.screeningUrl && /^https:\/\//.test(r.screeningUrl)
        ? `${r.screeningUrl.replace(/\/$/, "")}/#app=${token}`
        : null;
    const ok = await sendCandidateEmail(r.id, r.email, (unsubscribeUrl) =>
      testReminderEmail({
        name: r.name,
        jobTitle: r.jobTitle,
        applicationUrl,
        screeningUrl,
        expiresAt: r.expiresAt,
        unsubscribeUrl,
      }),
    );
    if (!ok) continue;
    const { error: markErr } = await supabase.rpc("site_email_test_reminder_sent", { p_gate: gate, p_id: r.id });
    if (markErr) console.error("[mail] test reminder mark failed:", markErr.code ?? "unknown");
    else sent++;
  }
  return { sent, failed: due.length - sent };
}
