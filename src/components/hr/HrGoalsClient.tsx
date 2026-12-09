"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, LogOut, RefreshCw } from "lucide-react";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { HrShell } from "@/components/hr/HrShell";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { hrIconBtn, hrPanel, hrTd, hrTh } from "@/lib/hr/ui";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

type GoalRow = {
  id: string;
  name: string;
  email: string;
  jobTitle: string;
  title: string;
  detail: string | null;
  targetDate: string | null;
  status: string;
};

export function HrGoalsClient() {
  return <AdminAuth>{(email) => <Page email={email} />}</AdminAuth>;
}

function Page({ email }: { email: string }) {
  const supabase = getSupabaseBrowser()!;
  const [rows, setRows] = useState<GoalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: e } = await supabase.rpc("site_admin_list_goals");
    setLoading(false);
    if (e) {
      setError(e.message);
      setRows([]);
      return;
    }
    setRows((data as GoalRow[]) ?? []);
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <HrShell
      title="Goals"
      lede="Read-only view of goals employees set in My portal."
      actions={
        <div className="flex items-center gap-2 text-sm text-white/50">
          <span className="hidden sm:inline">{email}</span>
          <button type="button" onClick={() => void load()} className={hrIconBtn} aria-label="Refresh">
            <RefreshCw size={16} />
          </button>
          <button type="button" onClick={() => void supabase.auth.signOut()} className={hrIconBtn} aria-label="Sign out">
            <LogOut size={16} />
          </button>
        </div>
      }
    >
      {error && (
        <p role="alert" className="mb-4 text-sm text-red-400">
          {error}
        </p>
      )}
      <div className={hrPanel}>
        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="animate-spin text-white/50" />
          </div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-white/55">No goals yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr className="border-b border-white/15">
                  <th className={hrTh}>Person</th>
                  <th className={hrTh}>Goal</th>
                  <th className={hrTh}>Target</th>
                  <th className={hrTh}>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-white/5">
                    <td className={hrTd}>
                      <div className="font-medium text-white">{r.name}</div>
                      <div className="text-xs text-white/40">{r.jobTitle}</div>
                    </td>
                    <td className={hrTd}>
                      <div className="text-white">{r.title}</div>
                      {r.detail && <div className="mt-1 text-xs text-white/45">{r.detail}</div>}
                    </td>
                    <td className={`${hrTd} font-mono text-xs`}>{r.targetDate || "-"}</td>
                    <td className={hrTd}>
                      <HrStatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </HrShell>
  );
}
