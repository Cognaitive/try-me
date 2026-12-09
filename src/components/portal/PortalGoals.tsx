"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { hrBtn, hrBtnGhost, hrControl, hrField, hrIconBtn, hrPanel, hrTd, hrTh } from "@/lib/hr/ui";
import { getSupabasePortal } from "@/lib/supabase-portal";

type GoalRow = {
  id: string;
  title: string;
  detail: string | null;
  targetDate: string | null;
  status: string;
};

type DraftGoal = { key: string; title: string; detail: string; target: string };

function blankDraft(): DraftGoal {
  return { key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: "", detail: "", target: "" };
}

export function PortalGoals() {
  const supabase = getSupabasePortal()!;
  const [rows, setRows] = useState<GoalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [drafts, setDrafts] = useState<DraftGoal[]>([blankDraft()]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: e } = await supabase.rpc("site_portal_list_goals");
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

  function updateDraft(key: string, patch: Partial<DraftGoal>) {
    setDrafts((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const ready = drafts
      .map((d) => ({ ...d, title: d.title.trim() }))
      .filter((d) => d.title.length >= 2);
    if (!ready.length) {
      setError("Add at least one goal title (2+ characters).");
      return;
    }
    setBusy(true);
    setMsg("");
    setError("");
    const failures: string[] = [];
    for (const d of ready) {
      const { error: err } = await supabase.rpc("site_portal_upsert_goal", {
        p_title: d.title,
        p_detail: d.detail.trim() || null,
        p_target: d.target || null,
        p_status: "active",
      });
      if (err) failures.push(`${d.title}: ${err.message}`);
    }
    setBusy(false);
    if (failures.length) {
      setError(failures.join(" · "));
      await load();
      return;
    }
    setMsg(ready.length === 1 ? "Goal saved." : `${ready.length} goals saved.`);
    setDrafts([blankDraft()]);
    await load();
  }

  async function setStatus(id: string, status: string) {
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    setBusy(true);
    setError("");
    const { error: err } = await supabase.rpc("site_portal_upsert_goal", {
      p_id: id,
      p_title: row.title,
      p_detail: row.detail,
      p_target: row.targetDate,
      p_status: status,
    });
    setBusy(false);
    if (err) setError(err.message);
    else await load();
  }

  const canSubmit = drafts.some((d) => d.title.trim().length >= 2);

  return (
    <div className="space-y-6">
      <div className={`${hrPanel} p-5 sm:p-6`}>
        <h2 className="font-display text-lg font-semibold text-white">Goal setting</h2>
        <p className="mt-1 text-sm text-white/55">
          Add as many goals as you need. Use &quot;Add another&quot; for more rows, then save them together.
        </p>
        <form className="mt-4 space-y-4" onSubmit={submit}>
          {drafts.map((d, i) => (
            <div key={d.key} className="space-y-3 border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs uppercase tracking-wide text-white/45">Goal {i + 1}</p>
                {drafts.length > 1 && (
                  <button
                    type="button"
                    className={hrIconBtn}
                    aria-label={`Remove goal ${i + 1}`}
                    onClick={() => setDrafts((prev) => prev.filter((x) => x.key !== d.key))}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
              <label className="block text-xs uppercase tracking-wide text-white/45">
                Title
                <input
                  required={i === 0}
                  className={`${hrControl} mt-1.5`}
                  value={d.title}
                  onChange={(e) => updateDraft(d.key, { title: e.target.value })}
                  placeholder="e.g. Ship first data pipeline"
                />
              </label>
              <label className="block text-xs uppercase tracking-wide text-white/45">
                Detail
                <textarea
                  className={`${hrField} mt-1.5 min-h-[64px]`}
                  value={d.detail}
                  onChange={(e) => updateDraft(d.key, { detail: e.target.value })}
                  placeholder="Optional context"
                />
              </label>
              <label className="block text-xs uppercase tracking-wide text-white/45 sm:max-w-xs">
                Target date
                <input
                  type="date"
                  className={`${hrControl} mt-1.5`}
                  value={d.target}
                  onChange={(e) => updateDraft(d.key, { target: e.target.value })}
                />
              </label>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={hrBtnGhost} disabled={busy} onClick={() => setDrafts((prev) => [...prev, blankDraft()])}>
              <Plus size={15} /> Add another
            </button>
            <button type="submit" disabled={busy || !canSubmit} className={hrBtn}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}{" "}
              {drafts.filter((d) => d.title.trim().length >= 2).length > 1 ? "Save goals" : "Save goal"}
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
        <div className="border-b border-white/10 px-5 py-3">
          <h2 className="font-display text-lg font-semibold text-white">Your goals</h2>
          <p className="mt-0.5 text-xs text-white/45">{rows.length ? `${rows.length} saved` : "None yet"}</p>
        </div>
        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="animate-spin text-white/50" />
          </div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-white/55">No goals yet. Add one or more above.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left">
              <thead>
                <tr className="border-b border-white/15">
                  <th className={hrTh}>Goal</th>
                  <th className={hrTh}>Target</th>
                  <th className={hrTh}>Status</th>
                  <th className={hrTh} />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-white/5">
                    <td className={hrTd}>
                      <div className="font-medium text-white">{r.title}</div>
                      {r.detail && <div className="mt-1 text-xs text-white/45">{r.detail}</div>}
                    </td>
                    <td className={`${hrTd} font-mono text-xs`}>{r.targetDate || "-"}</td>
                    <td className={hrTd}>
                      <HrStatusBadge status={r.status} />
                    </td>
                    <td className={hrTd}>
                      <div className="flex flex-wrap gap-2">
                        {r.status !== "done" && r.status !== "cancelled" && (
                          <button type="button" className={hrBtnGhost} disabled={busy} onClick={() => void setStatus(r.id, "done")}>
                            Mark done
                          </button>
                        )}
                        {r.status === "active" && (
                          <button type="button" className={hrBtnGhost} disabled={busy} onClick={() => void setStatus(r.id, "cancelled")}>
                            Cancel
                          </button>
                        )}
                      </div>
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
