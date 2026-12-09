"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, LogIn, LogOut } from "lucide-react";
import { hrBtn, hrBtnGhost, hrPanel, hrTd, hrTh } from "@/lib/hr/ui";
import { getSupabasePortal } from "@/lib/supabase-portal";

type DayRow = {
  id: string;
  workDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
};

type AttendanceMe = {
  today: string;
  todayRecord: DayRow | null;
  history: DayRow[];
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

function durationLabel(checkIn: string | null, checkOut: string | null) {
  if (!checkIn) return "-";
  const end = checkOut ? new Date(checkOut).getTime() : Date.now();
  const mins = Math.max(0, Math.round((end - new Date(checkIn).getTime()) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h <= 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function PortalAttendance() {
  const supabase = getSupabasePortal()!;
  const [data, setData] = useState<AttendanceMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data: raw, error: e } = await supabase.rpc("site_portal_attendance_me", { p_limit: 14 });
    setLoading(false);
    if (e) {
      setError(e.message);
      setData(null);
      return;
    }
    setData(raw as AttendanceMe);
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  async function checkIn() {
    setBusy(true);
    setMsg("");
    setError("");
    const { error: e } = await supabase.rpc("site_portal_check_in");
    setBusy(false);
    if (e) {
      const m = e.message || "";
      setError(m.includes("already_checked_in") ? "You already checked in today." : m);
      return;
    }
    setMsg("Checked in.");
    await load();
  }

  async function checkOut() {
    setBusy(true);
    setMsg("");
    setError("");
    const { error: e } = await supabase.rpc("site_portal_check_out");
    setBusy(false);
    if (e) {
      const m = e.message || "";
      if (m.includes("not_checked_in")) setError("Check in first.");
      else if (m.includes("already_checked_out")) setError("You already checked out today.");
      else setError(m);
      return;
    }
    setMsg("Checked out.");
    await load();
  }

  const today = data?.todayRecord;
  const checkedIn = Boolean(today?.checkInAt);
  const checkedOut = Boolean(today?.checkOutAt);

  return (
    <div className="space-y-6">
      <div className={`${hrPanel} p-5 sm:p-6`}>
        <h2 className="font-display text-lg font-semibold text-white">Today</h2>
        <p className="mt-1 text-sm text-white/55">
          Check in when you start, check out when you finish. Dates use Asia/Kolkata.
          {data?.today ? ` Today is ${data.today}.` : ""}
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="border border-white/10 bg-white/[0.03] px-4 py-3">
            <p className="text-xs uppercase tracking-wide text-white/45">Check in</p>
            <p className="mt-1 font-mono text-sm text-white">{formatTime(today?.checkInAt ?? null)}</p>
          </div>
          <div className="border border-white/10 bg-white/[0.03] px-4 py-3">
            <p className="text-xs uppercase tracking-wide text-white/45">Check out</p>
            <p className="mt-1 font-mono text-sm text-white">{formatTime(today?.checkOutAt ?? null)}</p>
          </div>
          <div className="border border-white/10 bg-white/[0.03] px-4 py-3">
            <p className="text-xs uppercase tracking-wide text-white/45">Time so far</p>
            <p className="mt-1 font-mono text-sm text-white">
              {durationLabel(today?.checkInAt ?? null, today?.checkOutAt ?? null)}
              {checkedIn && !checkedOut ? " (open)" : ""}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={hrBtn} disabled={busy || checkedIn} onClick={() => void checkIn()}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />} Check in
          </button>
          <button type="button" className={hrBtnGhost} disabled={busy || !checkedIn || checkedOut} onClick={() => void checkOut()}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <LogOut size={15} />} Check out
          </button>
        </div>
        {(error || msg) && (
          <p role="alert" className={`mt-3 text-sm ${error ? "text-red-400" : "text-emerald-300"}`}>
            {error || msg}
          </p>
        )}
      </div>

      <div className={hrPanel}>
        <div className="border-b border-white/10 px-5 py-3">
          <h2 className="font-display text-lg font-semibold text-white">Recent days</h2>
        </div>
        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="animate-spin text-white/50" />
          </div>
        ) : !data?.history?.length ? (
          <p className="p-6 text-sm text-white/55">No attendance days yet. Check in to start today.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left">
              <thead>
                <tr className="border-b border-white/15">
                  <th className={hrTh}>Date</th>
                  <th className={hrTh}>In</th>
                  <th className={hrTh}>Out</th>
                  <th className={hrTh}>Duration</th>
                </tr>
              </thead>
              <tbody>
                {data.history.map((r) => (
                  <tr key={r.id} className="border-b border-white/5">
                    <td className={`${hrTd} font-mono text-xs`}>{r.workDate}</td>
                    <td className={`${hrTd} font-mono text-xs`}>{formatTime(r.checkInAt)}</td>
                    <td className={`${hrTd} font-mono text-xs`}>{formatTime(r.checkOutAt)}</td>
                    <td className={hrTd}>{durationLabel(r.checkInAt, r.checkOutAt)}</td>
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
