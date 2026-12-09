"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, FileText, Loader2, LogOut, Plus, RefreshCw, Trash2 } from "lucide-react";
import { GlassCard, GradientText, NeonButton } from "@/components/ui";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { cn } from "@/lib/cn";
import { INCOME_RANGES, RELATIONSHIPS, label, type Profile } from "@/lib/candidate-forms";
import { ApplicationDetail } from "@/components/admin/ApplicationDetail";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { ENQUIRY_STATUSES, ENQUIRY_TYPES, enquiryTypeLabel, type EnquiryStatus, type EnquiryType } from "@/lib/enquiries";
import {
  type AppSort,
  type ScreeningResult,
  fmtDur,
  fmtScoreLine,
  screeningStatusLabel,
  sectionChips,
  sortApplications,
  voidReasonShort,
} from "@/lib/admin-screening";

const SCREENING_ADMIN_URL = "https://job-screening-test.cognaitive.in/admin";
const STATUSES = ENQUIRY_STATUSES.map((s) => s.value);
const statusLabel = (v: string) => ENQUIRY_STATUSES.find((s) => s.value === v)?.label ?? v;
const APP_STATUSES = ["new", "contacted", "shortlisted", "offered", "offer_accepted", "offer_declined", "joined", "rejected"] as const;
type AppStatus = (typeof APP_STATUSES)[number];

type Enquiry = {
  id: number;
  createdAt: string;
  name: string;
  email: string;
  company: string | null;
  message: string;
  enquiryType: EnquiryType | null;
  status: EnquiryStatus;
  adminNotes: string | null;
};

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
  offeredAt: string | null;
  offerAcceptedAt: string | null;
  employmentEndedAt: string | null;
  /** When the retention job removes references, verification and documents; null while employed. */
  bgvDeleteOn: string | null;
  emailOptOutAt: string | null;
  references: { submittedAt: string; locked: boolean } | null;
  verification: { submittedAt: string; locked: boolean } | null;
  documentCount: number;
  note: string | null;
  status: AppStatus;
  adminNotes: string | null;
  rank?: number;
};

const OS_LABELS: Record<string, string> = { windows: "Windows", macos: "macOS", linux: "Linux", no_preference: "No preference" };

const fmtScore = (p: Profile) => (p.scoreType === "cgpa" ? `${p.score} CGPA` : `${p.score}%`);
const fmtFamily = (p: Profile) => p.family.map((m) => `${label(RELATIONSHIPS, m.relationship)}: ${m.occupation}`).join("; ");

type JobPosting = {
  id?: string;
  slug: string;
  title: string;
  location: string;
  employmentType: string;
  summary: string;
  body: string;
  screeningUrl: string | null;
  published: boolean;
  sortOrder: number;
};

type AdminData = {
  enquiries: Enquiry[];
  applications: Application[];
  jobs: (JobPosting & { id: string })[];
  screening: {
    available: boolean;
    passPct?: number;
    rankRule?: string;
    byEmail: Record<string, ScreeningResult>;
  };
  /** Resume files whose application was erased or expired; removed from Storage on load. */
  resumePurge: string[];
  /** Same for verification documents (also removed daily by /api/cron/purge-files). */
  documentPurge?: string[];
};

const field =
  "w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder-white/35 outline-none focus:border-cyan/60";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** CSV with formula-injection protection (cells starting with = + - @ are prefixed with '). */
function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(cell).join(","), ...rows.map((r) => headers.map((h) => cell(r[h])).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AdminDashboard() {
  return <AdminAuth>{(email) => <Dashboard email={email} />}</AdminAuth>;
}

type Tab = "applications" | "enquiries" | "jobs";

function Dashboard({ email }: { email: string }) {
  const supabase = getSupabaseBrowser()!;
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("applications");

  const load = useCallback(async () => {
    const { data: d, error: e } = await supabase.rpc("site_admin_data");
    if (e) return setError(e.message);
    setError("");
    setData(d as AdminData);
    for (const [bucket, purge] of [
      ["job-resumes", (d as AdminData).resumePurge ?? []],
      ["candidate-documents", (d as AdminData).documentPurge ?? []],
    ] as const) {
      if (!purge.length) continue;
      const { error: rmErr } = await supabase.storage.from(bucket).remove([...purge]);
      if (rmErr) setError(`Could not delete ${purge.length} queued file(s): ${rmErr.message}`);
      else await supabase.rpc("site_admin_resume_purge_done", { p_paths: purge });
    }
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
  }, [load]);

  const counts = {
    applications: data?.applications.length ?? 0,
    enquiries: data?.enquiries.length ?? 0,
    jobs: data?.jobs.length ?? 0,
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-12 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold">
          Admin <GradientText>dashboard</GradientText>
        </h1>
        <div className="flex items-center gap-3 text-sm text-white/50">
          <Link href="/hr" className="text-cyan hover:underline">HR portal</Link>
          <span>{email}</span>
          <button onClick={load} className="rounded-full p-2 hover:bg-white/10" aria-label="Refresh"><RefreshCw size={16} /></button>
          <button onClick={() => supabase.auth.signOut()} className="rounded-full p-2 hover:bg-white/10" aria-label="Sign out"><LogOut size={16} /></button>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="New applications" value={data?.applications.filter((a) => a.status === "new").length ?? "-"} />
        <StatTile label="New enquiries" value={data?.enquiries.filter((e) => e.status === "new").length ?? "-"} />
        <StatTile label="Published jobs" value={data?.jobs.filter((j) => j.published).length ?? "-"} />
        <a href={SCREENING_ADMIN_URL} target="_blank" rel="noopener noreferrer" className="glass neon-border flex flex-col justify-between rounded-2xl p-4 hover:glow">
          <span className="text-xs uppercase tracking-wide text-white/50">Screening test results</span>
          <span className="mt-2 inline-flex items-center gap-1.5 text-sm text-cyan">Open results dashboard <ExternalLink size={14} /></span>
        </a>
      </div>

      <div className="mt-8 flex gap-2 overflow-x-auto border-b border-white/10">
        {(["applications", "enquiries", "jobs"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn("-mb-px shrink-0 whitespace-nowrap border-b-2 px-4 py-2 text-sm capitalize", tab === t ? "border-cyan text-white" : "border-transparent text-white/50 hover:text-white")}
          >
            {t === "jobs" ? "Job postings" : t} ({counts[t]})
          </button>
        ))}
      </div>

      {error && <p className="mt-6 text-sm text-red-400">{error}</p>}
      {!data && !error && <Loader2 className="mt-8 animate-spin text-white/50" />}
      {data && tab === "applications" && <Applications data={data} reload={load} />}
      {data && tab === "enquiries" && <Enquiries rows={data.enquiries} reload={load} />}
      {data && tab === "jobs" && <Jobs jobs={data.jobs} reload={load} />}
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="glass neon-border flex flex-col justify-between rounded-2xl p-4">
      <span className="text-xs uppercase tracking-wide text-white/50">{label}</span>
      <span className="mt-2 font-display text-2xl font-semibold">{value}</span>
    </div>
  );
}

function Filters({
  q, setQ, status, setStatus, children, onExport, statuses, label = (s) => s,
}: {
  q: string; setQ: (v: string) => void; status: string; setStatus: (v: string) => void; children?: React.ReactNode; onExport: () => void;
  statuses: readonly string[]; label?: (s: string) => string;
}) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, text" className={cn(field, "max-w-xs")} />
      <select value={status} onChange={(e) => setStatus(e.target.value)} className={cn(field, "w-auto")}>
        <option value="">All statuses</option>
        {statuses.map((s) => <option key={s} value={s}>{label(s)}</option>)}
      </select>
      {children}
      <button onClick={onExport} className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-sm text-white/80 hover:border-white/40">
        <Download size={14} /> Export CSV
      </button>
    </div>
  );
}

function ReviewControls<S extends string>({
  status, notes, onSave, onDelete, statuses, label = (s) => s,
}: {
  status: S; notes: string | null; onSave: (s: S, n: string) => Promise<void>; onDelete: () => Promise<void>; statuses: readonly S[];
  label?: (s: S) => string;
}) {
  const [s, setS] = useState<S>(status);
  const [n, setN] = useState(notes ?? "");
  const [busy, setBusy] = useState(false);
  const dirty = s !== status || n !== (notes ?? "");
  return (
    <div className="flex flex-col gap-2">
      <select value={s} onChange={(e) => setS(e.target.value as S)} className={field} aria-label="Status">
        {statuses.map((x) => <option key={x} value={x}>{label(x)}</option>)}
      </select>
      <textarea value={n} onChange={(e) => setN(e.target.value)} rows={2} maxLength={4000} placeholder="Notes" className={field} />
      <div className="flex gap-2">
        <button
          disabled={!dirty || busy}
          onClick={async () => { setBusy(true); await onSave(s, n); setBusy(false); }}
          className="rounded-full bg-white/10 px-3 py-1 text-xs text-white disabled:opacity-40"
        >
          {busy ? "Saving" : "Save"}
        </button>
        <button
          onClick={async () => { if (confirm("Delete permanently?")) await onDelete(); }}
          className="rounded-full px-2 py-1 text-xs text-red-300/80 hover:bg-red-500/10" aria-label="Delete"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

function matches(q: string, ...vals: (string | null | undefined)[]) {
  const needle = q.trim().toLowerCase();
  return !needle || vals.some((v) => v?.toLowerCase().includes(needle));
}

function ScreeningSummary({ s, available }: { s: ScreeningResult | undefined; available: boolean }) {
  const label = screeningStatusLabel(s, available);
  const score = s ? fmtScoreLine(s) : "";
  const dur = s ? fmtDur(s.timeTakenS) : "";
  const chips = sectionChips(s);
  const badge =
    s?.status === "voided" ? (
      <span className="rounded-full border border-red-400/40 px-2 py-0.5 text-[11px] text-red-300">Voided</span>
    ) : s?.status === "submitted" || s?.status === "expired" ? (
      <span className={cn("rounded-full border px-2 py-0.5 text-[11px]", s.passed ? "border-emerald-400/40 text-emerald-300" : "border-amber-400/40 text-amber-300")}>
        {s.passed ? "Passed" : "Failed"}
      </span>
    ) : null;

  return (
    <div className="mt-1 space-y-0.5 text-xs text-white/50">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>
          Screening: {label}
          {score ? ` · ${score}` : ""}
          {dur ? ` · ${dur}` : ""}
        </span>
        {badge}
      </p>
      {chips && <p className="text-white/40">{chips}</p>}
      {s?.status === "voided" && s.voidReason && (
        <p className="text-red-300/80">VOIDED ({voidReasonShort(s.voidReason)})</p>
      )}
    </div>
  );
}

function Applications({ data, reload }: { data: AdminData; reload: () => Promise<void> }) {
  const supabase = getSupabaseBrowser()!;
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [job, setJob] = useState("");
  const [sort, setSort] = useState<AppSort>("rank");
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const filtered = useMemo(
    () => data.applications.filter((a) => (!status || a.status === status) && (!job || a.jobId === job)
      && matches(q, a.name, a.email, a.phone, a.note, a.adminNotes, a.profile?.city, a.profile?.degree)),
    [data.applications, q, status, job],
  );
  const rows = useMemo(() => sortApplications(filtered, sort), [filtered, sort]);
  const screening = (a: Application) => data.screening.byEmail[a.emailNorm];
  const rankRule = data.screening.rankRule ?? "Ranked by screening score; voided attempts below others";

  async function openResume(path: string) {
    const { data: signed, error } = await supabase.storage.from("job-resumes").createSignedUrl(path, 60);
    if (error || !signed) setMsg(error?.message ?? "Could not open resume.");
    else window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <>
      <Filters
        q={q} setQ={setQ} status={status} setStatus={setStatus} statuses={APP_STATUSES}
        // Stage 1 only: stage 2/3 (references, verification, identifiers, documents) never go into exports.
        onExport={() => downloadCsv(`applications-${new Date().toISOString().slice(0, 10)}.csv`, rows.map((a) => ({
          rank: a.rank ?? "", submitted: a.createdAt, job: a.jobTitle, name: a.name, email: a.email, phone: a.phone, linkedin: a.linkedin ?? "",
          preferred_os: a.osPreference ? OS_LABELS[a.osPreference] ?? a.osPreference : "",
          qualification: a.profile?.degree ?? "", university_board: a.profile?.university ?? "", college: a.profile?.college ?? "",
          year_of_passing: a.profile?.year ?? "", score: a.profile ? fmtScore(a.profile) : "", current_city: a.profile?.city ?? "",
          earliest_joining: a.profile?.joinDate ?? "", delhi_office_3_months: a.profile ? (a.profile.delhiOffice ? "yes" : "no") : "",
          household_income: a.profile ? label(INCOME_RANGES, a.profile.income) : "", family_members: a.profile ? fmtFamily(a.profile) : "",
          declared_true: a.profile?.declaredAt ?? "",
          resume_link: a.resumeUrl ?? "", resume_uploaded: a.resumePath ? "yes" : "no", note: a.note ?? "", status: a.status,
          admin_notes: a.adminNotes ?? "",
          screening_status: screeningStatusLabel(screening(a), data.screening.available),
          screening_pct: screening(a)?.pct ?? "", screening_score: screening(a)?.score ?? "",
          screening_max: screening(a)?.maxScore ?? "", screening_passed: screening(a) ? String(screening(a)!.passed) : "",
        })))}
      >
        <select value={job} onChange={(e) => setJob(e.target.value)} className={cn(field, "w-auto")}>
          <option value="">All jobs</option>
          {data.jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as AppSort)} className={cn(field, "w-auto")} aria-label="Sort applications">
          <option value="rank">Rank</option>
          <option value="newest">Newest</option>
          <option value="status">Status</option>
        </select>
      </Filters>
      <p className="mt-2 text-xs text-white/40">{rankRule}{data.screening.passPct != null ? ` · pass mark ${data.screening.passPct}%` : ""}</p>
      {msg && <p className="mt-3 text-sm text-red-400">{msg}</p>}
      <div className="mt-4 space-y-3">
        {rows.length === 0 && <p className="text-sm text-white/50">No applications match.</p>}
        {rows.map((a) => {
          const s = screening(a);
          return (
            <GlassCard key={a.id} className="grid gap-4 p-5 md:grid-cols-[1fr_260px]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  {a.rank != null && (
                    <span className="rounded-full border border-white/15 px-2 py-0.5 text-[11px] text-white/55">Rank #{a.rank}</span>
                  )}
                  <Link href={`/admin/applications/${a.id}`} className="font-display text-lg font-semibold text-white hover:text-cyan hover:underline">
                    {a.name}
                  </Link>
                  <span className="text-xs text-white/45">{a.jobTitle} · {fmtDate(a.createdAt)}</span>
                  {a.emailOptOutAt && (
                    <span title={`Since ${fmtDate(a.emailOptOutAt)}`} className="rounded-full border border-amber-400/40 px-2 py-0.5 text-[11px] text-amber-300">
                      Emails: opted out
                    </span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <a href={`mailto:${a.email}`} className="text-cyan hover:underline">{a.email}</a>
                  <a href={`tel:${a.phone}`} className="text-white/70 hover:underline">{a.phone}</a>
                  {a.linkedin && <a href={a.linkedin} target="_blank" rel="noopener noreferrer nofollow" className="text-white/70 hover:underline">LinkedIn</a>}
                  {a.resumeUrl && <a href={a.resumeUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-white/70 hover:underline">Resume link</a>}
                  {a.resumePath && (
                    <button onClick={() => openResume(a.resumePath!)} className="inline-flex items-center gap-1 text-white/70 hover:text-white">
                      <FileText size={14} /> Resume file
                    </button>
                  )}
                </div>
                <p className="mt-2 text-xs text-white/50">
                  Preferred OS: {a.osPreference ? OS_LABELS[a.osPreference] ?? a.osPreference : "not asked"}
                </p>
                <ScreeningSummary s={s} available={data.screening.available} />
                {a.profile ? (
                  <dl className="mt-3 grid gap-x-4 gap-y-1 text-xs text-white/60 sm:grid-cols-[auto_1fr]">
                    <dt className="text-white/40">Qualification</dt>
                    <dd>{a.profile.degree} · {a.profile.university} · {a.profile.college} · {a.profile.year} · {fmtScore(a.profile)}</dd>
                    <dt className="text-white/40">City / joining</dt>
                    <dd>{a.profile.city} · can join {a.profile.joinDate} · New Delhi office 3 months: {a.profile.delhiOffice ? "yes" : "no"}</dd>
                    <dt className="text-white/40">Household income</dt>
                    <dd>{label(INCOME_RANGES, a.profile.income)}</dd>
                    <dt className="text-white/40">Family</dt>
                    <dd className="break-words">{fmtFamily(a.profile)}</dd>
                  </dl>
                ) : (
                  <p className="mt-2 text-xs text-white/40">Background details: not asked (applied before they were added).</p>
                )}
                {a.note && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-white/70">{a.note}</p>}
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/50">
                  <span>References: {a.references ? `submitted${a.references.locked ? " · reviewed" : ""}` : "—"}</span>
                  <span>Verification: {a.verification ? `submitted${a.verification.locked ? " · reviewed" : ""}` : "—"}</span>
                  <span>Documents: {a.documentCount}</span>
                  <span>BGV data deleted on: {a.bgvDeleteOn ? fmtDay(a.bgvDeleteOn) : "kept while employed"}</span>
                  <Link href={`/admin/applications/${a.id}`} className="text-cyan hover:underline">
                    Open candidate
                  </Link>
                  {(a.references || a.verification || a.documentCount > 0) && (
                    <button onClick={() => setOpen(open === a.id ? null : a.id)} className="text-cyan hover:underline">
                      {open === a.id ? "Hide stage 2/3" : "View stage 2/3"}
                    </button>
                  )}
                </p>
                {a.status === "joined" && (
                  <EmploymentEnd
                    value={a.employmentEndedAt}
                    onSave={async (d) => {
                      const { error } = await supabase.rpc("site_admin_set_employment_end", { p_id: a.id, p_date: d });
                      if (error) setMsg(error.message); else await reload();
                    }}
                  />
                )}
                {open === a.id && <ApplicationDetail id={a.id} reload={reload} />}
              </div>
              <ReviewControls
                status={a.status} notes={a.adminNotes} statuses={APP_STATUSES}
                onSave={async (st, n) => {
                  const { error } = await supabase.rpc("site_admin_set_application", { p_id: a.id, p_status: st, p_notes: n });
                  if (error) {
                    setMsg(error.message);
                    return;
                  }
                  if (st === "rejected") {
                    try {
                      const { data: { session } } = await supabase.auth.getSession();
                      if (session?.access_token) {
                        await fetch("/api/email/rejection", {
                          method: "POST",
                          headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${session.access_token}`,
                          },
                          body: JSON.stringify({ id: a.id }),
                        });
                      }
                    } catch {
                      // Mail is best-effort; cron retries if this fails.
                    }
                  }
                  await reload();
                }}
                onDelete={async () => {
                  if (a.resumePath) {
                    const { error } = await supabase.storage.from("job-resumes").remove([a.resumePath]);
                    if (error) return setMsg(error.message);
                  }
                  const { error } = await supabase.rpc("site_admin_delete_application", { p_id: a.id });
                  if (error) setMsg(error.message); else await reload();
                }}
              />
            </GlassCard>
          );
        })}
      </div>
    </>
  );
}

const fmtDay = (ymd: string) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

/** Last day of employment; everything about the candidate is deleted 12 months later. Empty = still employed. */
function EmploymentEnd({ value, onSave }: { value: string | null; onSave: (d: string | null) => Promise<void> }) {
  const [d, setD] = useState(value ?? "");
  const [busy, setBusy] = useState(false);
  const id = useId();
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-white/60">
      <label htmlFor={id}>Employment ended on</label>
      <input id={id} type="date" value={d} onChange={(e) => setD(e.target.value)} className={cn(field, "w-auto py-1 text-xs")} />
      <button
        disabled={busy || d === (value ?? "")}
        onClick={async () => { setBusy(true); await onSave(d || null); setBusy(false); }}
        className="rounded-full bg-white/10 px-3 py-1 text-xs text-white disabled:opacity-40"
      >
        {busy ? "Saving" : "Save"}
      </button>
      {!value && <span className="text-white/40">Still employed (leave empty)</span>}
    </div>
  );
}

function Enquiries({ rows: all, reload }: { rows: Enquiry[]; reload: () => Promise<void> }) {
  const supabase = getSupabaseBrowser()!;
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [msg, setMsg] = useState("");
  const rows = useMemo(
    () => all.filter((e) => (!status || e.status === status) && (!type || (e.enquiryType ?? "none") === type)
      && matches(q, e.name, e.email, e.company, e.message, e.adminNotes)),
    [all, q, status, type],
  );
  return (
    <>
      <Filters
        q={q} setQ={setQ} status={status} setStatus={setStatus} statuses={STATUSES} label={statusLabel}
        onExport={() => downloadCsv(`enquiries-${new Date().toISOString().slice(0, 10)}.csv`, rows.map((e) => ({
          submitted: e.createdAt, name: e.name, email: e.email, company: e.company ?? "", type: enquiryTypeLabel(e.enquiryType),
          message: e.message, status: statusLabel(e.status), admin_notes: e.adminNotes ?? "",
        })))}
      >
        <select value={type} onChange={(e) => setType(e.target.value)} className={cn(field, "w-auto")}>
          <option value="">All types</option>
          {ENQUIRY_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          <option value="none">Not specified</option>
        </select>
      </Filters>
      {msg && <p className="mt-3 text-sm text-red-400">{msg}</p>}
      <div className="mt-4 space-y-3">
        {rows.length === 0 && <p className="text-sm text-white/50">No enquiries match.</p>}
        {rows.map((e) => (
          <GlassCard key={e.id} className="grid gap-4 p-5 md:grid-cols-[1fr_260px]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-display text-lg font-semibold">{e.name}</span>
                {e.company && <span className="text-sm text-white/60">{e.company}</span>}
                <span className={cn("rounded-full border px-2 py-0.5 text-xs", e.enquiryType ? "border-cyan/40 text-cyan" : "border-white/15 text-white/45")}>
                  {enquiryTypeLabel(e.enquiryType)}
                </span>
                <span className="text-xs text-white/45">{fmtDate(e.createdAt)}</span>
              </div>
              <a href={`mailto:${e.email}`} className="mt-1 inline-block text-sm text-cyan hover:underline">{e.email}</a>
              <p className="mt-3 whitespace-pre-wrap break-words text-sm text-white/70">{e.message}</p>
            </div>
            <ReviewControls
              status={e.status} notes={e.adminNotes} statuses={STATUSES} label={statusLabel}
              onSave={async (st, n) => {
                const { error } = await supabase.rpc("site_admin_set_enquiry", { p_id: e.id, p_status: st, p_notes: n });
                if (error) setMsg(error.message); else await reload();
              }}
              onDelete={async () => {
                const { error } = await supabase.rpc("site_admin_delete_enquiry", { p_id: e.id });
                if (error) setMsg(error.message); else await reload();
              }}
            />
          </GlassCard>
        ))}
      </div>
    </>
  );
}

const EMPTY_JOB: JobPosting = {
  slug: "", title: "", location: "New Delhi (on-site)", employmentType: "Full-time", summary: "", body: "",
  screeningUrl: null, published: false, sortOrder: 0,
};

function Jobs({ jobs, reload }: { jobs: (JobPosting & { id: string })[]; reload: () => Promise<void> }) {
  const supabase = getSupabaseBrowser()!;
  const [editing, setEditing] = useState<JobPosting | null>(null);
  const [msg, setMsg] = useState("");

  async function save(job: JobPosting) {
    setMsg("");
    const { error } = await supabase.rpc("site_admin_save_job", { p: job });
    if (error) return setMsg(error.message);
    setEditing(null);
    await reload();
  }

  async function remove(id: string) {
    if (!confirm("Delete this job posting? (Unpublish instead if it has applications.)")) return;
    const { error } = await supabase.rpc("site_admin_delete_job", { p_id: id });
    if (error) setMsg(error.message === "job_has_applications" ? "This job has applications; unpublish it instead." : error.message);
    else await reload();
  }

  if (editing) return <JobEditor job={editing} onCancel={() => setEditing(null)} onSave={save} msg={msg} />;

  return (
    <>
      <div className="mt-6 flex justify-end">
        <NeonButton onClick={() => setEditing(EMPTY_JOB)} className="px-4 py-2"><Plus size={15} /> New job</NeonButton>
      </div>
      {msg && <p className="mt-3 text-sm text-red-400">{msg}</p>}
      <div className="mt-4 space-y-3">
        {jobs.map((j) => (
          <GlassCard key={j.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <p className="font-display text-lg font-semibold">{j.title}</p>
              <p className="text-sm text-white/50">/jobs/{j.slug} · {j.location} · {j.employmentType}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className={cn("rounded-full px-2.5 py-1 text-xs", j.published ? "bg-emerald-500/15 text-emerald-300" : "bg-white/10 text-white/60")}>
                {j.published ? "Published" : "Draft"}
              </span>
              {j.published && <a href={`/jobs/${j.slug}`} target="_blank" className="text-sm text-white/60 hover:text-white">View</a>}
              <button onClick={() => setEditing(j)} className="text-sm text-cyan hover:underline">Edit</button>
              <button onClick={() => remove(j.id)} className="text-red-300/80" aria-label="Delete job"><Trash2 size={15} /></button>
            </div>
          </GlassCard>
        ))}
      </div>
    </>
  );
}

function JobEditor({ job, onCancel, onSave, msg }: { job: JobPosting; onCancel: () => void; onSave: (j: JobPosting) => Promise<void>; msg: string }) {
  const [j, setJ] = useState<JobPosting>(job);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof JobPosting>(k: K, v: JobPosting[K]) => setJ((prev) => ({ ...prev, [k]: v }));
  const label = "block text-xs uppercase tracking-wide text-white/50";
  return (
    <GlassCard className="mt-6 space-y-4 p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>Title<input value={j.title} onChange={(e) => set("title", e.target.value)} className={cn(field, "mt-1")} /></label>
        <label className={label}>Slug (URL)<input value={j.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} placeholder="data-engineering-intern" className={cn(field, "mt-1")} /></label>
        <label className={label}>Location<input value={j.location} onChange={(e) => set("location", e.target.value)} className={cn(field, "mt-1")} /></label>
        <label className={label}>Employment type<input value={j.employmentType} onChange={(e) => set("employmentType", e.target.value)} className={cn(field, "mt-1")} /></label>
        <label className={label}>Screening test URL<input value={j.screeningUrl ?? ""} onChange={(e) => set("screeningUrl", e.target.value || null)} placeholder="https://..." className={cn(field, "mt-1")} /></label>
        <label className={label}>Sort order<input type="number" value={j.sortOrder} onChange={(e) => set("sortOrder", Number(e.target.value) || 0)} className={cn(field, "mt-1")} /></label>
      </div>
      <label className={label}>Summary (listing card)<textarea value={j.summary} onChange={(e) => set("summary", e.target.value)} rows={2} maxLength={600} className={cn(field, "mt-1")} /></label>
      <label className={label}>
        Description — &quot;## &quot; for headings, &quot;- &quot; for bullets
        <textarea value={j.body} onChange={(e) => set("body", e.target.value)} rows={16} maxLength={20000} className={cn(field, "mt-1 font-mono text-xs")} />
      </label>
      <label className="flex items-center gap-2 text-sm text-white/70">
        <input type="checkbox" checked={j.published} onChange={(e) => set("published", e.target.checked)} /> Published (visible on /jobs)
      </label>
      {msg && <p className="text-sm text-red-400">{msg}</p>}
      <div className="flex gap-3">
        <NeonButton disabled={busy} onClick={async () => { setBusy(true); await onSave(j); setBusy(false); }}>Save</NeonButton>
        <NeonButton variant="ghost" onClick={onCancel}>Cancel</NeonButton>
      </div>
    </GlassCard>
  );
}
