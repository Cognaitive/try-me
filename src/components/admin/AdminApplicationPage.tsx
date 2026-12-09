"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FileText, Loader2, LogOut, RefreshCw } from "lucide-react";
import { GlassCard, GradientText, NeonButton } from "@/components/ui";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { ApplicationDetail } from "@/components/admin/ApplicationDetail";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { cn } from "@/lib/cn";
import { INCOME_RANGES, RELATIONSHIPS, label, type Profile } from "@/lib/candidate-forms";
import {
  type ScreeningResult,
  fmtDur,
  fmtScoreLine,
  screeningStatusLabel,
  voidReasonShort,
} from "@/lib/admin-screening";

const APP_STATUSES = ["new", "contacted", "shortlisted", "offered", "offer_accepted", "offer_declined", "joined", "rejected"] as const;
type AppStatus = (typeof APP_STATUSES)[number];

const OS_LABELS: Record<string, string> = { windows: "Windows", macos: "macOS", linux: "Linux", no_preference: "No preference" };
const fmtScore = (p: Profile) => (p.scoreType === "cgpa" ? `${p.score} CGPA` : `${p.score}%`);
const fmtFamily = (p: Profile) => p.family.map((m) => `${label(RELATIONSHIPS, m.relationship)}: ${m.occupation}`).join("; ");
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

const field =
  "w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder-white/35 outline-none focus:border-cyan/60";

type Application = {
  id: string;
  createdAt: string;
  jobId: string;
  jobSlug: string;
  jobTitle: string;
  name: string;
  email: string;
  emailNorm: string;
  phone: string;
  linkedin: string | null;
  resumeUrl: string | null;
  resumePath: string | null;
  osPreference: string | null;
  profile: Profile | null;
  employmentEndedAt: string | null;
  bgvDeleteOn: string | null;
  emailOptOutAt: string | null;
  note: string | null;
  status: AppStatus;
  adminNotes: string | null;
  references: { submittedAt: string; locked: boolean } | null;
  verification: { submittedAt: string; locked: boolean } | null;
  documentCount: number;
};

type PageData = {
  application: Application;
  screening: ScreeningResult | null;
  screeningAvailable: boolean;
  passPct: number;
};

export function AdminApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AdminAuth>{(email) => <Page email={email} id={id} />}</AdminAuth>;
}

function Page({ email, id }: { email: string; id: string }) {
  const supabase = getSupabaseBrowser()!;
  const [data, setData] = useState<PageData | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const { data: d, error: e } = await supabase.rpc("site_admin_application_detail", { p_id: id });
    if (e) {
      setError(e.message);
      setData(null);
      return;
    }
    setError("");
    setData(d as PageData);
  }, [supabase, id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
  }, [load]);

  async function openResume(path: string) {
    const { data: signed, error: e } = await supabase.storage.from("job-resumes").createSignedUrl(path, 60);
    if (e || !signed) setMsg(e?.message ?? "Could not open resume.");
    else window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="mx-auto max-w-4xl px-5 py-12 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-cyan">
            <ArrowLeft size={14} /> Applications
          </Link>
          <h1 className="mt-2 font-display text-3xl font-semibold">
            Candidate <GradientText>detail</GradientText>
          </h1>
        </div>
        <div className="flex items-center gap-3 text-sm text-white/50">
          <span>{email}</span>
          <button onClick={load} className="rounded-full p-2 hover:bg-white/10" aria-label="Refresh"><RefreshCw size={16} /></button>
          <button onClick={() => supabase.auth.signOut()} className="rounded-full p-2 hover:bg-white/10" aria-label="Sign out"><LogOut size={16} /></button>
        </div>
      </div>

      {error && <p className="mt-6 text-sm text-red-400">{error}</p>}
      {msg && <p className="mt-3 text-sm text-red-400">{msg}</p>}
      {!data && !error && <Loader2 className="mt-8 animate-spin text-white/50" />}

      {data && (
        <div className="mt-8 space-y-6">
          <GlassCard className="p-5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="font-display text-2xl font-semibold">{data.application.name}</h2>
              <span className="text-sm text-white/45">{data.application.jobTitle} · {fmtDate(data.application.createdAt)}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <a href={`mailto:${data.application.email}`} className="text-cyan hover:underline">{data.application.email}</a>
              <a href={`tel:${data.application.phone}`} className="text-white/70 hover:underline">{data.application.phone}</a>
              {data.application.linkedin && (
                <a href={data.application.linkedin} target="_blank" rel="noopener noreferrer nofollow" className="text-white/70 hover:underline">LinkedIn</a>
              )}
              {data.application.resumeUrl && (
                <a href={data.application.resumeUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-white/70 hover:underline">Resume link</a>
              )}
              {data.application.resumePath && (
                <button onClick={() => openResume(data.application.resumePath!)} className="inline-flex items-center gap-1 text-cyan hover:underline">
                  <FileText size={14} /> Resume file
                </button>
              )}
            </div>
            <p className="mt-3 text-xs text-white/50">
              Preferred OS: {data.application.osPreference ? OS_LABELS[data.application.osPreference] ?? data.application.osPreference : "not asked"}
            </p>
            {data.application.profile ? (
              <dl className="mt-4 grid gap-x-4 gap-y-1 text-xs text-white/60 sm:grid-cols-[auto_1fr]">
                <dt className="text-white/40">Qualification</dt>
                <dd>{data.application.profile.degree} · {data.application.profile.university} · {data.application.profile.college} · {data.application.profile.year} · {fmtScore(data.application.profile)}</dd>
                <dt className="text-white/40">City / joining</dt>
                <dd>{data.application.profile.city} · can join {data.application.profile.joinDate} · New Delhi office 3 months: {data.application.profile.delhiOffice ? "yes" : "no"}</dd>
                <dt className="text-white/40">Household income</dt>
                <dd>{label(INCOME_RANGES, data.application.profile.income)}</dd>
                <dt className="text-white/40">Family</dt>
                <dd className="break-words">{fmtFamily(data.application.profile)}</dd>
              </dl>
            ) : (
              <p className="mt-3 text-xs text-white/40">Background details: not asked.</p>
            )}
            {data.application.note && <p className="mt-3 whitespace-pre-wrap text-sm text-white/70">{data.application.note}</p>}
            <ReviewBlock
              key={`${data.application.status}:${data.application.adminNotes ?? ""}`}
              status={data.application.status}
              notes={data.application.adminNotes}
              onSave={async (st, n) => {
                const { error: e } = await supabase.rpc("site_admin_set_application", { p_id: id, p_status: st, p_notes: n });
                if (e) setMsg(e.message);
                else {
                  if (st === "rejected") {
                    try {
                      const { data: { session } } = await supabase.auth.getSession();
                      if (session?.access_token) {
                        await fetch("/api/email/rejection", {
                          method: "POST",
                          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
                          body: JSON.stringify({ id }),
                        });
                      }
                    } catch { /* cron retries */ }
                  }
                  await load();
                }
              }}
            />
          </GlassCard>

          <GlassCard className="p-5">
            <h3 className="font-display text-lg font-semibold">Screening performance</h3>
            <p className="mt-1 text-xs text-white/40">Admin only · pass mark {data.passPct}%</p>
            {!data.screeningAvailable ? (
              <p className="mt-3 text-sm text-white/50">Screening results not linked yet.</p>
            ) : !data.screening ? (
              <p className="mt-3 text-sm text-white/50">Screening test: not taken</p>
            ) : (
              <ScreeningPanel s={data.screening} available={data.screeningAvailable} passPct={data.passPct} />
            )}
          </GlassCard>

          <ApplicationDetail id={id} reload={load} />
        </div>
      )}
    </div>
  );
}

function ReviewBlock({
  status, notes, onSave,
}: {
  status: AppStatus; notes: string | null; onSave: (s: AppStatus, n: string) => Promise<void>;
}) {
  const [s, setS] = useState<AppStatus>(status);
  const [n, setN] = useState(notes ?? "");
  const [busy, setBusy] = useState(false);
  const dirty = s !== status || n !== (notes ?? "");
  return (
    <div className="mt-5 grid gap-2 sm:grid-cols-[180px_1fr_auto]">
      <select value={s} onChange={(e) => setS(e.target.value as AppStatus)} className={field} aria-label="Status">
        {APP_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
      <textarea value={n} onChange={(e) => setN(e.target.value)} rows={2} maxLength={4000} placeholder="Notes" className={field} />
      <NeonButton
        disabled={!dirty || busy}
        onClick={async () => { setBusy(true); await onSave(s, n); setBusy(false); }}
      >
        {busy ? "Saving" : "Save"}
      </NeonButton>
    </div>
  );
}

function ScreeningPanel({ s, available, passPct }: { s: ScreeningResult; available: boolean; passPct: number }) {
  const tel = (k: string) => (s.telemetry && typeof s.telemetry[k] === "number" ? s.telemetry[k] : 0);
  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-white/70">{screeningStatusLabel(s, available)}</span>
        {fmtScoreLine(s) && <span className="font-semibold text-white">{fmtScoreLine(s)}</span>}
        {(s.status === "submitted" || s.status === "expired") && (
          <span className={cn("rounded-full border px-2 py-0.5 text-xs", s.passed ? "border-emerald-400/40 text-emerald-300" : "border-amber-400/40 text-amber-300")}>
            {s.passed ? `Passed (≥${passPct}%)` : `Failed (<${passPct}%)`}
          </span>
        )}
        {s.status === "voided" && (
          <span className="rounded-full border border-red-400/40 px-2 py-0.5 text-xs text-red-300">
            Voided ({voidReasonShort(s.voidReason)})
          </span>
        )}
      </div>
      <dl className="grid gap-x-4 gap-y-1 text-xs text-white/60 sm:grid-cols-[auto_1fr]">
        <dt className="text-white/40">Started</dt>
        <dd>{s.startedAt ? fmtDate(s.startedAt) : "—"}</dd>
        <dt className="text-white/40">Finished</dt>
        <dd>{s.finishedAt ? fmtDate(s.finishedAt) : "—"} · {s.status}</dd>
        <dt className="text-white/40">Duration</dt>
        <dd>{fmtDur(s.timeTakenS) || "—"}</dd>
        <dt className="text-white/40">Signals</dt>
        <dd>
          {s.status === "voided"
            ? `VOIDED — ${voidReasonShort(s.voidReason)}`
            : `tab hidden ${tel("hidden")} · blur ${tel("blur")} · paste ${tel("paste")} · copy ${tel("copy")}`}
        </dd>
      </dl>

      {s.sections && s.sections.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-xs text-white/70">
            <thead>
              <tr className="border-b border-white/10 text-white/40">
                <th className="py-2 pr-3 font-medium">Section</th>
                <th className="py-2 pr-3 font-medium">Score</th>
                <th className="py-2 pr-3 font-medium">Time</th>
                <th className="py-2 font-medium">Late</th>
              </tr>
            </thead>
            <tbody>
              {s.sections.map((sec) => (
                <tr key={sec.code} className="border-b border-white/5">
                  <td className="py-2 pr-3">{sec.title}</td>
                  <td className="py-2 pr-3">
                    {sec.autoScored
                      ? `${sec.score ?? "—"} / ${sec.maxScore ?? "—"}`
                      : "manual review"}
                  </td>
                  <td className="py-2 pr-3">{fmtDur(sec.timeUsedS) || "—"}</td>
                  <td className="py-2">{sec.late ? "yes" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {s.written && s.written.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-white">Written answers</p>
          <ul className="mt-2 space-y-3">
            {s.written.map((w, i) => (
              <li key={i} className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs">
                <p className="text-white/45">{w.prompt || `Question ${i + 1}`}</p>
                <p className="mt-1 whitespace-pre-wrap text-white/80">{w.answer || "—"}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
