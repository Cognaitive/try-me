"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, LogOut, RefreshCw } from "lucide-react";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { HrShell } from "@/components/hr/HrShell";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { hrBtnGhost, hrIconBtn, hrPanel, hrTd, hrTh } from "@/lib/hr/ui";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

type LeaveRow = {
  id: string;
  name: string;
  email: string;
  jobTitle: string;
  kind: string;
  startDate: string;
  endDate: string;
  reason: string | null;
  status: string;
};

export function HrLeavesClient() {
  return <AdminAuth>{(email) => <Page email={email} />}</AdminAuth>;
}

function Page({ email }: { email: string }) {
  const supabase = getSupabaseBrowser()!;
  const [rows, setRows] = useState<LeaveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: e } = await supabase.rpc("site_admin_list_leaves");
    setLoading(false);
    if (e) {
      setError(e.message);
      setRows([]);
      return;
    }
    setRows((data as LeaveRow[]) ?? []);
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  async function setStatus(id: string, status: "approved" | "rejected") {
    setBusyId(id);
    setMsg("");
    setError("");
    const { error: e } = await supabase.rpc("site_admin_set_leave_status", {
      p_id: id,
      p_status: status,
      p_note: null,
    });
    setBusyId("");
    if (e) setError(e.message);
    else {
      setMsg(`Request ${status}.`);
      await load();
    }
  }

  return (
    <HrShell
      title="Leave requests"
      lede="Approve or reject employee leave and WFH requests from My portal."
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
      {(error || msg) && (
        <p role="alert" className={`mb-4 text-sm ${error ? "text-red-400" : "text-emerald-300"}`}>
          {error || msg}
        </p>
      )}
      <div className={hrPanel}>
        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="animate-spin text-white/50" />
          </div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-white/55">No leave requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr className="border-b border-white/15">
                  <th className={hrTh}>Person</th>
                  <th className={hrTh}>Type</th>
                  <th className={hrTh}>Dates</th>
                  <th className={hrTh}>Status</th>
                  <th className={hrTh} />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-white/5">
                    <td className={hrTd}>
                      <div className="font-medium text-white">{r.name}</div>
                      <div className="text-xs text-white/40">{r.email}</div>
                    </td>
                    <td className={`${hrTd} capitalize`}>{r.kind.replace("_", " ")}</td>
                    <td className={`${hrTd} font-mono text-xs`}>
                      {r.startDate}
                      {r.endDate !== r.startDate ? ` to ${r.endDate}` : ""}
                    </td>
                    <td className={hrTd}>
                      <HrStatusBadge status={r.status} />
                      {r.reason && <div className="mt-1 text-xs text-white/45">{r.reason}</div>}
                    </td>
                    <td className={hrTd}>
                      {r.status === "pending" && (
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className={hrBtnGhost} disabled={busyId === r.id} onClick={() => void setStatus(r.id, "approved")}>
                            Approve
                          </button>
                          <button type="button" className={hrBtnGhost} disabled={busyId === r.id} onClick={() => void setStatus(r.id, "rejected")}>
                            Reject
                          </button>
                        </div>
                      )}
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
