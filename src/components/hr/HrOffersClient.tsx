"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Code2, Eye, Loader2, LogOut, RefreshCw, Save, Send } from "lucide-react";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { HrShell } from "@/components/hr/HrShell";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { OfferLetterPreview } from "@/components/hr/OfferLetterPreview";
import { OFFER_STATUSES, parseAdminApplications, type HrAppRow } from "@/lib/hr/applications";
import { defaultOfferHtml } from "@/lib/hr/offer-template";
import { formatInr } from "@/lib/hr/money";
import { hrBtn, hrBtnGhost, hrControl, hrField, hrIconBtn, hrPanel } from "@/lib/hr/ui";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { cn } from "@/lib/cn";

export function HrOffersClient() {
  return <AdminAuth>{(email) => <Page email={email} />}</AdminAuth>;
}

function Page({ email }: { email: string }) {
  const supabase = getSupabaseBrowser()!;
  const [rows, setRows] = useState<HrAppRow[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [stipend, setStipend] = useState("");
  const [html, setHtml] = useState("");
  const [status, setStatus] = useState("offered");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [letterTab, setLetterTab] = useState<"preview" | "html">("preview");

  const selected = useMemo(() => rows.find((r) => r.id === selectedId) ?? null, [rows, selectedId]);

  function hydrateEditor(r: HrAppRow) {
    setSelectedId(r.id);
    setStipend(r.stipendInr != null ? String(r.stipendInr) : "15000");
    setStatus(r.status === "shortlisted" ? "offered" : r.status);
    setHtml(
      r.offerHtml ||
        defaultOfferHtml({
          name: r.name,
          email: r.email,
          jobTitle: r.jobTitle,
          stipendInr: r.stipendInr ?? 15000,
        }),
    );
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: e } = await supabase.rpc("site_admin_data");
    if (e) {
      setError(e.message);
      setRows([]);
    } else {
      const apps = parseAdminApplications(data).filter((a) => OFFER_STATUSES.has(a.status));
      setRows(apps);
      setSelectedId((cur) => {
        if (cur && apps.some((a) => a.id === cur)) return cur;
        const first = apps[0];
        if (first) {
          setStipend(first.stipendInr != null ? String(first.stipendInr) : "15000");
          setStatus(first.status === "shortlisted" ? "offered" : first.status);
          setHtml(
            first.offerHtml ||
              defaultOfferHtml({
                name: first.name,
                email: first.email,
                jobTitle: first.jobTitle,
                stipendInr: first.stipendInr ?? 15000,
              }),
          );
          return first.id;
        }
        return "";
      });
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  async function save() {
    if (!selected) return;
    setBusy(true);
    setMsg("");
    setError("");
    const stipendInr = Number(stipend);
    const { error: e } = await supabase.rpc("site_admin_save_offer", {
      p_id: selected.id,
      p_stipend_inr: Number.isFinite(stipendInr) ? stipendInr : null,
      p_offer_html: html,
      p_status: status,
    });
    setBusy(false);
    if (e) setError(e.message);
    else {
      setMsg("Offer saved.");
      await load();
    }
  }

  async function sendEmail(includePortalInvite: boolean) {
    if (!selected) return;
    setBusy(true);
    setMsg("");
    setError("");
    await save();
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;
    if (!token) {
      setError("Session expired.");
      setBusy(false);
      return;
    }
    const res = await fetch("/api/hr/offer-email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ applicationId: selected.id, includePortalInvite }),
    });
    const json = (await res.json().catch(() => ({}))) as { sent?: boolean; error?: string };
    setBusy(false);
    if (!res.ok) setError(json.error || "Could not send.");
    else setMsg(json.sent ? "Offer email sent." : "Offer saved; email was not sent (check mailer config).");
  }

  return (
    <HrShell
      title="Offers"
      lede="Edit stipend and offer letter HTML, mark offered, and email the candidate."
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
      {loading ? (
        <div className="flex justify-center p-10">
          <Loader2 className="animate-spin text-white/50" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          <div className={hrPanel}>
            <ul className="max-h-[70vh] overflow-y-auto">
              {rows.length === 0 && <li className="p-4 text-sm text-white/55">No shortlisted or offered candidates yet.</li>}
              {rows.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => hydrateEditor(r)}
                    className={`w-full border-b border-white/5 px-4 py-3 text-left text-sm hover:bg-white/[0.04] ${
                      r.id === selectedId ? "bg-white/[0.06]" : ""
                    }`}
                  >
                    <div className="font-medium text-white">{r.name}</div>
                    <div className="text-xs text-white/45">{r.jobTitle}</div>
                    <HrStatusBadge status={r.status} />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {selected ? (
            <div className="space-y-4">
              <div className={cn(hrPanel, "p-5 sm:p-6")}>
                <h2 className="font-display text-lg font-semibold text-white">{selected.name}</h2>
                <p className="mt-1 text-sm text-white/55">
                  {selected.email} · {selected.jobTitle}
                </p>
                <div className="mt-4 grid items-end gap-3 sm:grid-cols-2">
                  <label className="block text-xs uppercase tracking-wide text-white/45">
                    Stipend (INR / month)
                    <input
                      className={cn(hrControl, "mt-1.5")}
                      inputMode="numeric"
                      value={stipend}
                      onChange={(e) => setStipend(e.target.value)}
                    />
                  </label>
                  <label className="block text-xs uppercase tracking-wide text-white/45">
                    Status
                    <select
                      className={cn(hrControl, "mt-1.5")}
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      <option value="offered">offered</option>
                      <option value="offer_accepted">offer_accepted</option>
                      <option value="joined">joined</option>
                      <option value="shortlisted">shortlisted</option>
                    </select>
                  </label>
                </div>
                <p className="mt-2 text-xs text-white/40">Stipend preview: {formatInr(Number(stipend) || 0)}</p>

                <div className="mt-5 flex gap-0 border-b border-white/15">
                  <button
                    type="button"
                    onClick={() => setLetterTab("preview")}
                    className={cn(
                      "-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 px-3 text-sm",
                      letterTab === "preview" ? "border-cyan text-white" : "border-transparent text-white/50 hover:text-white",
                    )}
                  >
                    <Eye size={14} /> Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setLetterTab("html")}
                    className={cn(
                      "-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 px-3 text-sm",
                      letterTab === "html" ? "border-cyan text-white" : "border-transparent text-white/50 hover:text-white",
                    )}
                  >
                    <Code2 size={14} /> Edit HTML
                  </button>
                </div>

                <div className="mt-4">
                  {letterTab === "preview" ? (
                    <OfferLetterPreview html={html} />
                  ) : (
                    <label className="block text-xs uppercase tracking-wide text-white/45">
                      Offer letter HTML
                      <textarea
                        className={cn(hrField, "mt-1.5 min-h-[320px] font-mono text-xs")}
                        value={html}
                        onChange={(e) => setHtml(e.target.value)}
                      />
                    </label>
                  )}
                </div>

                {(error || msg) && (
                  <p role="alert" className={`mt-3 text-sm ${error ? "text-red-400" : "text-emerald-300"}`}>
                    {error || msg}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => void save()} className={hrBtn}>
                    {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save offer
                  </button>
                  <button
                    type="button"
                    disabled={busy || !selected}
                    className={hrBtnGhost}
                    onClick={() => {
                      if (!selected) return;
                      setHtml(
                        defaultOfferHtml({
                          name: selected.name,
                          email: selected.email,
                          jobTitle: selected.jobTitle,
                          stipendInr: Number(stipend) || selected.stipendInr || 15000,
                        }),
                      );
                      setLetterTab("preview");
                      setMsg("Letter reset from template. Review, then Save offer.");
                    }}
                  >
                    Reset from template
                  </button>
                  <button type="button" disabled={busy} onClick={() => void sendEmail(false)} className={hrBtnGhost}>
                    <Send size={15} /> Email offer
                  </button>
                  <button type="button" disabled={busy} onClick={() => void sendEmail(true)} className={hrBtnGhost}>
                    <Send size={15} /> Email offer + portal invite
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className={cn(hrPanel, "p-6 text-sm text-white/55")}>Select a candidate.</div>
          )}
        </div>
      )}
    </HrShell>
  );
}
