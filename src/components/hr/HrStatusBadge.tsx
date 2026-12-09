import { cn } from "@/lib/cn";

/** Status chip: square corners, single line, consistent height. */
const TONE: Record<string, string> = {
  active: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  joined: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  present: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  paid: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  issued: "border-cyan/40 bg-cyan/10 text-cyan",
  processed: "border-cyan/40 bg-cyan/10 text-cyan",
  offered: "border-cyan/40 bg-cyan/10 text-cyan",
  offer_accepted: "border-cyan/40 bg-cyan/10 text-cyan",
  onboarding: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  draft: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  wfh: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  half_day: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  leave: "border-violet-400/40 bg-violet-400/10 text-violet-200",
  absent: "border-red-400/40 bg-red-400/10 text-red-200",
  offer_declined: "border-red-400/40 bg-red-400/10 text-red-200",
  exited: "border-white/15 bg-white/5 text-white/55",
  rejected: "border-red-400/40 bg-red-400/10 text-red-200",
  shortlisted: "border-white/20 bg-white/5 text-white/70",
  suggested: "border-white/20 bg-white/5 text-white/70",
  pending: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  approved: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  done: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  cancelled: "border-white/15 bg-white/5 text-white/55",
  provisioned: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  failed: "border-red-400/40 bg-red-400/10 text-red-200",
  checked_in: "border-cyan/40 bg-cyan/10 text-cyan",
  complete: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
};

export function HrStatusBadge({ status }: { status: string }) {
  const tone = TONE[status] ?? "border-white/15 bg-white/5 text-white/60";
  const label = status.replace(/_/g, " ");
  return (
    <span
      className={cn(
        "mt-1 inline-flex max-w-full items-center rounded-none border px-2 py-0.5 text-[11px] font-medium capitalize leading-none whitespace-nowrap",
        tone,
      )}
    >
      {label}
    </span>
  );
}
