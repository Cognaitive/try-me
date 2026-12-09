/** Admin-only screening attempt summary (from site_admin_data / site_admin_application_detail). */

export type ScreeningSection = {
  code: string;
  title: string;
  autoScored: boolean;
  late: boolean;
  timeUsedS: number | null;
  score: number | null;
  maxScore: number | null;
};

export type ScreeningResult = {
  id?: string;
  status: string;
  pct: number | null;
  score: number | null;
  maxScore: number | null;
  passed: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  voidReason: string | null;
  voidedAt?: string | null;
  timeTakenS: number | null;
  telemetry?: Record<string, number> | null;
  sections?: ScreeningSection[];
  written?: { prompt: string; answer: string | null }[] | null;
};

export const PASS_PCT_DEFAULT = 70;

export function fmtDur(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "";
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

export function fmtPct(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return "";
  return `${Number(pct)}%`;
}

export function fmtScoreLine(s: Pick<ScreeningResult, "pct" | "score" | "maxScore">): string {
  if (s.pct == null) return "";
  const pts =
    s.score != null && s.maxScore != null ? ` · ${Number(s.score)}/${Number(s.maxScore)}` : "";
  return `${fmtPct(s.pct)}${pts}`;
}

/** Short void reason for list chips. */
export function voidReasonShort(reason: string | null | undefined): string {
  if (!reason) return "voided";
  return reason.replace(/_/g, " ");
}

/** One-line status for the applications list. */
export function screeningStatusLabel(s: ScreeningResult | undefined, available: boolean): string {
  if (!available) return "results not linked yet";
  if (!s) return "not taken";
  if (s.status === "voided") return `voided (${voidReasonShort(s.voidReason)})`;
  if (s.status === "in_progress") return "in progress";
  if (s.status === "expired") return "expired";
  if (s.status === "submitted") return s.passed ? "passed" : "failed";
  return s.status;
}

export function sectionChips(s: ScreeningResult | undefined): string {
  if (!s?.sections?.length) return "";
  return s.sections
    .filter((sec) => sec.autoScored)
    .map((sec) => {
      const label = sec.title.split(" ")[0] || sec.code;
      const score =
        sec.score == null && sec.maxScore == null
          ? "—"
          : `${sec.score ?? "—"}/${sec.maxScore ?? "—"}`;
      return `${label} ${score}`;
    })
    .join(" · ");
}

export type AppSort = "rank" | "newest" | "status";

const STATUS_ORDER = [
  "new",
  "contacted",
  "shortlisted",
  "offered",
  "offer_accepted",
  "offer_declined",
  "joined",
  "rejected",
] as const;

/** Client re-sort for the Applications tab (server default is rank). */
export function sortApplications<T extends { rank?: number; createdAt: string; status: string; emailNorm: string }>(
  rows: T[],
  sort: AppSort,
): T[] {
  const copy = [...rows];
  if (sort === "rank") {
    copy.sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || b.createdAt.localeCompare(a.createdAt));
    return copy;
  }
  if (sort === "newest") {
    copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return copy;
  }
  copy.sort((a, b) => {
    const sa = STATUS_ORDER.indexOf(a.status as (typeof STATUS_ORDER)[number]);
    const sb = STATUS_ORDER.indexOf(b.status as (typeof STATUS_ORDER)[number]);
    const da = sa < 0 ? 99 : sa;
    const db = sb < 0 ? 99 : sb;
    if (da !== db) return da - db;
    return (a.rank ?? 1e9) - (b.rank ?? 1e9);
  });
  return copy;
}
