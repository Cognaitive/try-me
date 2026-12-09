"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Check, CheckCircle2, Copy, ExternalLink, Loader2, Plus, Send, X } from "lucide-react";
import { NeonButton } from "@/components/ui";
import { Turnstile } from "@/components/Turnstile";
import { siteConfig } from "@/lib/site-config";
import { FAMILY_PURPOSE, INCOME_RANGES, RELATIONSHIPS, SCORE_TYPES } from "@/lib/candidate-forms";
import { formatExpiryDate } from "@/lib/candidate-emails";

type State = "idle" | "loading" | "success" | "error";

const field =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-white/35 outline-none transition-colors focus:border-cyan/60";

const MAX_BYTES = 4 * 1024 * 1024;

const OS_OPTIONS = [
  ["windows", "Windows"],
  ["macos", "macOS"],
  ["linux", "Linux"],
  ["no_preference", "No preference"],
] as const;

export function ApplyForm({ jobSlug, screeningUrl }: { jobSlug: string; screeningUrl: string | null }) {
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [token, setToken] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [testUrl, setTestUrl] = useState<string | null>(screeningUrl);
  const [trackingUrl, setTrackingUrl] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [family, setFamily] = useState<number[]>([0]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get("resume");
    const hasFile = file instanceof File && file.size > 0;
    if (hasFile && file.size > MAX_BYTES) return fail("Resume must be 4 MB or smaller.");
    if (!hasFile && !String(form.get("resumeUrl") || "").trim()) return fail("Please upload your resume or share a link to it.");
    if (!token) return fail("Please complete the verification.");

    setState("loading");
    setError("");
    form.set("job", jobSlug);
    form.set("turnstileToken", token);
    try {
      const res = await fetch("/api/apply", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to submit.");
      setTestUrl(json.screeningUrl ?? screeningUrl);
      setTrackingUrl(json.trackingPath ? window.location.origin + json.trackingPath : null);
      setExpiresAt(typeof json.expiresAt === "string" ? json.expiresAt : null);
      setWarning(json.warning ?? "");
      setState("success");
    } catch (err) {
      fail(err instanceof Error ? err.message : "Failed to submit.");
      setResetKey((k) => k + 1);
    }
  }

  function fail(message: string) {
    setError(message);
    setState("error");
  }

  if (state === "success") {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col items-center gap-4 py-6 text-center"
      >
        <CheckCircle2 className="text-emerald-400" size={40} />
        <h3 className="font-display text-xl font-semibold">Application received</h3>
        <p className="max-w-md text-sm text-white/60">Thank you for applying. We review every application and will get back to you.</p>
        {warning && <p className="max-w-md text-sm text-amber-300">{warning}</p>}
        {trackingUrl && (
          <div className="mt-2 w-full max-w-md rounded-xl border border-cyan/30 bg-cyan/5 p-5 text-left">
            <p className="text-sm font-medium text-white">Save this link to track your application</p>
            <p className="mt-1 text-sm text-white/60">
              It&apos;s private to you. We also emailed it to the address you applied with. Bookmark or copy it now.
            </p>
            {expiresAt && (
              <p className="mt-2 text-sm text-amber-200/90">
                This screening link expires on {formatExpiryDate(expiresAt)} (5 full days after you applied).
              </p>
            )}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                readOnly
                value={trackingUrl}
                aria-label="Your private application link"
                onFocus={(e) => e.currentTarget.select()}
                className={`${field} min-w-0 flex-1 py-2 font-mono text-xs`}
              />
              <button
                type="button"
                onClick={() =>
                  navigator.clipboard.writeText(trackingUrl).then(
                    () => setCopied(true),
                    () => setCopied(false),
                  )
                }
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border py-2 border-white/15 bg-white/5 px-3 text-sm text-white/80 hover:border-white/40 hover:text-white"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <a href={trackingUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm text-cyan hover:underline">
              Open my application page <ExternalLink size={13} />
            </a>
            <p className="mt-3 text-xs text-white/45">
              Lost your link? Email{" "}
              <a href={`mailto:${siteConfig.email}`} className="text-cyan hover:underline">{siteConfig.email}</a>{" "}
              from the address you applied with.
            </p>
          </div>
        )}
        {testUrl && (
          <div className="mt-2 max-w-md rounded-xl border border-white/10 bg-white/5 p-5">
            <p className="text-sm text-white/75">
              Next step: log in to the screening test with this unique link and the email you applied with. Do not share it.
              {expiresAt ? ` The link expires on ${formatExpiryDate(expiresAt)}.` : ""}
            </p>
            <NeonButton href={testUrl} external className="mt-4">
              Log in to the screening test <ExternalLink size={15} />
            </NeonButton>
          </div>
        )}
      </motion.div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <input name="name" required minLength={2} maxLength={120} autoComplete="name" placeholder="Full name" className={field} />
        <input name="email" type="email" required maxLength={320} autoComplete="email" placeholder="Email" className={field} />
        <input name="phone" type="tel" required maxLength={20} pattern="\+?[0-9 ()\-]{8,20}" autoComplete="tel" placeholder="Phone (with country code)" className={field} />
        <input name="linkedin" type="url" maxLength={300} pattern="https://([a-z]{2,3}\.)?linkedin\.com/.+" placeholder="LinkedIn URL (optional)" className={field} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm text-white/60">
          Resume (PDF, DOC or DOCX, up to 4 MB)
          <input
            name="resume"
            type="file"
            accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="mt-2 block w-full text-sm text-white/70 file:mr-3 file:rounded-full file:border-0 file:bg-white/10 file:px-4 file:py-2 file:text-white/80"
          />
        </label>
        <label className="block text-sm text-white/60">
          Or a link to your resume
          <input name="resumeUrl" type="url" maxLength={500} pattern="https://.+" placeholder="https://..." className={`${field} mt-2`} />
        </label>
      </div>
      <label className="block text-sm text-white/60">
        Preferred operating system for work
        <select name="os" required defaultValue="" className={`${field} mt-2`}>
          <option value="" disabled>Select one</option>
          {OS_OPTIONS.map(([value, label]) => (
            <option key={value} value={value} className="bg-neutral-900">{label}</option>
          ))}
        </select>
      </label>
      <fieldset className="space-y-4">
        <legend className="text-sm font-medium text-white/80">Highest qualification</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <input name="qualDegree" required minLength={2} maxLength={160} placeholder="Degree (e.g. B.Tech Computer Science)" aria-label="Degree" className={field} />
          <input name="qualUniversity" required minLength={2} maxLength={160} placeholder="University / board" aria-label="University or board" className={field} />
          <input name="qualCollege" required minLength={2} maxLength={160} placeholder="College / school" aria-label="College or school" className={field} />
          <input name="qualYear" type="number" required min={1950} max={2100} step={1} inputMode="numeric" placeholder="Year of passing" aria-label="Year of passing" className={field} />
          <select name="qualScoreType" required defaultValue="" aria-label="Score type" className={field}>
            <option value="" disabled>Percentage or CGPA?</option>
            {SCORE_TYPES.map(([value, text]) => (
              <option key={value} value={value} className="bg-neutral-900">{text}</option>
            ))}
          </select>
          <input name="qualScore" type="number" required min={0} max={100} step="0.01" inputMode="decimal" placeholder="% or CGPA" aria-label="Percentage or CGPA" className={field} />
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <input name="currentCity" required minLength={2} maxLength={80} autoComplete="address-level2" placeholder="Current city" aria-label="Current city" className={field} />
        <label className="block text-sm text-white/60">
          Earliest date you can join
          <input name="joinDate" type="date" required className={`${field} mt-2`} />
        </label>
      </div>
      <fieldset className="text-sm text-white/65">
        <legend className="text-white/80">Able to work from our New Delhi office for at least 3 months?</legend>
        <div className="mt-2 flex gap-6">
          {(["yes", "no"] as const).map((v) => (
            <label key={v} className="flex items-center gap-2">
              <input type="radio" name="delhiOffice" value={v} required className="accent-cyan-400" /> {v === "yes" ? "Yes" : "No"}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-3 rounded-xl border border-white/10 p-4">
        <legend className="px-1 text-sm font-medium text-white/80">Family background</legend>
        <p className="text-xs leading-relaxed text-white/50">
          We ask for your household income range and your family members&apos; relationship and occupation {FAMILY_PURPOSE}. We don&apos;t
          ask for names, ages or individual incomes. Only the hiring team sees this.
        </p>
        <label className="block text-sm text-white/60">
          Household annual income
          <select name="householdIncome" required defaultValue="" className={`${field} mt-2`}>
            <option value="" disabled>Select a range</option>
            {INCOME_RANGES.map(([value, text]) => (
              <option key={value} value={value} className="bg-neutral-900">{text}</option>
            ))}
          </select>
        </label>
        <div className="space-y-3">
          <p className="text-sm text-white/60">Family members</p>
          {family.map((id, i) => (
            <div key={id} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[180px_1fr_auto]">
              <select name="familyRelationship" required defaultValue="" aria-label={`Family member ${i + 1} relationship`} className={`${field} col-span-2 sm:col-span-1`}>
                <option value="" disabled>Relationship</option>
                {RELATIONSHIPS.map(([value, text]) => (
                  <option key={value} value={value} className="bg-neutral-900">{text}</option>
                ))}
              </select>
              <input name="familyOccupation" required minLength={2} maxLength={100} placeholder="Occupation (e.g. teacher, homemaker)" aria-label={`Family member ${i + 1} occupation`} className={field} />
              <button
                type="button"
                onClick={() => setFamily((rows) => rows.filter((r) => r !== id))}
                disabled={family.length === 1}
                aria-label={`Remove family member ${i + 1}`}
                className="rounded-xl px-3 text-white/50 hover:text-white disabled:opacity-30"
              >
                <X size={16} />
              </button>
            </div>
          ))}
          {family.length < 12 && (
            <button
              type="button"
              onClick={() => setFamily((rows) => [...rows, Math.max(...rows) + 1])}
              className="inline-flex items-center gap-1.5 text-sm text-cyan hover:underline"
            >
              <Plus size={14} /> Add family member
            </button>
          )}
        </div>
      </fieldset>
      <textarea name="note" rows={4} maxLength={2000} placeholder="Anything you'd like us to know (optional)" className={field} />
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <label className="flex items-start gap-3 text-sm text-white/65">
        <input name="consent" type="checkbox" required className="mt-1 accent-cyan-400" />
        <span>
          I agree that Cogn&apos;AI&apos;tive may store and use these details and my resume to evaluate my application and contact me
          about this role. Only the hiring team sees them, and they are deleted 12 months after I apply. I can ask to access, correct
          or erase them, or withdraw consent, at any time by emailing{" "}
          <a href={`mailto:${siteConfig.grievanceEmail}`} className="text-cyan hover:underline">{siteConfig.grievanceEmail}</a>. See the{" "}
          <Link href="/privacy" target="_blank" className="text-cyan hover:underline">privacy notice</Link>.
        </span>
      </label>
      <label className="flex items-start gap-3 text-sm text-white/65">
        <input name="declaration" type="checkbox" required className="mt-1 accent-cyan-400" />
        <span>I declare that the details I have given are true and complete to the best of my knowledge.</span>
      </label>
      <Turnstile action="apply" onToken={setToken} resetKey={resetKey} />
      {state === "error" && <p className="text-sm text-red-400">{error}</p>}
      <NeonButton type="submit" className="w-full sm:w-auto" disabled={state === "loading"}>
        {state === "loading" ? (
          <>
            <Loader2 size={16} className="animate-spin" /> Submitting
          </>
        ) : (
          <>
            Submit application <Send size={15} />
          </>
        )}
      </NeonButton>
    </form>
  );
}
