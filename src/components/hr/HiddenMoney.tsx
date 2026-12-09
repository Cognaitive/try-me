"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { formatInr } from "@/lib/hr/money";
import { cn } from "@/lib/cn";

/** Stipend / payslip amount hidden by default; eye toggle in the corner reveals it. */
export function HiddenMoney({
  amountInr,
  className,
  label = "Amount",
}: {
  amountInr: number | null | undefined;
  className?: string;
  label?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <span className={cn("relative inline-flex items-center gap-2 font-mono tabular-nums", className)}>
      <span aria-label={label}>{show ? formatInr(amountInr) : "••••••"}</span>
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="rounded-md p-1 text-white/45 hover:bg-white/10 hover:text-white"
        aria-label={show ? "Hide amount" : "Show amount"}
      >
        {show ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    </span>
  );
}
