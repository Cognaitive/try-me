"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, LogOut, RefreshCw, Save } from "lucide-react";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { HrShell } from "@/components/hr/HrShell";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { parseAdminApplications, suggestWorkspaceLocal, type HrAppRow } from "@/lib/hr/applications";
import { hrBtn, hrControl, hrIconBtn, hrPanel, hrTd, hrTh } from "@/lib/hr/ui";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

export function HrWorkspaceClient() {
  return <AdminAuth>{(email) => <Page email={email} />}</AdminAuth>;
}

function Page({ email }: { email: string }) {
  const supabase = getSupabaseBrowser()!;
  const [rows, setRows] = useState<HrAppRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { email: string; status: string; notes: string }>>({});
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busyId, setBusyId] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: e } = await supabase.rpc("site_admin_data");
    if (e) {
      setError(e.message);
      setRows([]);
    } else {
      const apps = parseAdminApplications(data).filter((a) =>
        ["offered", "offer_accepted", "joined"].includes(a.status),
      );
      setRows(apps);
      const next: typeof drafts = {};
      for (const a of apps) {
        next[a.id] = {
          email: a.workspaceEmail || suggestWorkspaceLocal(a.name, a.email),
          status: a.workspaceStatus || "suggested",
          notes: a.workspaceNotes || "",
        };
      }
      setDrafts(next);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  async function save(id: string) {
    const d = drafts[id];
    if (!d) return;
    setBusyId(id);
    setMsg("");
    setError("");
    const { error: e } = await supabase.rpc("site_admin_set_workspace", {
      p_id: id,
      p_email: d.email,
      p_status: d.status,
      p_notes: d.notes || null,
    });
    setBusyId("");
    if (e) setError(e.message);
    else {
      setMsg("Workspace fields saved. Create the user in Google Admin if status is provisioned.");
      await load();
    }
  }

  return (
    <HrShell
      title="Google Workspace"
      lede="Suggest and track @cognaitive.in accounts from candidate details. Mark provisioned after you create the user in Google Admin (API wiring can follow)."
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
          <p className="p-6 text-sm text-white/55">No offered or joined people yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm text-white/75">
              <thead>
                <tr className="border-b border-white/15">
                  <th className={hrTh}>Person</th>
                  <th className={hrTh}>Personal email</th>
                  <th className={hrTh}>Workspace email</th>
                  <th className={hrTh}>Status</th>
                  <th className={hrTh}>Notes</th>
                  <th className={hrTh} />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const d = drafts[r.id] ?? { email: "", status: "suggested", notes: "" };
                  return (
                    <tr key={r.id} className="border-b border-white/5">
                      <td className={hrTd}>
                        <div className="font-medium text-white">{r.name}</div>
                        <HrStatusBadge status={r.status} />
                      </td>
                      <td className={`${hrTd} text-xs`}>{r.email}</td>
                      <td className={hrTd}>
                        <input
                          className={hrControl}
                          value={d.email}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [r.id]: { ...d, email: e.target.value } }))}
                        />
                      </td>
                      <td className={hrTd}>
                        <select
                          className={hrControl}
                          value={d.status}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [r.id]: { ...d, status: e.target.value } }))}
                        >
                          <option value="suggested">suggested</option>
                          <option value="pending">pending</option>
                          <option value="provisioned">provisioned</option>
                          <option value="failed">failed</option>
                        </select>
                      </td>
                      <td className={hrTd}>
                        <input
                          className={hrControl}
                          value={d.notes}
                          placeholder="Ticket / Admin console note"
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [r.id]: { ...d, notes: e.target.value } }))}
                        />
                      </td>
                      <td className={hrTd}>
                        <button type="button" className={hrBtn} disabled={busyId === r.id} onClick={() => void save(r.id)}>
                          {busyId === r.id ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </HrShell>
  );
}
