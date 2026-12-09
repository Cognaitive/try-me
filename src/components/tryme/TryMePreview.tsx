"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Hand, Rotate3d, ScanFace } from "lucide-react";
import type { WatchParts } from "@/components/tryme/assembledWatch";
import { ModelGenerator } from "@/components/tryme/ModelGenerator";
import type { WatchViews } from "@/components/tryme/WatchScene";
import { SoftFailBoundary } from "@/components/SoftFailBoundary";
import { cn } from "@/lib/cn";

function SceneFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="h-32 w-32 animate-pulse rounded-full bg-gradient-to-br from-cyan/40 via-violet/30 to-magenta/40 blur-md" />
    </div>
  );
}

const WatchScene = dynamic(() => import("@/components/tryme/WatchScene"), {
  ssr: false,
  loading: () => <SceneFallback />,
});

const WatchTryOn = dynamic(() => import("@/components/tryme/WatchTryOn"), {
  ssr: false,
  loading: () => <SceneFallback />,
});

type Mode = "viewer" | "ar";

export function TryMePreview({ className, withGenerator }: { className?: string; withGenerator?: boolean }) {
  const [mode, setMode] = useState<Mode>("viewer");
  const [views] = useState<WatchViews | null>(null);
  const [parts, setParts] = useState<WatchParts | null>(null);
  const [side, setSide] = useState("Front");
  const turn = useRef(0);
  const dragging = useRef(false);
  const held = useRef(false);
  const dragStart = useRef({ x: 0, turn: 0 });

  const handleSide = useCallback((label: string) => setSide(label), []);

  const handleParts = useCallback((next: WatchParts | null) => {
    setParts((current) => {
      if (!next && !current) return current;
      if (
        next &&
        current &&
        next.front === current.front &&
        next.back === current.back &&
        next.side === current.side &&
        next.strip === current.strip
      ) {
        return current;
      }
      return next;
    });
    if (next && (next.front || next.back || next.side || next.strip)) setMode("viewer");
  }, []);

  const modeToggle = (
    <div
      className={cn(
        "flex shrink-0 rounded-full p-0.5 text-xs",
        mode === "ar"
          ? "bg-white/5"
          : "border border-white/10 bg-black/40 backdrop-blur",
      )}
      role="group"
      aria-label="Preview mode"
    >
      <ModeButton
        active={mode === "viewer"}
        onClick={() => setMode("viewer")}
        label="3D view"
        icon={<Rotate3d size={14} aria-hidden />}
      />
      <ModeButton
        active={mode === "ar"}
        onClick={() => setMode("ar")}
        label="Live try-on"
        icon={<ScanFace size={14} aria-hidden />}
      />
    </div>
  );

  const viewer = (
    <div
      role={parts ? "img" : undefined}
      aria-label={parts ? "Assembled watch" : undefined}
      className={cn(
        "relative w-full overflow-hidden rounded-2xl glass neon-border",
        mode === "ar"
          ? "aspect-[3/4] min-h-[min(55vh,520px)] max-h-[80vh] md:aspect-[16/10] md:min-h-0 md:max-h-none"
          : cn("aspect-[16/10]", className),
      )}
    >
      {mode === "viewer" ? (
        <SoftFailBoundary
          key={
            parts
              ? `parts-${parts.front}|${parts.back}|${parts.side}|${parts.strip}`
              : views
                ? `${views.front}|${views.right}|${views.back}|${views.left}`
                : "sample"
          }
          fallback={
            <div className="flex h-full items-center justify-center p-6 text-center text-xs text-white/60">
              These photos could not be shown. Upload them again.
            </div>
          }
        >
          <WatchScene
            views={views ?? undefined}
            parts={parts}
            onSide={handleSide}
            turn={turn}
            dragging={dragging}
            held={held}
          />
        </SoftFailBoundary>
      ) : (
        <WatchTryOn parts={parts} onClose={() => setMode("viewer")} modeToggle={modeToggle} />
      )}

      {/* Mode toggle only outside AR — WatchTryOn owns the unified chrome while live. */}
      {mode === "viewer" && views && !parts && (
        <div
          className="absolute inset-0 z-20 cursor-grab active:cursor-grabbing"
          onPointerDown={(event) => {
            dragging.current = true;
            held.current = true;
            dragStart.current = { x: event.clientX, turn: turn.current };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!dragging.current) return;
            turn.current = dragStart.current.turn + (event.clientX - dragStart.current.x) / 320;
          }}
          onPointerUp={() => {
            dragging.current = false;
          }}
          onPointerCancel={() => {
            dragging.current = false;
          }}
        />
      )}

      {mode === "viewer" && (
        <div
          className={cn(
            "absolute left-1/2 z-30 -translate-x-1/2",
            "top-[max(0.75rem,env(safe-area-inset-top))]",
          )}
        >
          {modeToggle}
        </div>
      )}

      {mode === "viewer" && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white/70 backdrop-blur">
          <Hand size={13} className="text-cyan" />{" "}
          {parts ? "Your watch. Drag to orbit." : views ? `${side}. Drag to turn.` : "Drag to rotate"}
        </div>
      )}
    </div>
  );

  if (!withGenerator) return viewer;

  return (
    <div className="space-y-4">
      {viewer}
      <ModelGenerator onParts={handleParts} />
    </div>
  );
}

function ModeButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        "inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-2 py-1.5 transition sm:min-h-0 sm:min-w-0 sm:px-3 sm:py-1.5",
        active ? "bg-white/15 text-white" : "text-white/50 hover:text-white/80",
      )}
    >
      {icon}
      {/* Labels from sm up — keeps the AR toolbar to one row on phones */}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
