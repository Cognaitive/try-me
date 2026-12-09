"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, KeyRound } from "lucide-react";
import { GlassCard, GradientText, NeonButton } from "@/components/ui";
import { getSupabasePortal } from "@/lib/supabase-portal";

const field =
  "w-full rounded-none border border-white/15 bg-white/5 px-4 py-3 text-sm text-white placeholder-white/35 outline-none focus:border-cyan/60";

function hashParams() {
  const raw = typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "";
  return new URLSearchParams(raw);
}

/** Recovery / reset: set a new portal password from the email link, then open /portal. */
export function UpdatePasswordClient() {
  const router = useRouter();
  const supabase = getSupabasePortal();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!supabase) {
      setError("Portal is not configured.");
      setReady(true);
      return;
    }
    let cancelled = false;
    (async () => {
      const search = new URLSearchParams(window.location.search);
      const hash = hashParams();

      const hashError = hash.get("error_description") || hash.get("error_code") || hash.get("error");
      if (hashError) {
        const desc = decodeURIComponent(hashError.replace(/\+/g, " "));
        setError(
          desc.toLowerCase().includes("expired") || desc.toLowerCase().includes("otp")
            ? "This reset link is invalid or expired. Request a new one from My portal (Forgot password), then open it in this same browser."
            : desc,
        );
        window.history.replaceState({}, "", "/portal/update-password");
        setReady(true);
        return;
      }

      const code = search.get("code");
      if (code) {
        const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
        if (cancelled) return;
        if (exErr) {
          setError("This reset link is invalid or expired. Request a new one from My portal.");
          setReady(true);
          return;
        }
        window.history.replaceState({}, "", "/portal/update-password");
      } else {
        const access_token = hash.get("access_token");
        const refresh_token = hash.get("refresh_token");
        const type = hash.get("type");
        if (access_token && refresh_token && (type === "recovery" || !type)) {
          const { error: setErr } = await supabase.auth.setSession({ access_token, refresh_token });
          if (cancelled) return;
          if (setErr) {
            setError("Could not open the reset session. Request a new reset link from My portal.");
            setReady(true);
            return;
          }
          window.history.replaceState({}, "", "/portal/update-password");
        } else {
          const tokenHash = search.get("token_hash");
          const otpType = search.get("type");
          if (tokenHash && otpType === "recovery") {
            const { error: otpErr } = await supabase.auth.verifyOtp({
              type: "recovery",
              token_hash: tokenHash,
            });
            if (cancelled) return;
            if (otpErr) {
              setError("This reset link is invalid or expired. Request a new one from My portal.");
              setReady(true);
              return;
            }
            window.history.replaceState({}, "", "/portal/update-password");
          }
        }
      }

      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      setHasSession(Boolean(data.session));
      if (!data.session) {
        setError(
          "No reset session found. Open the link from your email in this browser (same device you used for Forgot password), or set the password in Supabase Auth → Users.",
        );
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (password.length < 10) {
      setError("Use at least 10 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    setMsg("");
    const { error: upErr } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (upErr) {
      setError(upErr.message || "Could not update password.");
      return;
    }
    setMsg("Password updated. Opening portal...");
    router.replace("/portal");
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-md px-5 py-16">
      <h1 className="font-display text-3xl font-semibold">
        New <GradientText>password</GradientText>
      </h1>
      <GlassCard className="mt-8 rounded-none p-6">
        {!ready ? (
          <Loader2 className="animate-spin text-white/50" />
        ) : !hasSession ? (
          <div className="space-y-3">
            <p className="text-sm text-red-400" role="alert">
              {error || "Reset session missing."}
            </p>
            <Link href="/portal" className="inline-block text-sm text-cyan hover:underline">
              Back to My portal
            </Link>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={onSubmit}>
            <div className="flex items-center gap-2 font-medium text-white">
              <KeyRound size={18} className="text-cyan" /> Choose a new portal password
            </div>
            <p className="text-sm text-white/60">Use at least 10 characters. You will sign in with this password at My portal.</p>
            <input
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              className={field}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New password (10+ characters)"
            />
            <input
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              className={field}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Confirm password"
            />
            {error && (
              <p role="alert" className="text-sm text-red-400">
                {error}
              </p>
            )}
            {msg && (
              <p className="text-sm text-emerald-300" role="status">
                {msg}
              </p>
            )}
            <NeonButton type="submit" disabled={busy} className="w-full justify-center rounded-none px-5 py-2.5">
              {busy ? <Loader2 size={15} className="animate-spin" /> : null} Save password
            </NeonButton>
          </form>
        )}
      </GlassCard>
    </div>
  );
}
