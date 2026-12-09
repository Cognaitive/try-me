"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { Eye, EyeOff, Loader2, LogIn } from "lucide-react";
import { GlassCard, GradientText, NeonButton } from "@/components/ui";
import { clearAdminAccess, peekAdminAccess, resolveAdminAccess } from "@/lib/hr/admin-access";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

/** Client-side brake only; Supabase Auth rate-limits sign-ins server-side as well. */
const THROTTLE_KEY = "admin_login_throttle";
const MAX_FAILS = 5;
const LOCK_MS = 60_000;

function readThrottle(): { fails: number; until: number } {
  try {
    return JSON.parse(localStorage.getItem(THROTTLE_KEY) || "") as { fails: number; until: number };
  } catch {
    return { fails: 0, until: 0 };
  }
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-5 py-16">
      <h1 className="font-display text-3xl font-semibold">
        Admin <GradientText>dashboard</GradientText>
      </h1>
      <GlassCard className="mt-8 p-6">{children}</GlassCard>
    </div>
  );
}

function SignIn() {
  const supabase = getSupabaseBrowser()!;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    const t = readThrottle();
    if (t.until > Date.now()) {
      setMsg(`Too many failed attempts. Try again in ${Math.ceil((t.until - Date.now()) / 1000)} seconds.`);
      return;
    }
    setBusy(true);
    setMsg("");
    clearAdminAccess();
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (!error) {
      localStorage.removeItem(THROTTLE_KEY);
      return;
    }
    const fails = t.fails + 1;
    localStorage.setItem(THROTTLE_KEY, JSON.stringify(fails >= MAX_FAILS ? { fails: 0, until: Date.now() + LOCK_MS } : { fails, until: 0 }));
    if (error.status === 429) setMsg("Too many sign-in attempts. Wait a few minutes and try again.");
    else if (error.status && error.status < 500) setMsg("Incorrect email or password.");
    else setMsg("Could not reach the sign-in service. Try again.");
  }

  const field =
    "w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder-white/35 outline-none focus:border-cyan/60";

  return (
    <form onSubmit={signIn} className="space-y-3">
      <p className="text-sm text-white/60">Sign in with your admin email and password.</p>
      <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@cognaitive.in" aria-label="Email" className={field} />
      <div className="relative">
        <input
          type={showPassword ? "text" : "password"} required autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} placeholder="Password" aria-label="Password" className={`${field} pr-10`}
        />
        <button
          type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 px-3 text-white/50 hover:text-white"
        >
          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {msg && <p role="alert" className="text-sm text-red-400">{msg}</p>}
      <NeonButton type="submit" disabled={busy || !email || !password}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />} Sign in
      </NeonButton>
    </form>
  );
}

/** Gates admin UI: loading → login → allow-list check → children(email, session). */
export function AdminAuth({ children }: { children: (email: string, session: Session) => ReactNode }) {
  const supabase = getSupabaseBrowser();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(() => peekAdminAccess()?.isAdmin ?? null);
  const [checkError, setCheckError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
      const cached = peekAdminAccess(data.session?.user?.id);
      if (cached) setIsAdmin(cached.isAdmin);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (!s) {
        clearAdminAccess();
        setIsAdmin(null);
        setCheckError("");
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !session?.user?.id) return;
    let cancelled = false;
    (async () => {
      const access = await resolveAdminAccess(supabase);
      if (cancelled) return;
      if (!access) {
        setCheckError("Could not verify admin access.");
        setIsAdmin(false);
        return;
      }
      setCheckError("");
      setIsAdmin(access.isAdmin);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, session?.user?.id]);

  if (!supabase) return <Shell><p className="text-white/60">Supabase is not configured for this deployment.</p></Shell>;
  if (!ready) return <Shell><Loader2 className="animate-spin text-white/50" /></Shell>;
  if (!session) return <Shell><SignIn /></Shell>;
  if (isAdmin === null) return <Shell><Loader2 className="animate-spin text-white/50" /></Shell>;
  if (!isAdmin) {
    return (
      <Shell>
        {checkError ? (
          <p className="text-white/70" role="alert">
            Admin check failed: {checkError}
          </p>
        ) : (
          <p className="text-white/70">{session.user.email} is not on the admin allow-list.</p>
        )}
        <NeonButton variant="ghost" className="mt-4" onClick={() => { clearAdminAccess(); void supabase.auth.signOut(); }}>
          Sign out
        </NeonButton>
      </Shell>
    );
  }
  return <>{children(session.user.email ?? "", session)}</>;
}
