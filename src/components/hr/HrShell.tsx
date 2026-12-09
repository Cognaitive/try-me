"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { GradientText } from "@/components/ui";
import { cn } from "@/lib/cn";
import { peekAdminAccess, resolveAdminAccess } from "@/lib/hr/admin-access";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

const ADMIN_NAV = [
  { href: "/hr", label: "Overview", match: (p: string) => p === "/hr" },
  { href: "/hr/employees", label: "People", match: (p: string) => p.startsWith("/hr/employees") },
  { href: "/hr/onboarding", label: "Onboarding", match: (p: string) => p.startsWith("/hr/onboarding") },
  { href: "/hr/offers", label: "Offers", match: (p: string) => p.startsWith("/hr/offers") },
  { href: "/hr/emails", label: "Emails", match: (p: string) => p.startsWith("/hr/emails") },
  { href: "/hr/payroll", label: "Payroll", match: (p: string) => p.startsWith("/hr/payroll") },
  { href: "/hr/workspace", label: "Workspace", match: (p: string) => p.startsWith("/hr/workspace") },
  { href: "/hr/attendance", label: "Attendance", match: (p: string) => p.startsWith("/hr/attendance") },
  { href: "/hr/leaves", label: "Leaves", match: (p: string) => p.startsWith("/hr/leaves") },
  { href: "/hr/goals", label: "Goals", match: (p: string) => p.startsWith("/hr/goals") },
  { href: "/portal", label: "My portal", match: (p: string) => p.startsWith("/portal") },
] as const;

const EMPLOYEE_NAV = [
  { href: "/hr", label: "Overview", match: (p: string) => p === "/hr" },
  { href: "/portal", label: "My portal", match: (p: string) => p.startsWith("/portal") },
  { href: "/login", label: "Document login", match: (p: string) => p.startsWith("/login") },
] as const;

/** Shared chrome for /hr/* : square edges, underscored nav. Admin-only links stay hidden for non-admins. */
export function HrShell({
  eyebrow = "People",
  title,
  lede,
  children,
  actions,
}: {
  eyebrow?: string;
  title: ReactNode;
  lede?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const pathname = usePathname() ?? "/hr";
  const supabase = getSupabaseBrowser();
  const [isAdmin, setIsAdmin] = useState(() => peekAdminAccess()?.isAdmin ?? false);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    (async () => {
      const access = await resolveAdminAccess(supabase);
      if (!cancelled) setIsAdmin(Boolean(access?.isAdmin));
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const nav = isAdmin ? ADMIN_NAV : EMPLOYEE_NAV;

  return (
    <div className="mx-auto max-w-6xl px-5 py-12 sm:px-6">
      <nav className="flex gap-0 overflow-x-auto border-b border-white/15" aria-label="HR sections">
        {nav.map((item) => {
          const active = item.match(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch
              className={cn(
                "-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition-colors",
                active ? "border-cyan text-white" : "border-transparent text-white/50 hover:text-white",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-wider text-white/45">
            {eyebrow} · Cogn&apos;AI&apos;tive
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            {typeof title === "string" ? <GradientText>{title}</GradientText> : title}
          </h1>
          {lede && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/65">{lede}</p>}
        </div>
        {actions}
      </div>

      <div className="mt-8">{children}</div>
    </div>
  );
}
