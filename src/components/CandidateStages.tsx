"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText, Loader2, Lock, LogOut, Plus, ShieldCheck, Trash2, Upload, X } from "lucide-react";
import { NeonButton } from "@/components/ui";
import {
  BGV_DECLARATION,
  DOCUMENT_KINDS,
  MAX_DOCUMENT_BYTES,
  STAGE2,
  STAGE3,
  yesNoOptions,
  type Field,
  type FormSpec,
  type FormValues,
  type Row,
} from "@/lib/candidate-forms";

const field =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-white/35 outline-none transition-colors focus:border-cyan/60 disabled:opacity-60";

async function post(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(json.error || "Something went wrong. Please try again.");
}

// ---------------------------------------------------------------- session

export function CandidateLogin({ token }: { token: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await post("/api/applications/session", { token, email });
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not verify.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="flex items-center gap-2 font-medium text-white">
        <ShieldCheck size={18} className="text-cyan" /> Confirm it&apos;s you
      </div>
      <p className="text-sm text-white/60">
        The next steps ask for personal details, so we need the email address you applied with. You stay signed in on this
        device for 2 hours.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="email" required maxLength={320} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="Email you applied with" aria-label="Email you applied with" className={`${field} min-w-0 flex-1`}
        />
        <NeonButton type="submit" disabled={busy || !email} className="shrink-0 px-5 py-2.5">
          {busy ? <Loader2 size={15} className="animate-spin" /> : null} Continue
        </NeonButton>
      </div>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    </form>
  );
}

export function SessionBar() {
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs text-white/55">
      <span className="inline-flex items-center gap-1.5"><ShieldCheck size={14} className="text-emerald-400" /> Signed in securely on this device</span>
      <button
        type="button"
        onClick={async () => {
          await fetch("/api/applications/session", { method: "DELETE" });
          router.refresh();
        }}
        className="inline-flex items-center gap-1 text-white/70 hover:text-white"
      >
        <LogOut size={13} /> Sign out
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- offer

export function AcceptOffer({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="space-y-3">
      <p className="text-sm text-white/70">
        After you have read the letter above, accept to continue to background verification, or decline if you are not taking the role.
      </p>
      <div className="flex flex-wrap gap-3">
        <NeonButton
          disabled={busy}
          onClick={async () => {
            if (!confirm("Accept this offer?")) return;
            setBusy(true);
            setError("");
            try {
              await post("/api/applications/offer", { token });
              router.refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not accept.");
              setBusy(false);
            }
          }}
        >
          {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} Accept offer
        </NeonButton>
        <NeonButton
          variant="ghost"
          disabled={busy}
          onClick={async () => {
            if (!confirm("Decline this offer? This can't be undone from this page.")) return;
            setBusy(true);
            setError("");
            try {
              await post("/api/applications/offer", { token, decline: true });
              router.refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not decline.");
              setBusy(false);
            }
          }}
        >
          Decline offer
        </NeonButton>
      </div>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- generic stage form

function initialValues(spec: FormSpec, saved: FormValues | null): FormValues {
  const out: FormValues = {};
  for (const g of spec.groups) {
    const s = saved?.[g.key];
    if (g.repeat) {
      const rows = Array.isArray(s) ? s.map((r) => ({ ...r })) : [];
      while (rows.length < g.repeat.min) rows.push({});
      out[g.key] = rows;
    } else {
      out[g.key] = s && !Array.isArray(s) ? { ...s } : {};
    }
  }
  return out;
}

function Input({
  f, value, onChange, disabled, onFile, id,
}: {
  f: Field; value: string; onChange: (v: string) => void; disabled: boolean; onFile: boolean; id: string;
}) {
  const common = { id, value, disabled, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  switch (f.type) {
    case "textarea":
      return <textarea {...common} rows={3} maxLength={f.max ?? 1000} className={field} />;
    case "select":
      return (
        <select {...common} className={field}>
          <option value="">Select</option>
          {f.options!.map(([v, t]) => <option key={v} value={v} className="bg-neutral-900">{t}</option>)}
        </select>
      );
    case "yesno":
      return (
        <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1" role="radiogroup" aria-labelledby={`${id}-label`}>
          {yesNoOptions(f).map(([v, t]) => (
            <label key={v} className="flex items-center gap-2 text-sm text-white/75">
              <input type="radio" name={id} value={v} checked={value === v} disabled={disabled} onChange={() => onChange(v)} className="accent-cyan-400" />
              {t}
            </label>
          ))}
        </div>
      );
    default: {
      const type = { email: "email", tel: "tel", date: "date", month: "month", number: "number" }[f.type as string] ?? "text";
      return (
        <input
          {...common}
          type={type}
          inputMode={f.type === "number" ? "decimal" : f.key === "aadhaarLast4" ? "numeric" : undefined}
          maxLength={f.type === "number" ? undefined : f.key === "aadhaarLast4" ? 4 : (f.max ?? 200)}
          autoComplete={f.sensitive ? "off" : undefined}
          placeholder={onFile ? "On file — leave blank to keep" : undefined}
          className={field}
        />
      );
    }
  }
}

export function StageForm({
  stage, token, endpoint, saved, onFile = {}, locked, submitted, withConsent, submitLabel,
}: {
  stage: 2 | 3;
  token: string;
  endpoint: string;
  saved: FormValues | null;
  onFile?: Record<string, boolean>;
  locked: boolean;
  submitted: boolean;
  withConsent?: boolean;
  submitLabel: string;
}) {
  const router = useRouter();
  const spec = stage === 2 ? STAGE2 : STAGE3;
  const [values, setValues] = useState<FormValues>(() => initialValues(spec, saved));
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedNow, setSavedNow] = useState(false);

  const setField = (g: string, i: number | null, k: string, v: string) => {
    setSavedNow(false);
    setValues((prev) => {
      const next = { ...prev };
      if (i === null) next[g] = { ...(prev[g] as Row), [k]: v };
      else next[g] = (prev[g] as Row[]).map((r, j) => (j === i ? { ...r, [k]: v } : r));
      return next;
    });
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await post(endpoint, { token, values, ...(withConsent ? { consent } : {}) });
      setSavedNow(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {locked && (
        <p className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-white/65">
          <Lock size={15} className="mt-0.5 shrink-0" /> Our team has reviewed this section, so it can no longer be edited. Email us if
          something needs correcting.
        </p>
      )}
      <fieldset disabled={locked || busy} className="space-y-6">
        {spec.groups.map((g) => {
          if (g.showWhen && !g.showWhen(values)) return null;
          const rows = g.repeat ? (values[g.key] as Row[]) : [values[g.key] as Row];
          return (
            <section key={g.key} className="space-y-3">
              <h3 className="font-display text-base font-semibold text-white">{g.title}</h3>
              {g.note && <p className="text-xs leading-relaxed text-white/50">{g.note}</p>}
              {rows.map((row, i) => (
                <div key={i} className={g.repeat ? "space-y-3 rounded-xl border border-white/10 p-4" : "space-y-3"}>
                  {g.repeat && (
                    <div className="flex items-center justify-between text-sm text-white/70">
                      <span>{g.repeat.item} {i + 1}</span>
                      {rows.length > g.repeat.min && (
                        <button
                          type="button"
                          aria-label={`Remove ${g.repeat.item.toLowerCase()} ${i + 1}`}
                          onClick={() => setValues((prev) => ({ ...prev, [g.key]: (prev[g.key] as Row[]).filter((_, j) => j !== i) }))}
                          className="text-white/50 hover:text-white"
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    {g.fields.map((f) => {
                      if (f.showWhen && !f.showWhen(values, row)) return null;
                      const id = `${g.key}-${i}-${f.key}`;
                      const fileOn = Boolean(f.sensitive && onFile[`${g.key}.${f.key}`]);
                      const wide = f.type === "textarea" || f.type === "yesno";
                      return (
                        <div key={f.key} className={wide ? "sm:col-span-2" : undefined}>
                          <label id={`${id}-label`} htmlFor={f.type === "yesno" ? undefined : id} className="mb-1.5 block text-sm text-white/65">
                            {f.label}
                            {f.optional ? <span className="text-white/35"> (optional)</span> : null}
                            {f.sensitive ? <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-white/55">encrypted</span> : null}
                          </label>
                          <Input f={f} id={id} value={row[f.key] ?? ""} disabled={locked} onFile={fileOn}
                            onChange={(v) => setField(g.key, g.repeat ? i : null, f.key, v)} />
                          {f.hint && <p className="mt-1 text-xs text-white/40">{f.hint}</p>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              {g.repeat && rows.length < g.repeat.max && !locked && (
                <button
                  type="button"
                  onClick={() => setValues((prev) => ({ ...prev, [g.key]: [...(prev[g.key] as Row[]), {}] }))}
                  className="inline-flex items-center gap-1.5 text-sm text-cyan hover:underline"
                >
                  <Plus size={14} /> Add {g.repeat.item.toLowerCase()}
                </button>
              )}
            </section>
          );
        })}
        {withConsent && !locked && (
          <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm leading-relaxed text-white/70">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 accent-cyan-400" />
            <span>{BGV_DECLARATION}</span>
          </label>
        )}
      </fieldset>
      {!locked && (
        <div className="flex flex-wrap items-center gap-3">
          <NeonButton type="submit" disabled={busy || (withConsent && !consent)}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : null} {submitted ? "Save changes" : submitLabel}
          </NeonButton>
          {savedNow && !error && <span className="text-sm text-emerald-400">Saved.</span>}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    </form>
  );
}

// ---------------------------------------------------------------- documents

type Doc = { id: string; kind: string; ext: string; sizeBytes: number; uploadedAt: string };

const fmtSize = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function Documents({ token, docs, details, locked }: { token: string; docs: Doc[]; details: FormValues | null; locked: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function upload(kind: string, file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_DOCUMENT_BYTES) return setError("Files must be 4 MB or smaller.");
    setBusy(kind);
    setError("");
    const form = new FormData();
    form.set("token", token);
    form.set("kind", kind);
    form.set("file", file);
    try {
      const res = await fetch("/api/applications/documents", { method: "POST", body: form });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Upload failed.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string) {
    if (!confirm("Remove this file?")) return;
    setBusy(id);
    setError("");
    try {
      await post("/api/applications/documents", { token, id }, "DELETE");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-white/60">
        Upload clear, self-attested copies as PDF, JPG or PNG (up to 4 MB each). Files are stored privately and only the hiring team can
        open them.
      </p>
      <ul className="space-y-3">
        {DOCUMENT_KINDS.map((d) => {
          const files = docs.filter((x) => x.kind === d.kind);
          const required = d.required(details);
          return (
            <li key={d.kind} className="rounded-xl border border-white/10 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">
                    {d.label}{" "}
                    {required ? (
                      files.length ? <span className="text-emerald-400">· done</span> : <span className="text-amber-300">· required</span>
                    ) : (
                      <span className="text-white/40">· optional</span>
                    )}
                  </p>
                  {d.hint && <p className="mt-0.5 text-xs text-white/45">{d.hint}</p>}
                </div>
                {!locked && files.length < 5 && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:border-white/40">
                    {busy === d.kind ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} Upload
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      className="sr-only"
                      aria-label={`Upload ${d.label}`}
                      disabled={busy !== null}
                      onChange={(e) => {
                        void upload(d.kind, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>
              {files.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {files.map((f, i) => (
                    <li key={f.id} className="flex items-center justify-between gap-2 text-xs text-white/60">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText size={13} /> File {i + 1} · {f.ext.toUpperCase()} · {fmtSize(f.sizeBytes)}
                      </span>
                      {!locked && (
                        <button type="button" onClick={() => remove(f.id)} disabled={busy !== null} aria-label={`Remove ${d.label} file ${i + 1}`}
                          className="text-red-300/80 hover:text-red-300">
                          {busy === f.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
