"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { GlassCard } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { WatchParts } from "@/components/tryme/assembledWatch";
import { framePart } from "@/components/tryme/framePart";
import { isAcceptedWatchPhoto, normalizeWatchPhotoFile, WATCH_PHOTO_ACCEPT } from "@/components/tryme/watchImageFile";
import { WATCH_DEMOS } from "@/components/tryme/watchDemos";

type Status = "idle" | "error";

const ANGLES = [
  {
    id: "front",
    label: "Front",
    hint: "The dial only, flat to the camera",
  },
  {
    id: "back",
    label: "Back",
    hint: "The case back only, flat to the camera",
  },
  {
    id: "side",
    label: "Side",
    hint: "The edge of the case, showing how thick it is",
  },
  {
    id: "strip",
    label: "Strip",
    hint: "The band in the middle of the photo, laid flat",
  },
] as const;

type AngleId = (typeof ANGLES)[number]["id"];

const EMPTY_SLOTS: Record<AngleId, File | null> = {
  front: null,
  back: null,
  side: null,
  strip: null,
};

/** Front, back, side, and band. The photos are joined into one watch. No background cut. */
export function ModelGenerator({ onParts }: { onParts: (parts: WatchParts | null) => void }) {
  const [slots, setSlots] = useState<Record<AngleId, File | null>>(EMPTY_SLOTS);
  const [previews, setPreviews] = useState<Record<AngleId, string | null>>({
    front: null,
    back: null,
    side: null,
    strip: null,
  });
  const [cutting, setCutting] = useState<Record<AngleId, boolean>>({
    front: false,
    back: false,
    side: false,
    strip: false,
  });
  const [cutLabel, setCutLabel] = useState<Record<AngleId, string>>({
    front: "",
    back: "",
    side: "",
    strip: "",
  });
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [demoBusy, setDemoBusy] = useState(false);
  const cutToken = useRef<Record<AngleId, number>>({ front: 0, back: 0, side: 0, strip: 0 });
  const previewsRef = useRef(previews);
  previewsRef.current = previews;

  useEffect(() => {
    return () => {
      for (const url of Object.values(previewsRef.current)) {
        if (url) URL.revokeObjectURL(url);
      }
    };
  }, []);

  useEffect(() => {
    const ready = (id: AngleId) => Boolean(slots[id] && previews[id]);
    if (!ANGLES.some((angle) => ready(angle.id))) {
      onParts(null);
      return;
    }
    onParts({
      front: ready("front") ? previews.front : null,
      back: ready("back") ? previews.back : null,
      side: ready("side") ? previews.side : null,
      strip: ready("strip") ? previews.strip : null,
    });
  }, [slots, previews, onParts]);

  async function assignSlot(id: AngleId, file: File | null) {
    const token = ++cutToken.current[id];
    if (file && !isAcceptedWatchPhoto(file)) {
      setStatus("error");
      setMessage("Use a photo file (JPEG, PNG, WebP, AVIF, GIF, or BMP). HEIC works in Safari; elsewhere save as JPEG first.");
      return;
    }

    setSlots((prev) => ({ ...prev, [id]: null }));
    setPreviews((prev) => {
      if (prev[id]) URL.revokeObjectURL(prev[id]);
      return { ...prev, [id]: file ? URL.createObjectURL(file) : null };
    });
    setCutting((prev) => ({ ...prev, [id]: Boolean(file) }));
    setCutLabel((prev) => ({ ...prev, [id]: file ? "Adding this part" : "" }));
    if (status === "error") {
      setStatus("idle");
      setMessage("");
    }
    if (!file) return;

    try {
      const placed = await framePart(file);
      if (cutToken.current[id] !== token) return;
      setSlots((prev) => ({ ...prev, [id]: placed }));
      setPreviews((prev) => {
        if (prev[id]) URL.revokeObjectURL(prev[id]);
        return { ...prev, [id]: URL.createObjectURL(placed) };
      });
    } catch (err) {
      if (cutToken.current[id] !== token) return;
      console.error("[frame-part]", err instanceof Error ? err.message : err);
      try {
        const normalized = await normalizeWatchPhotoFile(file);
        if (cutToken.current[id] !== token) return;
        setSlots((prev) => ({ ...prev, [id]: normalized }));
        setPreviews((prev) => {
          if (prev[id]) URL.revokeObjectURL(prev[id]);
          return { ...prev, [id]: URL.createObjectURL(normalized) };
        });
      } catch {
        setSlots((prev) => ({ ...prev, [id]: file }));
      }
    } finally {
      if (cutToken.current[id] === token) setCutting((prev) => ({ ...prev, [id]: false }));
    }
  }

  async function loadDemoPack(packId: string) {
    const pack = WATCH_DEMOS.find((item) => item.id === packId);
    if (!pack) return;
    setDemoBusy(true);
    setMessage(pack.hint);
    try {
      for (const angle of ANGLES) {
        const res = await fetch(pack.slots[angle.id]);
        if (!res.ok) throw new Error(`Missing demo asset: ${angle.id}`);
        const blob = await res.blob();
        const file = new File([blob], `${pack.id}-${angle.id}.webp`, {
          type: blob.type || "image/webp",
        });
        await assignSlot(angle.id, file);
      }
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Could not load the demo pack.");
    } finally {
      setDemoBusy(false);
    }
  }

  const readyCount = ANGLES.filter((angle) => slots[angle.id]).length;
  const anyCutting = ANGLES.some((angle) => cutting[angle.id]);

  return (
    <GlassCard className="p-5">
      <p className="text-sm font-medium text-white/90">
        <Sparkles size={14} className="mr-1.5 inline text-cyan" />
        Build the watch from its parts
      </p>
      <p className="mt-1 text-xs text-white/50">
        Add the front, the back, the side, and the band. The case is built from the shape in the photos, and the dial sits under the glass. A white sheet or black studio backdrop behind the part is left out. The part itself stays.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {WATCH_DEMOS.map((pack) => (
          <button
            key={pack.id}
            type="button"
            disabled={demoBusy || anyCutting}
            onClick={() => void loadDemoPack(pack.id)}
            className="rounded-none border border-white/20 bg-white/5 px-3 py-1.5 text-[11px] text-white/80 transition hover:border-cyan/50 hover:text-white disabled:opacity-40"
          >
            {demoBusy ? "Loading demo..." : `Load demo: ${pack.label}`}
          </button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {ANGLES.map((angle) => {
          const preview = previews[angle.id];
          const filled = Boolean(slots[angle.id]);
          const busySlot = cutting[angle.id];
          return (
            <div key={angle.id} className="relative">
              <label
                title={angle.hint}
                className={cn(
                  "flex min-h-40 cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white/5 transition",
                  filled ? "border-cyan/50" : "border-white/15 hover:border-white/40",
                  busySlot && "pointer-events-none opacity-60",
                )}
              >
                <span className="px-2.5 pt-2 text-[11px] font-medium tracking-wide text-white/80 uppercase">
                  {angle.label}
                </span>
                {preview ? (
                  <span
                    className="relative mt-2 block h-28 w-full"
                    style={{
                      backgroundColor: "rgba(0,0,0,0.35)",
                      backgroundImage:
                        "linear-gradient(45deg, rgba(255,255,255,0.14) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.14) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.14) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.14) 75%)",
                      backgroundSize: "14px 14px",
                      backgroundPosition: "0 0, 0 7px, 7px -7px, -7px 0",
                    }}
                  >
                    {/* Blob previews are local object URLs, so a plain img is the right tag. */}
                    <img src={preview} alt="" className="h-full w-full object-contain" />
                    {busySlot && (
                      <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/55 px-2 text-center text-[11px] text-white">
                        <Loader2 size={14} className="animate-spin text-cyan" aria-hidden />
                        {cutLabel[angle.id]}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="flex flex-1 flex-col items-center justify-center gap-2 px-2 py-4 text-center">
                    <ImagePlus size={16} className="text-cyan" aria-hidden />
                    <span className="text-[11px] leading-snug text-white/45">{angle.hint}</span>
                  </span>
                )}
                <input
                  type="file"
                  accept={WATCH_PHOTO_ACCEPT}
                  className="sr-only"
                  disabled={busySlot}
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    event.target.value = "";
                    assignSlot(angle.id, file);
                  }}
                />
              </label>
              {filled && !busySlot && (
                <button
                  type="button"
                  onClick={() => assignSlot(angle.id, null)}
                  aria-label={`Remove ${angle.label} photo`}
                  title={`Remove ${angle.label} photo`}
                  className="absolute top-1.5 right-1.5 rounded-sm border border-white/15 bg-black/70 p-1.5 text-white/80 transition hover:text-white"
                >
                  <X size={12} aria-hidden />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-[11px] text-white/40">
        {readyCount === 4
          ? "The parts are joined in the viewer. Drag to turn."
          : readyCount === 1
            ? "1 of 4 parts"
            : `${readyCount} of 4 parts`}
      </p>

      {message ? (
        <p className={cn("mt-3 text-xs", status === "error" ? "text-magenta" : "text-white/50")}>{message}</p>
      ) : null}
    </GlassCard>
  );
}
