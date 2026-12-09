"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, LogOut, RefreshCw } from "lucide-react";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { GlassCard } from "@/components/ui";
import { HrShell } from "@/components/hr/HrShell";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import type { HrPerson } from "@/lib/hr/types";
import { PEOPLE_STATUSES, parseAdminApplications, type HrAppRow } from "@/lib/hr/applications";

function toPerson(a: HrAppRow): HrPerson {
  const status = a.employmentEndedAt ? "exited" : a.status;
  return {
    id: a.id,
    code: a.id.slice(0, 8).toUpperCase(),
    displayName: a.name,
    email: a.email,
    designation: a.jobTitle || "Candidate",
    department: "Hiring",
    employmentType: a.status === "joined" ? "joined" : "offer track",
    status,
    offerAcceptedAt: a.offerAcceptedAt,
    documentCount: a.documentCount ?? 0,
    verificationSubmitted: Boolean(a.verification?.submittedAt),
  };
}

export function HrEmployeesClient() {
  return <AdminAuth>{(email) => <Page email={email} />}</AdminAuth>;
}

function Page({ email }: { email: string }) {
  const supabase = getSupabaseBrowser()!;
  const [rows, setRows] = useState<HrPerson[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: e } = await supabase.rpc("site_admin_data");
    if (e) {
      setError(e.message);
      setRows([]);
    } else {
      setRows(parseAdminApplications(data).filter((a) => PEOPLE_STATUSES.has(a.status)).map(toPerson));
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  const counts = useMemo(
    () => ({
      total: rows.length,
      joined: rows.filter((r) => r.status === "joined").length,
      onboarding: rows.filter((r) => r.status === "offer_accepted").length,
      offered: rows.filter((r) => r.status === "offered").length,
    }),
    [rows],
  );

  return (
    <HrShell
      title="People directory"
      lede="Offer and joined candidates from site applications. No separate employee table."
      actions={
        <div className="flex items-center gap-2 text-sm text-white/50">
          <span className="hidden sm:inline">{email}</span>
          <button type="button" onClick={() => void load()} className="rounded-full p-2 hover:bg-white/10" aria-label="Refresh">
            <RefreshCw size={16} />
          </button>
          <button type="button" onClick={() => void supabase.auth.signOut()} className="rounded-full p-2 hover:bg-white/10" aria-label="Sign out">
            <LogOut size={16} />
          </button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="In pipeline" value={counts.total} />
        <Stat label="Offered" value={counts.offered} />
        <Stat label="Onboarding" value={counts.onboarding} />
        <Stat label="Joined" value={counts.joined} />
      </div>

      <GlassCard className="mt-6 overflow-hidden p-0">
        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="animate-spin text-white/50" />
          </div>
        ) : error ? (
          <p role="alert" className="p-6 text-sm text-red-400">
            {error}
          </p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-white/55">No offered, accepted, or joined applications yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm text-white/75">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-white/40">
                  <th className="px-4 py-3 font-medium">Code</th>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Docs</th>
                  <th className="px-4 py-3 font-medium">BGV</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-white/5 hover:bg-white/[0.03]">
                    <td className="px-4 py-3 font-mono text-xs text-white/50">{r.code}</td>
                    <td className="px-4 py-3">
                      <Link href={`/admin/applications/${r.id}`} className="text-cyan hover:underline">
                        {r.displayName}
                      </Link>
                      <div className="text-xs text-white/40">{r.email}</div>
                    </td>
                    <td className="px-4 py-3">{r.designation}</td>
                    <td className="px-4 py-3">{r.documentCount}</td>
                    <td className="px-4 py-3">{r.verificationSubmitted ? "submitted" : "pending"}</td>
                    <td className="px-4 py-3">
                      <HrStatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </HrShell>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <GlassCard className="p-4">
      <p className="text-xs uppercase tracking-wide text-white/45">{label}</p>
      <p className="mt-2 font-display text-2xl font-semibold text-white">{value}</p>
    </GlassCard>
  );
}
