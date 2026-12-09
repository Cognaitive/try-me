"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { GlassCard, GradientText, NeonButton } from "@/components/ui";
import { getSupabasePortal } from "@/lib/supabase-portal";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { siteConfig } from "@/lib/site-config";

const field =
  "w-full rounded-none border border-white/15 bg-white/5 px-4 py-3 text-sm text-white placeholder-white/35 outline-none focus:border-cyan/60";

type Peek = { email: string; name: string; jobTitle: string; hasAuthUser: boolean };

function authMsg(err: { message?: string } | null | undefined) {
  const m = (err?.message || "").toLowerCase();
  if (m.includes("confirm") || m.includes("not confirmed")) {
    return "Confirm the signup email for this address first (or ask HR to disable Confirm email in Supabase Auth), then open this invite link again.";
  }
  if (m.includes("already") || m.includes("registered") || m.includes("exists")) {
    return "An account already exists for this email. Use Forgot password on My portal if the password you chose does not work.";
  }
  return err?.message || "Could not create or sign in to the account.";
}

export function SetPasswordClient({ token }: { token: string }) {
  const router = useRouter();
  const supabase = getSupabasePortal();
  const valid = /^[0-9a-f]{64}$/.test(token);
  const [peek, setPeek] = useState<Peek | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(valid ? "" : "Invalid invite link.");
  const [loading, setLoading] = useState(valid);

  useEffect(() => {
    if (!valid) return;
    const client = getSupabasePortal() || getSupabaseBrowser();
    let cancelled = false;
    (async () => {
      if (!client) {
        setError("Portal is not configured.");
        setLoading(false);
        return;
      }
      const { data, error: rpcError } = await client.rpc("site_portal_invite_peek", { p_token: token });
      if (cancelled) return;
      if (rpcError) setError("This invite link is invalid or expired.");
      else setPeek(data as Peek);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [token, valid]);

  async function ensureSession(email: string, pwd: string): Promise<string | null> {
    if (!supabase) return "Portal is not configured.";

    const { data: up, error: upErr } = await supabase.auth.signUp({ email, password: pwd });
    if (!upErr && up.session) return null;

    const { error: signErr } = await supabase.auth.signInWithPassword({ email, password: pwd });
    if (!signErr) return null;

    const m = (upErr?.message || signErr.message || "").toLowerCase();
    if (m.includes("confirm") || m.includes("not confirmed")) {
      return authMsg(signErr.message.toLowerCase().includes("confirm") ? signErr : upErr);
    }

    // Account exists but this password is wrong, or signup was blocked: send recovery.
    const redirectTo = `${siteConfig.url}/portal/update-password`;
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (resetErr) {
      return `${authMsg(signErr)} Also could not send a reset email: ${resetErr.message}`;
    }
    return "We could not sign you in with that password (the account may already exist with a different one). Check your inbox for a password reset link, set a new password, then sign in at My portal.";
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !peek) return;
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

    const email = peek.email.trim().toLowerCase();
    const sessionErr = await ensureSession(email, password);
    if (sessionErr) {
      setBusy(false);
      setError(sessionErr);
      return;
    }

    const { error: bindErr } = await supabase.rpc("site_portal_bind_invite", { p_token: token });
    if (bindErr) {
      setBusy(false);
      setError(bindErr.message || "Could not link your profile.");
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const access = sessionData.session?.access_token;
    if (access) {
      try {
        await fetch("/api/portal/login-ready", {
          method: "POST",
          headers: { Authorization: `Bearer ${access}` },
        });
      } catch {
        // Login email is best-effort; portal access still works.
      }
    }

    setBusy(false);
    router.replace("/portal");
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-md px-5 py-16">
      <h1 className="font-display text-3xl font-semibold">
        Set <GradientText>password</GradientText>
      </h1>
      <GlassCard className="mt-8 rounded-none p-6">
        {loading ? (
          <Loader2 className="animate-spin text-white/50" />
        ) : error && !peek ? (
          <p className="text-sm text-red-400" role="alert">
            {error}
          </p>
        ) : peek ? (
          <form className="space-y-3" onSubmit={onSubmit}>
            <div className="flex items-center gap-2 font-medium text-white">
              <ShieldCheck size={18} className="text-cyan" /> Portal access
            </div>
            <p className="text-sm text-white/60">
              Hi {peek.name}. Create a password for <strong className="text-white">{peek.email}</strong> ({peek.jobTitle}).
            </p>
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
            <NeonButton type="submit" disabled={busy || !supabase} className="w-full justify-center rounded-none px-5 py-2.5">
              {busy ? <Loader2 size={15} className="animate-spin" /> : null} Save and open portal
            </NeonButton>
          </form>
        ) : null}
      </GlassCard>
    </div>
  );
}
