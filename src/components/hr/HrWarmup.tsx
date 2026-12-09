"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { resolveAdminAccess } from "@/lib/hr/admin-access";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

const PREFETCH = [
  "/hr",
  "/hr/employees",
  "/hr/onboarding",
  "/hr/offers",
  "/hr/emails",
  "/hr/payroll",
  "/hr/workspace",
  "/hr/attendance",
  "/hr/leaves",
  "/hr/goals",
  "/portal",
];

/** Warms admin allow-list cache and prefetches HR routes so tab switches stay snappy. */
export function HrWarmup({ children }: { children: ReactNode }) {
  const router = useRouter();
  const supabase = getSupabaseBrowser();

  useEffect(() => {
    if (!supabase) return;
    void resolveAdminAccess(supabase);
    for (const href of PREFETCH) router.prefetch(href);
  }, [supabase, router]);

  return children;
}
