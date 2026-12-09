"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { GlassCard, GradientText, NeonButton } from "@/components/ui";

const field =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-white/35 outline-none transition-colors focus:border-cyan/60";

const isTrackingToken = (t: string) => /^[0-9a-f]{64}$/i.test(t);

/** Pull a 64-hex tracking token from a pasted value or /applications/<token> URL. */
export function extractTrackingToken(raw: string): string | null {
  const trimmed = raw.trim();
  if (isTrackingToken(trimmed)) return trimmed.toLowerCase();
  try {
    const u = new URL(trimmed);
    const m = u.pathname.match(/\/applications\/([0-9a-f]{64})\/?$/i);
    if (m) return m[1].toLowerCase();
  } catch {
    /* not a URL */
  }
  const path = trimmed.match(/\/applications\/([0-9a-f]{64})/i);
  if (path) return path[1].toLowerCase();
  const bare = trimmed.match(/\b([0-9a-f]{64})\b/i);
  return bare ? bare[1].toLowerCase() : null;
}

export function CandidateLoginPage({ initialToken = "" }: { initialToken?: string }) {
  const router = useRouter();
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const token = useMemo(() => extractTrackingToken(tokenInput), [tokenInput]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      setError("Paste your private application link or the 64-character token from your email.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/applications/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Could not verify.");
      router.push(`/applications/${token}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-5 py-16">
      <h1 className="font-display text-3xl font-semibold">
        Candidate <GradientText>login</GradientText>
      </h1>
      <GlassCard className="mt-8 p-6">
        <form className="space-y-3" onSubmit={onSubmit}>
          <div className="flex items-center gap-2 font-medium text-white">
            <ShieldCheck size={18} className="text-cyan" /> Open your application
          </div>
          <p className="text-sm text-white/60">
            Use the private link from your confirmation or offer email, plus the email you applied with. You stay signed
            in on this device for 2 hours.
          </p>
          <label className="block text-xs uppercase tracking-wide text-white/45">
            Application link or token
            <input
              type="text"
              required
              autoComplete="off"
              spellCheck={false}
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="https://www.cognaitive.in/applications/… or token"
              className={`${field} mt-1.5`}
            />
          </label>
          <label className="block text-xs uppercase tracking-wide text-white/45">
            Email you applied with
            <input
              type="email"
              required
              maxLength={320}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className={`${field} mt-1.5`}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          <NeonButton type="submit" disabled={busy || !email || !tokenInput} className="w-full justify-center px-5 py-2.5">
            {busy ? <Loader2 size={15} className="animate-spin" /> : null} Continue
          </NeonButton>
        </form>
      </GlassCard>
    </div>
  );
}
