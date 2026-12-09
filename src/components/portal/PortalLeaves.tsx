"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { hrBtn, hrBtnGhost, hrControl, hrField, hrPanel, hrTd, hrTh } from "@/lib/hr/ui";
import { getSupabasePortal } from "@/lib/supabase-portal";

type LeaveRow = {
  id: string;
  kind: string;
  startDate: string;
  endDate: string;
  reason: string | null;
  status: string;
  reviewerNote: string | null;
};

export function PortalLeaves() {
  const supabase = getSupabasePortal()!;
  const [rows, setRows] = useState<LeaveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [kind, setKind] = useState("leave");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: e } = await supabase.rpc("site_portal_list_leaves");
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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    setError("");
    const { error: err } = await supabase.rpc("site_portal_create_leave", {
      p_kind: kind,
      p_start: start,
      p_end: end || start,
      p_reason: reason || null,
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setMsg("Leave request submitted.");
    setReason("");
    await load();
  }

  async function cancel(id: string) {
    setBusy(true);
    setError("");
    const { error: err } = await supabase.rpc("site_portal_cancel_leave", { p_id: id });
    setBusy(false);
    if (err) setError(err.message);
    else await load();
  }

  return (
    <div className="space-y-6">
      <div className={`${hrPanel} p-5 sm:p-6`}>
        <h2 className="font-display text-lg font-semibold text-white">Apply for leave</h2>
        <p className="mt-1 text-sm text-white/55">Request leave, WFH, or a half day. HR reviews pending requests.</p>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={submit}>
          <label className="text-xs uppercase tracking-wide text-white/45">
            Type
            <select className={`${hrControl} mt-1.5`} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="leave">Leave</option>
              <option value="wfh">Work from home</option>
              <option value="half_day">Half day</option>
            </select>
          </label>
          <label className="text-xs uppercase tracking-wide text-white/45">
            Start date
            <input type="date" required className={`${hrControl} mt-1.5`} value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="text-xs uppercase tracking-wide text-white/45">
            End date
            <input type="date" required className={`${hrControl} mt-1.5`} value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label className="text-xs uppercase tracking-wide text-white/45 sm:col-span-2">
            Reason
            <textarea className={`${hrField} mt-1.5 min-h-[72px]`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional note for HR" />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy || !start} className={hrBtn}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Submit request
            </button>
          </div>
        </form>
        {(error || msg) && (
          <p role="alert" className={`mt-3 text-sm ${error ? "text-red-400" : "text-emerald-300"}`}>
            {error || msg}
          </p>
        )}
      </div>

      <div className={hrPanel}>
        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="animate-spin text-white/50" />
          </div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-white/55">No leave requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left">
              <thead>
                <tr className="border-b border-white/15">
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
                      <div className="capitalize text-white">{r.kind.replace("_", " ")}</div>
                      {r.reason && <div className="mt-1 text-xs text-white/45">{r.reason}</div>}
                    </td>
                    <td className={`${hrTd} font-mono text-xs`}>
                      {r.startDate}
                      {r.endDate !== r.startDate ? ` to ${r.endDate}` : ""}
                    </td>
                    <td className={hrTd}>
                      <HrStatusBadge status={r.status} />
                      {r.reviewerNote && <div className="mt-1 text-xs text-white/45">{r.reviewerNote}</div>}
                    </td>
                    <td className={hrTd}>
                      {r.status === "pending" && (
                        <button type="button" className={hrBtnGhost} disabled={busy} onClick={() => void cancel(r.id)}>
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
