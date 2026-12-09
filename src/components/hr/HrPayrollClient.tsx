"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, LogOut, Plus, RefreshCw } from "lucide-react";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { HrShell } from "@/components/hr/HrShell";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { HiddenMoney } from "@/components/hr/HiddenMoney";
import { ACTIVE_JOINED, parseAdminApplications, type HrAppRow } from "@/lib/hr/applications";
import { formatInr, isMonthEnded, previousMonthIso } from "@/lib/hr/money";
import { hrBtn, hrControl, hrIconBtn, hrPanel } from "@/lib/hr/ui";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

type Payslip = {
  id: string;
  applicationId: string;
  name: string;
  email: string;
  jobTitle: string;
  month: string;
  grossInr: number;
  deductionsInr: number;
  netInr: number;
  status: string;
  stipendInr?: number | null;
};

export function HrPayrollClient() {
  return <AdminAuth>{(email) => <Page email={email} />}</AdminAuth>;
}

function Page({ email }: { email: string }) {
  const supabase = getSupabaseBrowser()!;
  const [people, setPeople] = useState<HrAppRow[]>([]);
  const [slips, setSlips] = useState<Payslip[]>([]);
  const [appId, setAppId] = useState("");
  const [month, setMonth] = useState(previousMonthIso());
  const [gross, setGross] = useState("");
  const [deductions, setDeductions] = useState("0");
  const [status, setStatus] = useState("issued");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const monthClosed = isMonthEnded(month);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [{ data: adminData, error: e1 }, { data: slipData, error: e2 }] = await Promise.all([
      supabase.rpc("site_admin_data"),
      supabase.rpc("site_admin_list_payslips"),
    ]);
    if (e1) setError(e1.message);
    if (e2) setError(e2.message);
    const apps = parseAdminApplications(adminData).filter((a) => a.status === "joined" || a.status === "offer_accepted");
    setPeople(apps);
    setSlips((slipData as Payslip[]) ?? []);
    if (!appId && apps[0]) {
      setAppId(apps[0].id);
      setGross(String(apps[0].stipendInr ?? ""));
    }
    setLoading(false);
  }, [supabase, appId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  function selectPerson(id: string) {
    setAppId(id);
    const p = people.find((x) => x.id === id);
    if (p?.stipendInr != null) setGross(String(p.stipendInr));
  }

  async function issue() {
    setBusy(true);
    setMsg("");
    setError("");
    if ((status === "issued" || status === "paid") && !monthClosed) {
      setBusy(false);
      setError("Issue or pay only after the month ends. Save as draft until then, or pick a completed month.");
      return;
    }
    const { error: e } = await supabase.rpc("site_admin_upsert_payslip", {
      p_application_id: appId,
      p_month: month,
      p_gross_inr: Number(gross),
      p_deductions_inr: Number(deductions) || 0,
      p_status: status,
      p_notes: null,
    });
    setBusy(false);
    if (e) {
      const m = e.message || "";
      setError(
        m.includes("month_not_ended")
          ? "Issue or pay only after the month ends. Save as draft until then, or pick a completed month."
          : m,
      );
    } else {
      setMsg("Payslip saved.");
      await load();
    }
  }

  return (
    <HrShell
      title="Payroll"
      lede="Payslips are issued after the calendar month ends (IST). Draft the current month anytime; employees only see issued and paid slips."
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
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className={`${hrPanel} p-4`}>
          <p className="text-xs uppercase tracking-wide text-white/45">On payroll track</p>
          <p className="mt-2 font-display text-2xl font-semibold">{people.filter(ACTIVE_JOINED).length}</p>
        </div>
        <div className={`${hrPanel} p-4`}>
          <p className="text-xs uppercase tracking-wide text-white/45">Payslips</p>
          <p className="mt-2 font-display text-2xl font-semibold">{slips.length}</p>
        </div>
        <div className={`${hrPanel} p-4`}>
          <p className="text-xs uppercase tracking-wide text-white/45">Issued / paid</p>
          <p className="mt-2 font-display text-2xl font-semibold">
            {slips.filter((s) => s.status === "issued" || s.status === "paid").length}
          </p>
        </div>
      </div>

      <div className={`${hrPanel} p-5 sm:p-6`}>
        <h2 className="font-display text-lg font-semibold text-white">Issue payslip</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs uppercase tracking-wide text-white/45 lg:col-span-2">
            Person
            <select className={`${hrControl} mt-1.5`} value={appId} onChange={(e) => selectPerson(e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.jobTitle}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs uppercase tracking-wide text-white/45">
            Month
            <input className={`${hrControl} mt-1.5`} value={month} onChange={(e) => setMonth(e.target.value)} placeholder="YYYY-MM" />
          </label>
          <label className="text-xs uppercase tracking-wide text-white/45">
            Gross INR
            <input className={`${hrControl} mt-1.5`} value={gross} onChange={(e) => setGross(e.target.value)} inputMode="numeric" />
          </label>
          <label className="text-xs uppercase tracking-wide text-white/45">
            Deductions
            <input className={`${hrControl} mt-1.5`} value={deductions} onChange={(e) => setDeductions(e.target.value)} inputMode="numeric" />
          </label>
        </div>
        {!monthClosed && (status === "issued" || status === "paid") && (
          <p className="mt-2 text-xs text-amber-200">
            {month} is still in progress. Switch status to draft, or pick {previousMonthIso()} or earlier.
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <select className={`${hrControl} w-auto`} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="draft">draft</option>
            <option value="issued">issued</option>
            <option value="paid">paid</option>
          </select>
          <p className="text-sm text-white/55">
            Net {formatInr((Number(gross) || 0) - (Number(deductions) || 0))}
          </p>
          <button type="button" disabled={busy || !appId || !month || !gross} onClick={() => void issue()} className={hrBtn}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Save payslip
          </button>
        </div>
        {(error || msg) && (
          <p role="alert" className={`mt-3 text-sm ${error ? "text-red-400" : "text-emerald-300"}`}>
            {error || msg}
          </p>
        )}
      </div>

      <div className={`${hrPanel} mt-6 overflow-hidden p-0`}>
        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="animate-spin text-white/50" />
          </div>
        ) : slips.length === 0 ? (
          <p className="p-6 text-sm text-white/55">No payslips yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm text-white/75">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-white/40">
                  <th className="px-4 py-3 font-medium">Staff</th>
                  <th className="px-4 py-3 font-medium">Month</th>
                  <th className="px-4 py-3 font-medium">Gross</th>
                  <th className="px-4 py-3 font-medium">Net</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {slips.map((s) => (
                  <tr key={s.id} className="border-b border-white/5">
                    <td className="px-4 py-3">
                      <div className="text-white">{s.name}</div>
                      <div className="text-xs text-white/40">{s.jobTitle}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{s.month}</td>
                    <td className="px-4 py-3">
                      <HiddenMoney amountInr={s.grossInr} />
                    </td>
                    <td className="px-4 py-3">
                      <HiddenMoney amountInr={s.netInr} />
                    </td>
                    <td className="px-4 py-3">
                      <HrStatusBadge status={s.status} />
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
