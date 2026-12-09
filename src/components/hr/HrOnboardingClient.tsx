"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, LogOut, RefreshCw } from "lucide-react";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { GlassCard } from "@/components/ui";
import { HrShell } from "@/components/hr/HrShell";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { DOCUMENT_KINDS } from "@/lib/candidate-forms";
import { ONBOARDING_STATUSES, parseAdminApplications, type HrAppRow } from "@/lib/hr/applications";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

const REQUIRED_DOC_HINT = DOCUMENT_KINDS.filter((d) => d.required(null)).length;

export function HrOnboardingClient() {
  return <AdminAuth>{(email) => <Page email={email} />}</AdminAuth>;
}

function Page({ email }: { email: string }) {
  const supabase = getSupabaseBrowser()!;
  const [rows, setRows] = useState<HrAppRow[]>([]);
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
      const apps = parseAdminApplications(data).filter((a) => ONBOARDING_STATUSES.has(a.status));
      apps.sort((a, b) => {
        if (a.status === b.status) return (b.offerAcceptedAt ?? "").localeCompare(a.offerAcceptedAt ?? "");
        return a.status === "offer_accepted" ? -1 : 1;
      });
      setRows(apps);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  return (
    <HrShell
      title="Joining queue"
      lede="Track offer and offer-accepted candidates. Document uploads stay on the private application link; review opens in admin."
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
      <GlassCard className="p-5 sm:p-6">
        <h2 className="font-display text-lg font-semibold text-white">Joining pack checklist</h2>
        <p className="mt-2 text-sm text-white/55">
          Candidates upload on <code className="text-cyan">/applications/&lt;token&gt;</code> after accepting. This page does not accept files.
        </p>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {DOCUMENT_KINDS.map((d) => (
            <li key={d.kind} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-white/65">
              <span className="text-white/85">{d.label}</span>
              {d.required(null) ? (
                <span className="ml-2 text-amber-200/80">required</span>
              ) : (
                <span className="ml-2 text-white/35">optional / conditional</span>
              )}
            </li>
          ))}
        </ul>
      </GlassCard>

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
          <p className="p-6 text-sm text-white/55">No candidates currently in the joining queue.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm text-white/75">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-white/40">
                  <th className="px-4 py-3 font-medium">Candidate</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Verification</th>
                  <th className="px-4 py-3 font-medium">Documents</th>
                  <th className="px-4 py-3 font-medium">Review</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-white/5 hover:bg-white/[0.03]">
                    <td className="px-4 py-3">
                      <div className="text-white">{r.name}</div>
                      <div className="text-xs text-white/40">{r.email}</div>
                    </td>
                    <td className="px-4 py-3">{r.jobTitle}</td>
                    <td className="px-4 py-3">
                      <HrStatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3">
                      {r.verification?.submittedAt ? (r.verification.locked ? "reviewed" : "submitted") : "not started"}
                    </td>
                    <td className="px-4 py-3">
                      {r.documentCount} uploaded
                      <span className="block text-xs text-white/40">~{REQUIRED_DOC_HINT} typically required</span>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/admin/applications/${r.id}`} className="text-cyan hover:underline">
                        Open in admin
                      </Link>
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
