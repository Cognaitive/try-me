"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { GlassCard, GradientText, NeonButton } from "@/components/ui";
import { clearAdminAccess, peekAdminAccess, resolveAdminAccess } from "@/lib/hr/admin-access";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { siteConfig } from "@/lib/site-config";
import {
  ACTIVE_JOINED,
  ONBOARDING_STATUSES,
  PEOPLE_STATUSES,
  parseAdminApplications,
} from "@/lib/hr/applications";
import { hrPanel } from "@/lib/hr/ui";

const ADMIN_LINKS = [
  { href: "/hr/offers", title: "Offers", blurb: "Stipend, offer letter editor, email offer" },
  { href: "/hr/emails", title: "Emails", blurb: "Portal invites, offer and rejection mail" },
  { href: "/hr/payroll", title: "Payroll", blurb: "Issue payment slips from live stipend" },
  { href: "/hr/workspace", title: "Workspace", blurb: "Suggest and track @cognaitive.in emails" },
  { href: "/hr/employees", title: "People", blurb: "Offer and joined directory" },
  { href: "/hr/onboarding", title: "Onboarding", blurb: "Joining queue and doc checklist" },
  { href: "/hr/attendance", title: "Attendance", blurb: "Today check-in / check-out punches" },
  { href: "/hr/leaves", title: "Leaves", blurb: "Approve leave and WFH requests" },
  { href: "/hr/goals", title: "Goals", blurb: "Review employee goal setting" },
] as const;

const EMPLOYEE_LINKS = [
  { href: "/portal", title: "My portal", blurb: "Workplace, attendance, leaves, goals, payslips" },
  { href: "/login", title: "Document login", blurb: "Private application link for uploads" },
] as const;

type Counts = { people: number; onboarding: number; attendance: number; payroll: number };

export function HrHubClient() {
  const supabase = getSupabaseBrowser();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(() => !getSupabaseBrowser());
  const [isAdmin, setIsAdmin] = useState(() => peekAdminAccess()?.isAdmin ?? false);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [loadingCounts, setLoadingCounts] = useState(false);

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
        setIsAdmin(false);
        setCounts(null);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !session) return;
    let cancelled = false;
    (async () => {
      setLoadingCounts(true);
      const access = await resolveAdminAccess(supabase);
      if (cancelled) return;
      const admin = Boolean(access?.isAdmin);
      setIsAdmin(admin);
      if (!admin) {
        setCounts(null);
        setLoadingCounts(false);
        return;
      }
      const { data } = await supabase.rpc("site_admin_data");
      if (cancelled) return;
      const apps = parseAdminApplications(data);
      const people = apps.filter((a) => PEOPLE_STATUSES.has(a.status)).length;
      const onboarding = apps.filter((a) => ONBOARDING_STATUSES.has(a.status)).length;
      const joined = apps.filter(ACTIVE_JOINED).length;
      setCounts({ people, onboarding, attendance: joined, payroll: joined });
      setLoadingCounts(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, session]);

  const stats = useMemo(() => {
    if (!ready || !isAdmin) return null;
    if (loadingCounts) return null;
    if (!counts) return null;
    return [
      { label: "People", value: String(counts.people) },
      { label: "Onboarding", value: String(counts.onboarding) },
      { label: "Attendance", value: String(counts.attendance) },
      { label: "Payroll", value: String(counts.payroll) },
    ];
  }, [ready, loadingCounts, isAdmin, counts]);

  const navLinks = isAdmin
    ? [{ href: "/hr", title: "Overview" }, ...ADMIN_LINKS, { href: "/portal", title: "My portal" }]
    : [
        { href: "/hr", title: "Overview" },
        { href: "/portal", title: "My portal" },
        { href: "/login", title: "Document login" },
      ];

  return (
    <div className="mx-auto max-w-6xl px-5 py-12 sm:px-6">
      <nav className="flex gap-0 overflow-x-auto border-b border-white/15" aria-label="HR sections">
        {navLinks.map((l) => {
          const active = l.href === "/hr";
          return (
            <Link
              key={l.href}
              href={l.href}
              prefetch
              className={
                active
                  ? "-mb-px shrink-0 whitespace-nowrap border-b-2 border-cyan px-3 py-2.5 text-sm text-white"
                  : "-mb-px shrink-0 whitespace-nowrap border-b-2 border-transparent px-3 py-2.5 text-sm text-white/50 hover:text-white"
              }
            >
              {l.title}
            </Link>
          );
        })}
      </nav>

      <p className="mt-8 text-sm uppercase tracking-wider text-white/45">People · Cogn&apos;AI&apos;tive</p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
        <GradientText>{isAdmin ? "HR portal" : "Joining hub"}</GradientText>
      </h1>
      <p className="mt-4 max-w-2xl text-sm leading-relaxed text-white/65">
        {isAdmin
          ? "Admin people ops for offers, emails, payroll, and workspace. Employees use My portal for their own onboarding and payslips."
          : "Your workplace tools live in My portal. Document uploads use your private application link after you accept an offer."}
      </p>

      {isAdmin && (
        <>
          <div className="mt-8 grid gap-3 sm:grid-cols-4">
            {stats
              ? stats.map((s) => (
                  <div key={s.label} className={`${hrPanel} p-4`}>
                    <p className="text-xs uppercase tracking-wide text-white/45">{s.label}</p>
                    <p className="mt-2 font-display text-xl font-semibold text-white">{s.value}</p>
                  </div>
                ))
              : Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className={`${hrPanel} flex items-center justify-center p-4`}>
                    <Loader2 className="animate-spin text-white/40" size={18} />
                  </div>
                ))}
          </div>
          <p className="mt-2 text-xs text-white/40">Live counts from applications (offered to joined).</p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {ADMIN_LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="group">
                <div className={`${hrPanel} h-full p-5 transition-colors group-hover:border-cyan/40 sm:p-6`}>
                  <h2 className="font-display text-lg font-semibold text-white">{l.title}</h2>
                  <p className="mt-2 text-sm text-white/55">{l.blurb}</p>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      {!isAdmin && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {EMPLOYEE_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="group">
              <div className={`${hrPanel} h-full p-5 transition-colors group-hover:border-cyan/40 sm:p-6`}>
                <h2 className="font-display text-lg font-semibold text-white">{l.title}</h2>
                <p className="mt-2 text-sm text-white/55">{l.blurb}</p>
              </div>
            </Link>
          ))}
        </div>
      )}

      <div className="mt-10 space-y-6">
        {!isAdmin && (
          <div className={`${hrPanel} p-6 sm:p-8`}>
            <h2 className="font-display text-xl font-semibold">Need admin tools?</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/65">
              Offers, payroll, and workspace are for allow-listed admins only. Sign in at{" "}
              <Link href="/admin" className="text-cyan hover:underline">
                /admin
              </Link>{" "}
              with an admin account.
            </p>
          </div>
        )}

        <div className={`${hrPanel} p-6 sm:p-8`}>
          <h2 className="font-display text-xl font-semibold">Joining pack (offer accepted)</h2>
          <p className="mt-3 text-sm leading-relaxed text-white/65">
            After you accept an offer, open the private URL from your offer email (
            <code className="text-cyan">/applications/&lt;token&gt;</code>), confirm the email you applied with, then
            complete verification and document uploads.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <NeonButton href="/portal" className="rounded-none px-5 py-2.5">
              Open My portal
            </NeonButton>
            <NeonButton href="/login" variant="ghost" className="rounded-none px-5 py-2.5">
              Document login
            </NeonButton>
          </div>
        </div>

        <div className={`${hrPanel} p-6 sm:p-8`}>
          <h2 className="font-display text-xl font-semibold">Privacy</h2>
          <p className="mt-3 text-sm leading-relaxed text-white/65">
            Read the{" "}
            <Link href="/privacy" className="text-cyan hover:underline">
              privacy notice
            </Link>
            . Complaints:{" "}
            <a href={`mailto:${siteConfig.grievanceEmail}`} className="text-cyan hover:underline">
              {siteConfig.grievanceEmail}
            </a>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
