import type { WatchDesign } from "@/components/tryme/watchDesign";

function png(canvas: HTMLCanvasElement | null) {
  if (!canvas) return null;
  try {
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

export function specFromDesign(design: WatchDesign, full = false, trained = false) {
  return {
    kind: design.kind,
    bezel: design.bezel,
    lugStyle: design.lugStyle,
    date: design.date,
    aspect: design.aspect,
    depth: design.depth,
    bandWidthFrac: design.strapFrac,
    metal: design.metal,
    dialColor: design.dialColor,
    bandColor: design.bandColor,
    centerColor: design.centerColor,
    crownColor: design.crownColor,
    claspColor: design.claspColor,
    clasp: design.clasp,
    leather: design.leather,
    bracelet: design.bracelet
      ? {
          columns: design.bracelet.columns,
          centerFrac: design.bracelet.centerFrac,
          pitch: design.bracelet.pitch,
          rails: design.bracelet.rails,
        }
      : null,
    dialImage: png(design.dial),
    casebackImage: png(design.caseback),
    claspImage: png(design.claspFace),
    accent: design.accent,
    full,
    trained,
  };
}

export async function requestBlenderWatch(design: WatchDesign, full = false, trained = false): Promise<string | null> {
  const res = await fetch("/api/blender-watch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(specFromDesign(design, full, trained)),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { url?: string };
  return typeof body.url === "string" ? body.url : null;
}
