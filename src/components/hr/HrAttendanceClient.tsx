"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, LogOut, RefreshCw } from "lucide-react";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { HrShell } from "@/components/hr/HrShell";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { todayIsoIst } from "@/lib/hr/applications";
import { hrControl, hrIconBtn, hrPanel, hrTd, hrTh } from "@/lib/hr/ui";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

type AttendanceRow = {
  applicationId: string;
  name: string;
  email: string;
  jobTitle: string;
  status: string;
  workDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
};

function formatTime(iso: string | null) {
  if (!iso) return "-";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function punchStatus(r: AttendanceRow) {
  if (r.checkInAt && r.checkOutAt) return "complete";
  if (r.checkInAt) return "checked_in";
  return "absent";
}

export function HrAttendanceClient() {
  return <AdminAuth>{(email) => <Page email={email} />}</AdminAuth>;
}

function Page({ email }: { email: string }) {
  const supabase = getSupabaseBrowser()!;
  const [date, setDate] = useState(todayIsoIst());
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [workDate, setWorkDate] = useState(date);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: e } = await supabase.rpc("site_admin_list_attendance", { p_date: date });
    setLoading(false);
    if (e) {
      setError(e.message);
      setRows([]);
      return;
    }
    const payload = data as { workDate?: string; rows?: AttendanceRow[] };
    setWorkDate(payload.workDate || date);
    setRows(payload.rows ?? []);
  }, [supabase, date]);

  useEffect(() => {
    void load();
  }, [load]);

  const inCount = rows.filter((r) => r.checkInAt).length;
  const outCount = rows.filter((r) => r.checkOutAt).length;

  return (
    <HrShell
      title="Staff attendance"
      lede={`Check-in and check-out punches for ${workDate} (Asia/Kolkata). Employees punch from My portal → Attendance.`}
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
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-xs uppercase tracking-wide text-white/45">
          Date
          <input
            type="date"
            className={`${hrControl} mt-1.5 w-auto`}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className={`${hrPanel} p-4`}>
          <p className="text-xs uppercase tracking-wide text-white/45">On roster</p>
          <p className="mt-2 font-display text-2xl font-semibold text-white">{rows.length}</p>
        </div>
        <div className={`${hrPanel} p-4`}>
          <p className="text-xs uppercase tracking-wide text-white/45">Checked in</p>
          <p className="mt-2 font-display text-2xl font-semibold text-white">{inCount}</p>
        </div>
        <div className={`${hrPanel} p-4`}>
          <p className="text-xs uppercase tracking-wide text-white/45">Checked out</p>
          <p className="mt-2 font-display text-2xl font-semibold text-white">{outCount}</p>
        </div>
      </div>

      <div className={hrPanel}>
        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="animate-spin text-white/50" />
          </div>
        ) : error ? (
          <p role="alert" className="p-6 text-sm text-red-400">
            {error}
          </p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-white/55">No active people on roster for this date.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr className="border-b border-white/15">
                  <th className={hrTh}>Person</th>
                  <th className={hrTh}>In</th>
                  <th className={hrTh}>Out</th>
                  <th className={hrTh}>Punch</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.applicationId} className="border-b border-white/5">
                    <td className={hrTd}>
                      <div className="font-medium text-white">{r.name}</div>
                      <div className="text-xs text-white/40">{r.jobTitle}</div>
                    </td>
                    <td className={`${hrTd} font-mono text-xs`}>{formatTime(r.checkInAt)}</td>
                    <td className={`${hrTd} font-mono text-xs`}>{formatTime(r.checkOutAt)}</td>
                    <td className={hrTd}>
                      <HrStatusBadge status={punchStatus(r)} />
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
