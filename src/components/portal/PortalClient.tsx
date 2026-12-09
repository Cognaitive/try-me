"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import { Loader2, LogOut } from "lucide-react";
import { GlassCard, GradientText, NeonButton } from "@/components/ui";
import { HiddenMoney } from "@/components/hr/HiddenMoney";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { PortalLeaves } from "@/components/portal/PortalLeaves";
import { PortalGoals } from "@/components/portal/PortalGoals";
import { PortalAttendance } from "@/components/portal/PortalAttendance";
import { getSupabasePortal } from "@/lib/supabase-portal";
import { siteConfig } from "@/lib/site-config";
import { cn } from "@/lib/cn";

type PortalTab = "workplace" | "attendance" | "leaves" | "goals";

type PortalMe = {
  applicationId: string;
  name: string;
  email: string;
  jobTitle: string;
  status: string;
  stipendInr: number | null;
  workspaceEmail: string | null;
  workspaceStatus: string | null;
  documentCount: number;
  verificationSubmitted: boolean;
  trackingHint: string;
  payslips: {
    id: string;
    month: string;
    grossInr: number;
    deductionsInr: number;
    netInr: number;
    status: string;
  }[];
};

const field =
  "w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder-white/35 outline-none focus:border-cyan/60";

function Shell({
  children,
  tab,
  onTab,
  showTabs,
}: {
  children: React.ReactNode;
  tab?: PortalTab;
  onTab?: (t: PortalTab) => void;
  showTabs?: boolean;
}) {
  const tabs: { id: PortalTab; label: string }[] = [
    { id: "workplace", label: "Workplace" },
    { id: "attendance", label: "Attendance" },
    { id: "leaves", label: "Leaves" },
    { id: "goals", label: "Goals" },
  ];
  return (
    <div className="mx-auto max-w-3xl px-5 py-12 sm:px-6">
      <p className="text-sm uppercase tracking-wider text-white/45">Employee portal · Cogn&apos;AI&apos;tive</p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
        <GradientText>My workplace</GradientText>
      </h1>
      {showTabs && tab && onTab && (
        <nav className="mt-6 flex gap-0 overflow-x-auto border-b border-white/15" aria-label="Portal sections">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTab(t.id)}
              className={cn(
                "-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm transition-colors",
                tab === t.id ? "border-cyan text-white" : "border-transparent text-white/50 hover:text-white",
              )}
            >
              {t.label}
            </button>
          ))}
        </nav>
      )}
      <div className="mt-8">{children}</div>
    </div>
  );
}

const SIGN_IN_MS = 12_000;

function LoginForm() {
  const supabase = getSupabasePortal()!;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [msgOk, setMsgOk] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    setMsgOk(false);
    try {
      const result = await Promise.race([
        supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }),
        new Promise<never>((_, reject) => {
          window.setTimeout(() => reject(new Error("timeout")), SIGN_IN_MS);
        }),
      ]);
      if (result.error) {
        const m = result.error.message.toLowerCase();
        if (m.includes("rate limit") || m.includes("email rate")) {
          setMsg("Too many Auth emails were sent. Wait about an hour, then try Forgot password once. Or set the password in Supabase Auth → Users.");
        } else if (m.includes("confirm") || m.includes("not confirmed")) {
          setMsg("Confirm your email from the signup message, then try again. Or ask HR to disable Confirm email in Supabase Auth.");
        } else if (result.error.status === 429) {
          setMsg("Too many sign-in attempts. Wait a few minutes and try again.");
        } else if (result.error.status && result.error.status < 500) {
          setMsg("That email and password did not match. Use Forgot password below to set a new one (once the email rate limit cools down).");
        } else {
          setMsg("Could not reach the sign-in service. Try again.");
        }
      }
    } catch (err) {
      setMsg(
        err instanceof Error && err.message === "timeout"
          ? "Sign-in is taking too long. Refresh the page and try once more."
          : "Could not reach the sign-in service. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onForgot() {
    const addr = email.trim().toLowerCase();
    if (!addr) {
      setMsgOk(false);
      setMsg("Enter your email above, then tap Forgot password.");
      return;
    }
    setBusy(true);
    setMsg("");
    setMsgOk(false);
    // Always land on the hiring site, never the billing app Site URL fallback.
    const redirectTo = `${siteConfig.url}/portal/update-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(addr, { redirectTo });
    setBusy(false);
    if (error) {
      const m = (error.message || "").toLowerCase();
      setMsg(
        m.includes("rate limit") || m.includes("email rate")
          ? "Auth email rate limit hit. Wait about an hour before requesting another reset. Faster path: Supabase Auth → Users → that email → set password / confirm."
          : error.message || "Could not send reset email.",
      );
      return;
    }
    setMsgOk(true);
    setMsg("If an account exists for that email, a reset link is on the way. Open it to choose a new password.");
  }

  return (
    <GlassCard className="p-6">
      <form className="space-y-3" onSubmit={onSubmit}>
        <p className="text-sm text-white/60">Sign in with the password you set from your invite email.</p>
        <input type="email" required autoComplete="username" className={field} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" />
        <input type="password" required autoComplete="current-password" className={field} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" />
        {msg && (
          <p role="alert" className={`text-sm ${msgOk ? "text-emerald-300" : "text-red-400"}`}>
            {msg}
          </p>
        )}
        <NeonButton type="submit" disabled={busy} className="w-full justify-center px-5 py-2.5">
          {busy ? <Loader2 size={15} className="animate-spin" /> : null} Sign in
        </NeonButton>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onForgot()}
          className="w-full text-center text-sm text-cyan hover:underline disabled:opacity-50"
        >
          Forgot password
        </button>
        <p className="text-xs text-white/45">
          Need an invite? Ask HR, or use{" "}
          <Link href="/login" className="text-cyan hover:underline">
            candidate login
          </Link>{" "}
          with your application token for documents.
        </p>
      </form>
    </GlassCard>
  );
}

export function PortalClient() {
  const supabase = getSupabasePortal();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(() => !getSupabasePortal());
  const [me, setMe] = useState<PortalMe | null>(null);
  const [error, setError] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimMsg, setClaimMsg] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [tab, setTab] = useState<PortalTab>("workplace");

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (!s) {
        setMe(null);
        setError("");
        setClaimMsg("");
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !session) return;
    let cancelled = false;
    (async () => {
      const { data, error: e } = await supabase.rpc("site_portal_me");
      if (cancelled) return;
      if (e) {
        setError(e.message);
        setMe(null);
        return;
      }
      setError("");
      setClaimMsg("");
      setMe(data as PortalMe);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, session, reloadKey]);

  async function claimProfile() {
    if (!supabase) return;
    setClaimBusy(true);
    setClaimMsg("");
    const { error: e } = await supabase.rpc("site_portal_claim");
    setClaimBusy(false);
    if (e) {
      const m = e.message || "";
      if (m.includes("linked_elsewhere")) {
        setClaimMsg("This application is linked to an older login. Ask HR to click Link account on /hr/emails.");
      } else if (m.includes("not_found") || m.includes("P0002")) {
        setClaimMsg("No offered application matches this email. Ask HR to check status and email on the application.");
      } else {
        setClaimMsg(m || "Could not link profile.");
      }
      return;
    }
    setReloadKey((k) => k + 1);
  }
  if (!supabase) return <Shell><GlassCard className="p-6 text-white/60">Portal is not configured.</GlassCard></Shell>;
  if (!ready) return <Shell><Loader2 className="animate-spin text-white/50" /></Shell>;
  if (!session) return <Shell><LoginForm /></Shell>;

  return (
    <Shell tab={tab} onTab={setTab} showTabs={Boolean(me)}>
      <div className="mb-4 flex justify-end">
        <button
          type="button"
          onClick={() => void supabase.auth.signOut()}
          className="inline-flex items-center gap-1.5 text-sm text-white/55 hover:text-white"
        >
          <LogOut size={14} /> Sign out
        </button>
      </div>

      {!me && !error && (
        <div className="flex items-center gap-2 text-sm text-white/55">
          <Loader2 size={16} className="animate-spin" /> Loading your workplace...
        </div>
      )}

      {error && (
        <GlassCard className="mb-4 space-y-3 rounded-none p-5">
          <p className="text-sm text-red-400" role="alert">
            {error.includes("not_found") || error.includes("P0002")
              ? "No employee profile is linked to this login yet. If this is the email you applied with, link it below."
              : error}
          </p>
          {(error.includes("not_found") || error.includes("P0002")) && (
            <button
              type="button"
              disabled={claimBusy}
              onClick={() => void claimProfile()}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-none border border-cyan/40 bg-cyan/10 px-4 text-sm text-cyan hover:bg-cyan/20 disabled:opacity-50"
            >
              {claimBusy ? <Loader2 size={14} className="animate-spin" /> : null}
              Link my employee profile
            </button>
          )}
          {claimMsg && (
            <p className="text-sm text-amber-200" role="status">
              {claimMsg}
            </p>
          )}
        </GlassCard>
      )}

      {me && tab === "attendance" && <PortalAttendance />}
      {me && tab === "leaves" && <PortalLeaves />}
      {me && tab === "goals" && <PortalGoals />}

      {me && tab === "workplace" && (
        <div className="space-y-6">
          <GlassCard className="rounded-none p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-white">{me.name}</h2>
                <p className="mt-1 text-sm text-white/55">
                  {me.jobTitle} · {me.email}
                </p>
                <div className="mt-2">
                  <HrStatusBadge status={me.status} />
                </div>
              </div>
              <div className="rounded-none border border-white/10 bg-white/[0.03] px-4 py-3 text-right">
                <p className="text-xs uppercase tracking-wide text-white/45">Monthly stipend</p>
                <div className="mt-1 text-lg text-white">
                  <HiddenMoney amountInr={me.stipendInr} label="Monthly stipend" />
                </div>
              </div>
            </div>
            {me.workspaceEmail && (
              <p className="mt-4 text-sm text-white/60">
                Workspace: <span className="text-cyan">{me.workspaceEmail}</span>
                {me.workspaceStatus ? ` (${me.workspaceStatus})` : ""}
              </p>
            )}
          </GlassCard>

          <GlassCard className="rounded-none p-6">
            <h2 className="font-display text-lg font-semibold text-white">Onboarding</h2>
            <ul className="mt-3 space-y-2 text-sm text-white/65">
              <li>Verification: {me.verificationSubmitted ? "submitted" : "pending"}</li>
              <li>Documents uploaded: {me.documentCount}</li>
              <li className="text-white/45">{me.trackingHint}</li>
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <NeonButton href="/login" className="rounded-none px-4 py-2 text-sm">
                Open document login
              </NeonButton>
              <NeonButton href="/hr" variant="ghost" className="rounded-none px-4 py-2 text-sm">
                Joining hub
              </NeonButton>
            </div>
          </GlassCard>

          <GlassCard className="overflow-hidden rounded-none p-0">
            <div className="border-b border-white/10 px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-white">Payslips</h2>
              <p className="mt-1 text-xs text-white/45">
                Issued after each month ends. Amounts stay hidden until you tap the eye.
              </p>
            </div>
            {me.payslips.length === 0 ? (
              <p className="p-6 text-sm text-white/55">No issued payslips yet. They appear after the month ends.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-sm text-white/75">
                  <thead>
                    <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-white/40">
                      <th className="px-4 py-3 font-medium">Month</th>
                      <th className="px-4 py-3 font-medium">Gross</th>
                      <th className="px-4 py-3 font-medium">Net</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {me.payslips.map((p) => (
                      <tr key={p.id} className="border-b border-white/5">
                        <td className="px-4 py-3 font-mono text-xs">{p.month}</td>
                        <td className="px-4 py-3">
                          <HiddenMoney amountInr={p.grossInr} />
                        </td>
                        <td className="px-4 py-3">
                          <HiddenMoney amountInr={p.netInr} />
                        </td>
                        <td className="px-4 py-3">
                          <HrStatusBadge status={p.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlassCard>
        </div>
      )}
    </Shell>
  );
}
