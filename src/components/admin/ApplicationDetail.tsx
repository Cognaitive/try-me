"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, FileText, Loader2, Lock, ShieldAlert, Unlock } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { DOCUMENT_KINDS, STAGE2, STAGE3, yesNoOptions, type Field, type FormSpec, type FormValues, type Row } from "@/lib/candidate-forms";

type Detail = {
  references: { details: FormValues; hasUan: boolean; submittedAt: string; updatedAt: string; lockedAt: string | null } | null;
  verification: {
    details: FormValues;
    aadhaarLast4: string;
    has: { pan: boolean; passport: boolean; voterId: boolean; dl: boolean };
    consentAt: string;
    submittedAt: string;
    updatedAt: string;
    lockedAt: string | null;
  } | null;
  documents: { id: string; kind: string; path: string; sizeBytes: number; uploadedAt: string }[];
};

/** Stage field key -> reveal field name for /api/admin/reveal. */
const REVEAL: Record<string, string> = {
  "employment.uan": "uan",
  "identity.pan": "pan",
  "identity.passportNo": "passport",
  "identity.voterId": "voterId",
  "identity.drivingLicence": "dl",
};

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function display(f: Field, v: string | undefined) {
  if (!v) return "—";
  if (f.type === "select" || f.type === "yesno") return (f.type === "yesno" ? yesNoOptions(f) : f.options!).find(([o]) => o === v)?.[1] ?? v;
  return v;
}

/** Admin-only view of stage 2/3 data. Sensitive identifiers are decrypted on demand by the server and logged. */
export function ApplicationDetail({ id, reload }: { id: string; reload: () => Promise<void> }) {
  const supabase = getSupabaseBrowser()!;
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc("site_admin_application_detail", { p_id: id });
    if (e) setError(e.message);
    else setD(data as Detail);
  }, [supabase, id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
  }, [load]);

  async function reveal(key: string) {
    const { data: s } = await supabase.auth.getSession();
    const res = await fetch("/api/admin/reveal", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session?.access_token ?? ""}` },
      body: JSON.stringify({ applicationId: id, field: REVEAL[key] }),
    });
    const json = (await res.json().catch(() => ({}))) as { value?: string | null; error?: string };
    if (!res.ok) return setError(json.error ?? "Could not reveal.");
    setRevealed((r) => ({ ...r, [key]: json.value ?? "—" }));
  }

  async function openDoc(path: string) {
    const { data, error: e } = await supabase.storage.from("candidate-documents").createSignedUrl(path, 60);
    if (e || !data) setError(e?.message ?? "Could not open document.");
    else window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function lock(stage: 2 | 3, locked: boolean) {
    const { error: e } = await supabase.rpc("site_admin_lock_stage", { p_id: id, p_stage: stage, p_locked: locked });
    if (e) return setError(e.message);
    await load();
    await reload();
  }

  if (error) return <p className="mt-3 text-sm text-red-400">{error}</p>;
  if (!d) return <Loader2 className="mt-3 animate-spin text-white/50" size={18} />;

  const has: Record<string, boolean> = {
    "employment.uan": Boolean(d.references?.hasUan),
    "identity.pan": Boolean(d.verification?.has.pan),
    "identity.passportNo": Boolean(d.verification?.has.passport),
    "identity.voterId": Boolean(d.verification?.has.voterId),
    "identity.drivingLicence": Boolean(d.verification?.has.dl),
  };

  const section = (spec: FormSpec, values: FormValues, extra?: Record<string, string>) =>
    spec.groups.map((g) => {
      const v = values[g.key];
      if (v === undefined) return null;
      const rows = Array.isArray(v) ? v : [v as Row];
      return (
        <div key={g.key} className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/45">{g.title}</p>
          {rows.length === 0 && <p className="mt-1 text-xs text-white/40">None</p>}
          {rows.map((row, i) => (
            <dl key={i} className="mt-1.5 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[minmax(0,220px)_1fr]">
              {g.repeat && <dt className="col-span-full text-white/55">{g.repeat.item} {i + 1}</dt>}
              {g.fields.map((f) => {
                const key = `${g.key}.${f.key}`;
                if (f.sensitive) {
                  if (!has[key]) return null;
                  return [
                    <dt key={`${key}-t`} className="text-white/40">{f.label}</dt>,
                    <dd key={`${key}-d`} className="text-white/80">
                      {revealed[key] ? <span className="font-mono">{revealed[key]}</span> : (
                        <button onClick={() => reveal(key)} className="inline-flex items-center gap-1 text-amber-300 hover:underline">
                          <Eye size={12} /> Encrypted · reveal (logged)
                        </button>
                      )}
                    </dd>,
                  ];
                }
                const value = extra?.[key] ?? row[f.key];
                if (!value && (f.optional || f.showWhen)) return null;
                return [
                  <dt key={`${key}-t`} className="text-white/40">{f.label}</dt>,
                  <dd key={`${key}-d`} className="whitespace-pre-wrap break-words text-white/80">{display(f, value)}</dd>,
                ];
              })}
            </dl>
          ))}
        </div>
      );
    });

  return (
    <div className="mt-4 rounded-xl border border-amber-400/40 bg-amber-400/5 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-300">
        <ShieldAlert size={16} /> Sensitive — background &amp; verification data
      </p>
      <p className="mt-1 text-xs text-white/50">
        For hiring and verification only. Not included in CSV exports. Share only with the verification agency / police as declared.
      </p>

      {d.references ? (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-white">Stage 2 · References &amp; employment</p>
            <LockButton locked={Boolean(d.references.lockedAt)} onClick={(l) => lock(2, l)} />
          </div>
          <p className="text-xs text-white/40">Submitted {fmt(d.references.submittedAt)} · updated {fmt(d.references.updatedAt)}</p>
          {section(STAGE2, d.references.details)}
        </div>
      ) : (
        <p className="mt-5 text-xs text-white/45">Stage 2 (references): not submitted.</p>
      )}

      {d.verification ? (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-white">Stage 3 · Background &amp; police verification</p>
            <LockButton locked={Boolean(d.verification.lockedAt)} onClick={(l) => lock(3, l)} />
          </div>
          <p className="text-xs text-white/40">
            Submitted {fmt(d.verification.submittedAt)} · updated {fmt(d.verification.updatedAt)} · consent given {fmt(d.verification.consentAt)}
          </p>
          {section(STAGE3, d.verification.details, { "identity.aadhaarLast4": `XXXX-XXXX-${d.verification.aadhaarLast4}` })}
        </div>
      ) : (
        <p className="mt-4 text-xs text-white/45">Stage 3 (verification): not submitted.</p>
      )}

      <div className="mt-6">
        <p className="text-sm font-semibold text-white">Documents</p>
        <ul className="mt-2 space-y-1.5 text-xs">
          {DOCUMENT_KINDS.map((k) => {
            const files = d.documents.filter((x) => x.kind === k.kind);
            return (
              <li key={k.kind} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-white/55">{k.label}:</span>
                {files.length === 0 && <span className="text-white/35">none</span>}
                {files.map((f, i) => (
                  <button key={f.id} onClick={() => openDoc(f.path)} className="inline-flex items-center gap-1 text-cyan hover:underline">
                    <FileText size={12} /> File {i + 1} ({f.path.split(".").pop()?.toUpperCase()})
                  </button>
                ))}
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-white/35">Links are signed and expire after 60 seconds.</p>
      </div>
    </div>
  );
}

function LockButton({ locked, onClick }: { locked: boolean; onClick: (lock: boolean) => void }) {
  return (
    <button
      onClick={() => onClick(!locked)}
      className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs text-white/75 hover:border-white/40"
    >
      {locked ? <><Unlock size={12} /> Reviewed · unlock</> : <><Lock size={12} /> Mark reviewed (lock)</>}
    </button>
  );
}
