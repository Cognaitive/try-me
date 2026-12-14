import { CASE_SIDE, GOLD_MESH, SQUARE_MESH_PROFILE, checkParts, isOrangeSteelDiver, partSheet, type PartCheck, type PartRead } from "@/components/tryme/watchPhases";
import { bezelTextureIsCompleteCircle, peelContactShadow } from "@/lib/trymeVisualMatch";

export type WatchKind = "round" | "square" | "oval" | "chrono";
export type BezelStyle = "fluted" | "smooth";
/**
 * tang: pin buckle, straps only. The pin passes through a hole.
 * deployant: folding clasp, or a single deployant. One cover plate, links into both ends. Open, a single deployant also shows a pin buckle. Closed, both look like one plate.
 * butterfly: double deployant. Two short wings and side buttons, hidden under the bracelet.
 * safety: folding clasp plus a second latch. Mesh folds into the plate.
 * hook: sliding buckle. A clamp locks onto mesh. It does not fold.
 * A trifold adds an outer plate and a safety catch over the fold. Closed, that cover is read as a deployant until the extra flap is visible.
 */
export type ClaspKind = "tang" | "deployant" | "butterfly" | "safety" | "hook";

export type BraceletBuild = {
  columns: 1 | 3 | 5;
  /** Width of the center row divided by the whole bracelet. */
  centerFrac: number;
  /** Link length divided by the bracelet width. Set when the photo shows long links. */
  pitch?: number;
  /**
   * Steel, rose gold, steel, rose gold, steel. The rose links sit between the steel links.
   * A gold bar down the middle is a different bracelet.
   */
  rails?: boolean;
};

export type CrownStyle = "fluted" | "plain" | "cabochon" | "guarded";
export type LugStyle = "tapered" | "center" | "straight" | "hooded" | "integrated";

export type WatchDesign = {
  kind: WatchKind;
  bezel: BezelStyle;
  /** Inner-to-outer bezel radius ratio measured from the front photo. */
  bezelFrac: number;
  accent: string | null;
  /** True when the accent forms a wide stepped bezel ring rather than a thin wire lip. */
  accentWide: boolean;
  cabochon: boolean;
  crownStyle: CrownStyle;
  lugStyle: LugStyle;
  metal: string;
  depth: number;
  dial: HTMLCanvasElement | null;
  /** Dark painted dive-bezel insert cropped from the front photo. */
  bezelFace: HTMLCanvasElement | null;
  /** Front photo has a dark dive-bezel ring around an inner dial. */
  diveBezel: boolean;
  caseback: HTMLCanvasElement | null;
  /** Alligator or leather patch taken from the photos, used when Strip is empty. */
  strap: HTMLCanvasElement | null;
  leather: string | null;
  innerLeather: string | null;
  /** Case height divided by case width. 1 is a circle. */
  aspect: number;
  /**
   * Front outline of the case, x and y from -1 to 1 across the case width.
   * Set when the head is not a circle, a square, or an oval.
   */
  outline: number[] | null;
  ovalStones: 0 | 4 | 6;
  ovalDialRx: number;
  ovalDialRy: number;
  /** Ground color of the dial, taken from the face, not the photo pasted on. */
  dialColor: string;
  /** Radial lines on the dial, read from the face. */
  sunburst: boolean;
  /** A date window was found on the dial. */
  date: boolean;
  /** Link rows read from the bracelet photo. Null when the band is leather or plain metal. */
  bracelet: BraceletBuild | null;
  /** Polished case, taken from the side or the bezel ring. */
  caseColor: string;
  /** Outer links or the mesh. */
  bandColor: string;
  /** Center row. Same as the band when the bracelet is one metal. */
  centerColor: string;
  crownColor: string;
  /** The lock plate, sampled from the middle of the strip. */
  claspColor: string;
  clasp: ClaspKind;
  /** Twin side release push-buttons detected on the clasp. */
  claspPushers: boolean;
  /** The clasp as it appears in the back or strip photo. */
  claspFace: HTMLCanvasElement | null;
  /** Crown end from the photo, when the cap and its mark are visible. */
  crownFace: HTMLCanvasElement | null;
  /** The back slot is a dial photo, so the case back and the lock stay plain metal. */
  backIsDial: boolean;
  /** Diagnostic: front-role photo contains repeated bracelet seams where the dial should be. */
  dialSourceRejected: boolean;
  /** Square head with chronograph subdials or side pushers. Built as square, not round chrono. */
  squareChrono: boolean;
  /** Leather width divided by the case width. 0 keeps the kind default. */
  strapFrac: number;
  /** Phase 2. One line per part, taken from the photos. */
  parts: PartRead[];
  /** Phase 4. One tester per part. A part is approved only when its own design and join checks pass. */
  checks: PartCheck[];
  /** How much of the case front is dial glass vs solid metal, read from the photo. */
  dialWindow: "full" | "slot-vertical" | "slot-horizontal";
  /** Case metal and band metal were sampled separately and differ in the photo. */
  caseBandSplit: boolean;
  /** Steel case with black ceramic centre links and BERING globe back (e.g. 18539). */
  beringGlobeCaseback: boolean;
  /** Warm gold Milanese dress watch (BOSS-class): shared border, joint, and caseback profile. */
  meshDressGold: boolean;
  /** Rose-steel link bracelet: use modeled engraved caseback, not a blank metal cap. */
  modeledDressCaseback: boolean;
};

export function isWarmGoldMeshDress(design: WatchDesign) {
  return Boolean(
    design.meshDressGold ||
    (!design.bracelet && !design.leather && !design.squareChrono && warmColorHex(design.metal) && warmColorHex(design.bandColor)),
  );
}

/** Bronze square chrono with a dark strap: 3D built dial from read colors, no photo texture. */
export function isAlexandreChristieSquareChronograph(design: WatchDesign) {
  if (!design.squareChrono || design.kind !== "square" || design.bracelet || design.meshDressGold) return false;
  const caseHex = design.caseColor || design.metal;
  const caseParts = rgb(caseHex);
  if (!caseParts) return false;
  const caseLuma = (caseParts[0] + caseParts[1] + caseParts[2]) / 3;
  const bronzeCase = warmColorHex(caseHex) || (caseLuma > 52 && caseLuma < 175 && caseParts[0] >= caseParts[2]);
  if (!bronzeCase) return false;
  const strapHex = design.leather || design.bandColor || design.centerColor;
  const band = Number.parseInt(strapHex.replace("#", ""), 16);
  if (!Number.isFinite(band)) return false;
  const bandLuma = (((band >> 16) & 255) + ((band >> 8) & 255) + (band & 255)) / 3;
  return bandLuma < 108;
}

export type DialWindow = WatchDesign["dialWindow"];

/** Two-tone dress bracelet: silver rails with a warm gold centre (Tissot Bellissima class). */
export function isTwoToneDressBracelet(design: WatchDesign) {
  const cols = design.bracelet?.columns;
  if (design.kind !== "round" || !design.bracelet || design.leather || design.beringGlobeCaseback) return false;
  if (cols !== 3 && cols !== 5) return false;
  const roseCentre = warmColorHex(design.centerColor) && !warmColorHex(design.bandColor);
  const silverRails =
    warmColorHex(design.centerColor) && hexLuma(design.bandColor) > hexLuma(design.centerColor) + 10;
  return roseCentre || (cols === 5 && silverRails);
}

/** Round fluted steel dress watches with a 3- or 5-link bracelet (Tissot Ballade / Jubilee class). */
export function isFlutedSteelDress(design: WatchDesign) {
  const cols = design.bracelet?.columns;
  return (
    design.kind === "round" &&
    design.bezel === "fluted" &&
    Boolean(design.bracelet) &&
    (cols === 3 || cols === 5) &&
    design.lugStyle === "tapered" &&
    !design.leather &&
    !warmColorHex(design.caseColor) &&
    !warmColorHex(design.bandColor)
  );
}

/** Steel dress chronograph on leather (e.g. Tissot Couturier). May still read as kind "round" in the photo pass. */
export function isRoundLeatherChrono(design: WatchDesign) {
  if (!design.leather || design.bracelet || design.squareChrono) return false;
  if (design.kind === "chrono") return true;
  return (
    design.kind === "round" &&
    design.bezel === "smooth" &&
    design.lugStyle !== "integrated"
  );
}

/**
 * Three watches so far.
 * Square: flat case, crown and side button, band nearly as wide as the case, no separate lugs.
 * Round fluted: ridged bezel is the case edge, steel crown, bracelet leaves from inside the case.
 * Round smooth: polished case, a warm ring around the dial, crown with a pale center, two-tone bracelet on the same joint.
 * Chronograph: round steel case, crown plus two pushers, leather strap leaving the case. The dial and caseback are the round faces, not the whole photo.
 * Oval: polished case, large oval dial with a slim bezel, tiny crown, five-row bracelet leaving from the tips.
 * Slim colored round: polished case in the photo's own color, a warm ring around the dial, mesh band leaving the case.
 */
export const WATCH_JOIN = {
  round: { bandWidth: 0.7, bandRoot: 0.68 },
  square: { bandWidth: 0.98, bandRoot: 0.66 },
  oval: { bandWidth: 0.68, bandRoot: 0.72 },
  chrono: { bandWidth: 0.68, bandRoot: 0.4 },
} as const;

const SAMPLE = 240;

export function emptyDesign(): WatchDesign {
  return {
    kind: "round",
    bezel: "fluted",
    bezelFrac: 0.8,
    accent: null,
    accentWide: false,
    cabochon: false,
    crownStyle: "fluted",
    lugStyle: "tapered",
    metal: "#c5c9cf",
    depth: 1,
    dial: null,
    bezelFace: null,
    diveBezel: false,
    caseback: null,
    strap: null,
    leather: null,
    innerLeather: null,
    aspect: 1,
    outline: null,
    ovalStones: 0,
    ovalDialRx: 0.66,
    ovalDialRy: 0.58,
    dialColor: "#d7e4ea",
    sunburst: false,
    date: false,
    bracelet: null,
    caseColor: "#c5c9cf",
    bandColor: "#c5c9cf",
    centerColor: "#c5c9cf",
    crownColor: "#c5c9cf",
    claspColor: "#c5c9cf",
    clasp: "deployant",
    claspPushers: false,
    claspFace: null,
    crownFace: null,
    backIsDial: false,
    dialSourceRejected: false,
    squareChrono: false,
    strapFrac: 0,
    parts: [],
    checks: [],
    dialWindow: "full",
    caseBandSplit: false,
    meshDressGold: false,
    beringGlobeCaseback: false,
    modeledDressCaseback: false,
  };
}

export function usesModeledTwoToneCaseback(design: WatchDesign) {
  return Boolean(design.modeledDressCaseback || isTwoToneDressBracelet(design));
}

/** Grey rim + engraved centre (Tissot Ballade / Bellissima class). */
/** Blue dial, gold centre links, steel case and rails (e.g. 25200198). Not the integrated Iconic hood. */
export function isCalvinKleinCasualTwoTone(design: WatchDesign) {
  if (design.kind !== "round" || design.lugStyle === "integrated" || design.leather) return false;
  if (!design.bracelet || design.bracelet.columns !== 3) return false;
  return (
    warmColorHex(design.centerColor) &&
    !warmColorHex(design.bandColor) &&
    !warmColorHex(design.caseColor) &&
    blueDialHex(design.dialColor)
  );
}

/** Gold script cover on a steel three-link bracelet (Iconic integrated or 25200198 casual). */
export function usesCalvinKleinGoldClasp(design: WatchDesign) {
  if (design.kind !== "round" || design.leather || design.claspFace) return false;
  if (!design.bracelet || design.bracelet.columns !== 3) return false;
  if (design.clasp !== "deployant") return false;
  return (
    warmColorHex(design.centerColor) &&
    warmColorHex(design.claspColor) &&
    !warmColorHex(design.bandColor) &&
    blueDialHex(design.dialColor)
  );
}

function blueDialHex(hex: string) {
  const parts = rgb(hex);
  if (!parts) return false;
  const [r, g, b] = parts;
  return b > r + 16 && b > g + 10 && b > 72 && r < 120;
}

export function greyDressCasebackWatch(design: WatchDesign) {
  if (design.kind !== "round" || design.leather || design.beringGlobeCaseback) return false;
  return Boolean(
    usesModeledTwoToneCaseback(design) ||
      isFlutedSteelDress(design) ||
      (design.bracelet && design.caseback),
  );
}

/** Integrated steel + black ceramic 3-link bracelet with the polar globe caseback. */
export function isBeringCeramicBracelet(design: WatchDesign) {
  return Boolean(
    design.beringGlobeCaseback ||
      (design.bracelet?.columns === 3 &&
        !design.leather &&
        hexLuma(design.centerColor) < 100 &&
        hexLuma(design.bandColor) > hexLuma(design.centerColor) + 20 &&
        hexLuma(design.bandColor) < 220 &&
        !warmColorHex(design.bandColor) &&
        !warmColorHex(design.centerColor)),
  );
}

export async function readWatchDesign(
  frontUrl: string | null,
  backUrl: string | null,
  sideUrl: string | null,
  stripUrl: string | null = null,
): Promise<WatchDesign> {
  const design = emptyDesign();
  const uniqueUrls = [...new Set([frontUrl, backUrl, sideUrl, stripUrl].filter((u): u is string => Boolean(u)))];
  const loaded = new Map<string, HTMLImageElement>();
  await Promise.all(
    uniqueUrls.map(async (url) => {
      loaded.set(url, await loadImage(url));
    }),
  );
  const rawFront = frontUrl ? loaded.get(frontUrl) ?? null : null;
  const rawBack = backUrl ? loaded.get(backUrl) ?? null : null;
  const side = sideUrl ? loaded.get(sideUrl) ?? null : null;
  const rawStrip = stripUrl ? loaded.get(stripUrl) ?? null : null;
  const front = rawFront ? uprightWatch(rawFront, false) : null;
  let frontHasDial = false;
  let frontIsClearlyBack = false;
  let frontHasBandPattern = false;
  let sideIsLoopView = false;
  let sideLooksLikeCaseback = false;
  const back = rawBack;
  const strip =
    rawStrip && (() => {
      const s = sampleImage(rawStrip);
      return hasCleanBackdrop(s.data, s.width, s.height);
    })()
      ? uprightWatch(rawStrip, true)
      : rawStrip;

  if (side) {
    const read = sampleImage(side);
    const loopClasp = Boolean(analyzeLoopClasp(read.data, read.width, read.height, false, false));
    const openLoop = hasOpenBraceletLoop(read.data, read.width, read.height);
    const sideBox = foregroundBox(read.data, read.width, read.height);
    const sideCircle = caseCircle(read.data, read.width, read.height);
    const sideShowsFace = showsWatchFace(read.data, read.width, read.height) ||
      subdialCount(read.data, read.width, read.height, sideCircle) >= 2 ||
      hasSidePushers(read.data, read.width, read.height, sideCircle);
    sideLooksLikeCaseback = !sideShowsFace && sideCircle.kind !== "square" && sideCircle.radius > Math.min(read.width, read.height) * 0.18 &&
      Boolean(engravedCaseback(side) || caseBackRect(read.data, read.width, read.height));
    sideIsLoopView = loopClasp || openLoop || sideLooksLikeCaseback;
    console.info("WATCH_SIDE_ROLE", JSON.stringify({ loopClasp, openLoop, caseBackEvidence: sideLooksLikeCaseback, box: sideBox ? [sideBox.w, sideBox.h] : null }));
    if (!sideIsLoopView) {
      const edge = photoSpread(read.data, read.width, read.height) >= 2;
      if (edge) design.metal = metalColor(read.data, read.width, read.height);
      design.depth = sideDepth(read.data, read.width, read.height);
      if (edge) design.cabochon = hasCabochon(read.data, read.width, read.height);
    }
  }

  if (front) {
    const read = sampleImage(front);
    const peeled = dropBackdrop(read.data, read.width, read.height);
    const measured = resolveFrontCircle(read.data, read.width, read.height);
    const caseShape = caseCircle(peeled, read.width, read.height);
    const squareHead = caseShape.radius > Math.min(read.width, read.height) * 0.16 &&
      (caseShape.kind === "square" || squareCorners(peeled, read.width, read.height, caseShape));
    // A wide strap makes the outer silhouette square. The case stays the measured head:
    // a round diver stays round, a square case stays square.
    const roundHead = measured.kind === "round" || measured.kind === "chrono" || measured.kind === "oval";
    let circle = squareHead && !roundHead ? { ...caseShape, kind: "square" as const } : measured;
    // A circle measured on the dial is the face, not the case. Metal in the
    // four corners keeps a square case square. A round head has empty corners.
    const squareMetal = squareCaseMetal(peeled, read.width, read.height, caseShape);
    const innerRoundHead = findCircularWatchHead(read.data, read.width, read.height);
    if (circle.kind !== "square" && squareMetal) {
      const dressRound =
        roundHead &&
        innerRoundHead &&
        innerRoundHead.radius > 10 &&
        !hasSidePushers(read.data, read.width, read.height, caseShape) &&
        subdialCount(read.data, read.width, read.height, caseShape) < 3;
      if (!dressRound) circle = { ...caseShape, kind: "square" as const };
    }
    if (circle.kind === "square" && !squareMetal) {
      const disk = circularDialInside(read.data, read.width, read.height);
      if (disk) circle = disk;
    }
    // Gold mesh fills the photo corners, so the bounding box looks square. A
    // round head with no pushers is still a round watch, not a square chrono.
    if (
      circle.kind === "square" &&
      !hasSidePushers(read.data, read.width, read.height, caseShape) &&
      subdialCount(read.data, read.width, read.height, caseShape) < 2
    ) {
      const goldHead = innerRoundHead ?? findCircularWatchHead(read.data, read.width, read.height);
      if (goldHead && goldHead.radius > 8) circle = goldHead;
    }
    const hasCalendar = hasDateWindow(read.data, read.width, read.height, circle);
    const frontSubs = subdialCount(read.data, read.width, read.height, circle);
    const frontPushers = hasSidePushers(read.data, read.width, read.height, circle);
    const squareChronograph =
      circle.kind === "square" && frontSubs >= 2 && frontPushers;
    design.squareChrono = squareChronograph;
    frontHasDial = showsWatchFace(read.data, read.width, read.height) || hasCalendar || squareChronograph || solidDialDisk(read.data, read.width, read.height, circle);
    frontHasBandPattern = hasRepeatedBandSeams(read.data, read.width, read.height, circle);
    design.dialSourceRejected = !frontHasDial && frontHasBandPattern;
    frontIsClearlyBack = !frontHasDial && (frontHasBandPattern || (
      Boolean(analyzeLoopClasp(read.data, read.width, read.height, false, false)) || bareCaseback(front)
    ));
    console.info("WATCH_FRONT_ROLE", JSON.stringify({ kind: circle.kind, face: frontHasDial, calendar: hasCalendar, subdials: subdialCount(read.data, read.width, read.height, circle), sidePushers: hasSidePushers(read.data, read.width, read.height, circle), bandSeams: frontHasBandPattern, rejected: design.dialSourceRejected }));
    if (design.dialSourceRejected) console.warn("WATCH_DIAL_SOURCE_REJECTED", "front image has repeated bracelet seams, not dial detail");
    design.kind = circle.kind;
    design.dialColor = faceColor(read.data, read.width, read.height, circle);
    if (circle.kind === "chrono" && circle.radius > 4) {
      design.bezel = "smooth";
      const finish = readFinish(read.data, read.width, read.height, circle);
      const opening = caseOpening(read.data, read.width, read.height);
      design.bezelFrac = opening ? Math.min(0.93, Math.max(0.86, opening.bezel)) : 0.9;
      if (opening && opening.strap > 0.5 && opening.strap < 0.88) design.strapFrac = opening.strap;
      design.accent = finish.accent;
      design.accentWide = finish.accentWide;
      design.lugStyle = "tapered";
      if (design.depth < 1.05) design.depth = 1.08;
      design.leather = outsideLeatherHex(read.data, read.width, read.height, circle);
      const face = whiteDialCircle(read.data, read.width, read.height) ?? circle;
      const dialFrac = face === circle ? Math.min(0.84, Math.max(0.7, design.bezelFrac - 0.04)) : 1;
      const chronoFace =
        darkDialCircle(read.data, read.width, read.height) ??
        whiteDialCircle(read.data, read.width, read.height, 120, 0.55, "full") ??
        face;
      const chronoFrac = chronoFace !== face && chronoFace !== circle ? 0.98 : dialFrac;
      design.dial = chronoFace === circle
        ? cropCircle(front, read.width, read.height, face, dialFrac)
        : chronoFace === face
          ? cropCircle(front, read.width, read.height, face, dialFrac)
          : cropCircle(front, read.width, read.height, chronoFace, chronoFrac);
      if (design.dial) design.dial = centerDialCanvas(design.dial);
      design.sunburst = false;
      design.date = hasDateWindow(read.data, read.width, read.height, circle);
    }
    if (circle.kind === "square" && circle.radius > 4) {
      design.bezel = "smooth";
      design.lugStyle = "straight";
      const faceAspect = squareCaseAspect(read.data, read.width, read.height, circle);
      design.aspect = Math.min(1.55, Math.max(0.9, faceAspect));
      const dialRect = squareDialBounds(read.data, read.width, read.height, circle);
      const dialW = dialRect.right - dialRect.left;
      const dialH = dialRect.bottom - dialRect.top;
      const dialR = Math.min(dialW, dialH) / 2;
      if (dialR > circle.radius * 0.3 && dialR < circle.radius * 0.86) {
        design.bezelFrac = dialR / circle.radius;
        design.dial = cropCircle(
          front,
          read.width,
          read.height,
          {
            kind: "round",
            cx: (dialRect.left + dialRect.right) / 2,
            cy: (dialRect.top + dialRect.bottom) / 2,
            radius: dialR,
            ry: dialR,
          },
          0.98,
        );
      } else {
        design.bezelFrac = 0.9;
        design.dial = cropRect(front, read.width, read.height, dialRect);
      }
      design.sunburst = false;
      design.date = hasDateWindow(read.data, read.width, read.height, circle);
      if (design.dial) {
        design.dial = centerDialCanvas(design.dial);
        design.dialSourceRejected = false;
      }
    }
    if (circle.kind === "round" && circle.radius > 4) {
      const finish = readFinish(read.data, read.width, read.height, circle);
      design.bezel = finish.bezel;
      design.accent = finish.accent;
      design.accentWide = finish.accentWide;
      const diveFrac = darkDiveBezelInnerFrac(read.data, read.width, read.height, circle);
      const borderFrac = diveFrac ?? measureBezelBorder(read.data, read.width, read.height, circle, finish.bezel, Boolean(finish.accent), finish.accentWide);
      design.lugStyle = detectLugStyle(read.data, read.width, read.height, circle);
      if (diveFrac) {
        design.lugStyle = "tapered";
        design.diveBezel = true;
      }
      // A fluted rim is a separate bezel. End links that meet the case are not an integrated lug, and they must not wipe the teeth.
      if (finish.bezel === "fluted" && design.lugStyle === "integrated") design.lugStyle = "tapered";
      let dialFrac = borderFrac;
      if (design.lugStyle === "integrated") {
        const face = blueFace(read.data, read.width, read.height);
        if (face && face.radius > 8) dialFrac = Math.min(0.92, Math.max(0.8, face.radius / Math.max(1, circle.radius)));
        design.bezel = "smooth";
        // A wide false ring goes. A thin warm lip on the dial stays: that is the gold wire in the photo.
        if (design.accentWide || !design.accent) {
          design.accent = null;
          design.accentWide = false;
        }
      }
      const coolShell =
        coolTintCaseHex(read.data, read.width, read.height, circle) ?? (tintedBlueHex(design.caseColor) ? design.caseColor : null);
      if (coolShell) {
        design.accent = null;
        design.accentWide = false;
        design.caseColor = coolShell;
        design.crownColor = coolShell;
      } else if (!design.accent) {
        const lip = goldLip(read.data, read.width, read.height, circle);
        if (lip) {
          design.accent = lip;
          design.accentWide = false;
        }
      }
      design.bezelFrac = dialFrac;
      const cropPad = dialFrac >= 0.86 ? 0.99 : 0.985;
      const painted = saturatedFace(read.data, read.width, read.height, circle);
      const faceCrop = !diveFrac && painted && painted.radius < circle.radius * dialFrac * 0.85 && painted.radius > circle.radius * 0.28 ? painted : null;
      if (faceCrop) design.bezelFrac = Math.min(0.9, Math.max(0.62, faceCrop.radius / Math.max(1, circle.radius)));
      design.dial = faceCrop
        ? cropCircle(front, read.width, read.height, faceCrop, 0.98)
        : cropCircle(front, read.width, read.height, circle, (diveFrac ?? dialFrac) * (diveFrac ? 1 : cropPad));
      if (diveFrac) {
        design.bezelFrac = diveFrac;
        design.dialColor = faceColor(read.data, read.width, read.height, {
          ...circle,
          radius: circle.radius * diveFrac * 0.9,
          ry: circle.ry * diveFrac * 0.9,
        });
        design.dial = cropDiveDial(front, read.width, read.height, circle, diveFrac, design.dialColor);
        design.bezelFace = cropRing(front, read.width, read.height, circle, diveFrac, 0.97);
      }
      design.sunburst = hasSunburst(read.data, read.width, read.height, circle);
      design.date = hasDateWindow(read.data, read.width, read.height, circle);
    }
    if (circle.kind === "oval" && circle.radius > 4) {
      design.bezel = "smooth";
      const dial = findOvalDial(read.data, read.width, read.height, circle);
      const span = dial.radius / Math.max(1, circle.radius);
      const bounds = ovalDialBounds(read.data, read.width, read.height, circle);
      const validDial = span > 0.25 && span < 0.88 && dial.ry > dial.radius * 1.15;
      design.aspect = validDial
        ? Math.min(1.62, Math.max(1.32, (dial.ry * 1.18) / Math.max(1, dial.radius * 1.32)))
        : Math.min(1.65, Math.max(1.22, circle.ry / Math.max(1, circle.radius)));
      design.ovalDialRx = validDial ? 0.65 : bounds.rx;
      design.ovalDialRy = validDial ? 0.72 : bounds.ry;
      design.ovalStones = detectOvalStones(read.data, read.width, read.height, validDial ? { ...dial, radius: dial.radius * 1.38, ry: dial.ry * 1.24 } : circle, { rx: design.ovalDialRx, ry: design.ovalDialRy });
      design.dial = validDial
        ? cropEllipse(front, read.width, read.height, dial, 0.98, 0.98)
        : cropEllipse(front, read.width, read.height, circle, bounds.rx, bounds.ry);
      design.sunburst = false;
      design.date = false;
    }
  }

  // A front slot can accidentally contain an open bracelet/back view. Never
  // paste that entire steel assembly into the dial. A solid light face is this
  // photo's dial (`solidDialDisk`), not a reason to drop it or borrow another watch's face.
  if (front && frontIsClearlyBack) design.dial = null;

  const steelLinks = Boolean(front && polishedLinkBand(front));
  if (!design.leather && !steelLinks && !(front && twoToneLinkBand(front))) {
    for (const photo of [front, ...(sideIsLoopView ? [] : [side]), strip, back]) {
      if (!photo || twoToneLinkBand(photo)) continue;
      const read = sampleImage(photo);
      const tone = leatherBandHex(read.data, read.width, read.height);
      if (!tone) continue;
      design.leather = tone;
      break;
    }
  }
  if (!design.leather && !steelLinks && !(front && twoToneLinkBand(front))) {
    // Only pre-empt readBracelet for dark matte leather when pin-buckle hardware confirms it,
    // and reject warm brown/gold metal reflections (like BOSS Gold mesh).
    const hasPinBuckle = Boolean((back && openPinBuckle(back)) || (front && openPinBuckle(front)));
    if (hasPinBuckle) {
      const matte = detectMatteStrap(front, back, strip);
      if (matte) {
        design.leather = matte;
      } else if (front) {
        const frontRead = sampleImage(front);
        const frontCircle = resolveFrontCircle(frontRead.data, frontRead.width, frontRead.height);
        const sideHide = outsideLeatherHex(frontRead.data, frontRead.width, frontRead.height, frontCircle);
        const sideRgb = sideHide ? rgb(sideHide) : null;
        const sideLuma = sideRgb ? (sideRgb[0] + sideRgb[1] + sideRgb[2]) / 3 : 255;
        const sideSpread = sideRgb ? Math.max(...sideRgb) - Math.min(...sideRgb) : 99;
        if (sideHide && sideLuma < 66 && sideSpread < 26) design.leather = sideHide;
      }
    }
  }
  if (design.leather && !design.innerLeather) {
    for (const photo of [back, side, strip, front]) {
      if (!photo) continue;
      const read = sampleImage(photo);
      const lining = innerLeatherHex(read.data, read.width, read.height);
      if (!lining) continue;
      design.innerLeather = lining;
      break;
    }
  }
  console.info("LEATHER", design.leather);
  if (!design.leather) {
    let fromStrip: BraceletBuild | null = null;
    let stripClean = false;
    let stripHasHead = false;
    if (strip) {
      const read = sampleImage(strip);
      stripClean = hasCleanBackdrop(read.data, read.width, read.height);
      stripHasHead = hasWatchHeadInStrip(read.data, read.width, read.height);
      if (stripClean && !stripHasHead) {
        const tight = sampleContent(strip);
        const bandData = dropBackdrop(withoutCase(tight.data, tight.width, tight.height), tight.width, tight.height);
        fromStrip = readBracelet(bandData, tight.width, tight.height);
      }
    }
    let fromBack: BraceletBuild | null = null;
    if (back && (!fromStrip || fromStrip.columns < 3) && !frontMeshBand(front) && !bareCaseback(back)) {
      const read = sampleImage(back);
      const bandData = dropBackdrop(withoutCase(read.data, read.width, read.height), read.width, read.height);
      fromBack = readBracelet(bandData, read.width, read.height);
    }
    let fromSideLoop: BraceletBuild | null = null;
    if (side && sideIsLoopView) {
      const read = sampleImage(side);
      const bandData = dropBackdrop(withoutCase(read.data, read.width, read.height), read.width, read.height);
      fromSideLoop = readBracelet(bandData, read.width, read.height);
    }
    let fromFront: BraceletBuild | null = null;
    if (front) {
      const read = sampleImage(front);
      const circle = resolveFrontCircle(read.data, read.width, read.height);
      const dial = blueFace(read.data, read.width, read.height);
      const frontClean = dropBackdrop(read.data, read.width, read.height);
      const face = dial && dial.radius > 8 ? dial : circle;
      const band = underCase(frontClean, read.width, read.height, face);
      if (band) fromFront = readBracelet(band.data, band.width, band.height, true);
      if (!fromFront || fromFront.columns < 3) {
        const sharp = sampleFrontBand(front, read, frontClean, face);
        const sharpBox = sharp ? foregroundBox(sharp.data, sharp.width, sharp.height) : null;
        if (sharp && sharpBox && steelBand(sharp.data, sharp.width, sharp.height, sharpBox)) {
          const again = readBracelet(sharp.data, sharp.width, sharp.height, true);
          if (again && again.columns === 5 && !again.rails) fromFront = again;
        }
      }
    }
    if (design.kind === "square" && !fromFront) fromBack = null;
    if (front && fullWidthDarkBand(front)) {
      fromFront = null;
      fromBack = null;
    }
    const frontBand = fromFront && (fromFront.columns === 3 && fromFront.centerFrac >= 0.32 || !fromBack || fromBack.columns < 3) ? fromFront : null;
    const agreed = [fromStrip, fromSideLoop, fromBack, frontBand].filter((item): item is BraceletBuild => Boolean(item));
    const wide = agreed.filter((item) => item.columns >= 3).sort((a, b) => b.columns - a.columns)[0];
    const ceramicBand = agreed.find((item) => item.columns === 3 && item.centerFrac >= 0.55);
    const railBand = [fromStrip, fromSideLoop, fromBack, fromFront].find((item) => item?.rails) ?? null;
    const fiveBand = agreed.find((item) => item.columns === 5 && !item.rails);
    const goldCenter = agreed.find((item) => item.columns === 3 && item.centerFrac >= 0.32 && item.centerFrac <= 0.48);
    const single = agreed.filter((item) => item.columns === 1);
    const found = (fromStrip?.columns === 5 ? fromStrip : null) ?? ceramicBand ?? railBand ?? fiveBand ?? goldCenter ?? wide ?? (single.length >= 2 ? single[0] : single[0] ?? null);
    console.info("BAND", JSON.stringify({ front: fromFront, strip: fromStrip, sideLoop: fromSideLoop, back: fromBack, found }));
    if (found) design.bracelet = found;
    if (!design.bracelet && front && twoToneLinkBand(front)) {
      design.leather = null;
      design.innerLeather = null;
      design.bracelet = { columns: 3, centerFrac: 0.36, pitch: 0.22 };
    }
    if (!steelLinks && (!design.bracelet || design.bracelet.columns === 1)) {
      const matte = detectMatteStrap(front, back, strip);
      if (matte) {
        design.leather = matte;
        design.bracelet = null;
      }
    }
  }
  if (design.leather && design.lugStyle === "hooded") design.lugStyle = "tapered";
  if (!design.bracelet && !design.leather && design.kind === "round") {
    const meshSoon = Boolean(front && (frontMeshBand(front) || fullWidthDarkBand(front)));
    if (!meshSoon) design.lugStyle = "hooded";
  }
  if (design.kind === "oval" && !design.leather) {
    design.lugStyle = "straight";
    design.bracelet = design.bracelet && design.bracelet.columns === 3 ? { ...design.bracelet, pitch: 0.24 } : { columns: 3, centerFrac: 0.34, pitch: 0.24 };
  }
  // A black hide is often recognised only after the bracelet pass. The pale lining is read after that, from the opened strap.
  if (design.leather && !design.innerLeather) {
    for (const photo of [side, back, strip, front]) {
      if (!photo) continue;
      const read = sampleImage(photo);
      const lining = innerLeatherHex(read.data, read.width, read.height);
      if (!lining) continue;
      design.innerLeather = lining;
      break;
    }
  }

  paintWatch(design, front, side, strip, back);
  const meshHead = !frontIsClearlyBack && keepRoundMesh(design, front);
  matchSteelCase(design);
  // A link bracelet already has a measured round head. An octagonal bezel is still that case, not a flat slab.
  // A round dial, including a chronograph on leather, keeps the modeled round case.
  // The photo outline is only for a head that is not a circle. One outline must not become every watch.
  const meshFront = Boolean(front && (frontMeshBand(front) || fullWidthDarkBand(front)));
  if (!meshHead && design.kind === "round" && design.bezel !== "fluted" && !(design.bracelet && design.bracelet.columns >= 3) && front) {
    const read = sampleImage(front);
    if (design.leather || meshFront) {
      // Leather or mesh on a round head uses the modeled round case and this photo's dial.
      // The extruded photo outline was turning the mesh into a blank stadium slab.
      design.outline = null;
      const bright = whiteDialCircle(read.data, read.width, read.height, 200, 0.62, "full");
      if (bright) {
        const face = bright;
        design.dial = cropEllipse(front, read.width, read.height, face, 1, 1);
        design.dialSourceRejected = false;
        design.bezel = "smooth";
        if (!(design.bezelFrac > 0.7 && design.bezelFrac < 0.9)) design.bezelFrac = 0.82;
        if (subdialCount(read.data, read.width, read.height, face) >= 2) {
          design.kind = "chrono";
          design.lugStyle = "tapered";
          design.date = hasDateWindow(read.data, read.width, read.height, face);
        }
      }
    } else if (!meshFront) {
      design.outline = caseOutline(dropBackdrop(read.data, read.width, read.height), read.width, read.height);
    }
  }
  if (!meshHead) lockBraceletColors(design, front, strip);
  if (design.kind === "square" && front && !design.leather && !design.bracelet) {
    const read = sampleImage(front);
    const circle = resolveFrontCircle(read.data, read.width, read.height);
    const rose = smoothCaseHex(read.data, read.width, read.height, circle);
    const darkMesh = fullWidthDarkBand(front) || Boolean(darkSquareChronoBandTone(front));
    if (rose) {
      design.metal = rose;
      design.caseColor = rose;
      if (darkMesh) {
        const band = darkSquareChronoBandTone(front);
        if (band) {
          design.bandColor = band;
          design.centerColor = band;
          design.claspColor = band;
        }
        if (!design.crownColor || nearColor(design.crownColor, rose, 24)) design.crownColor = band ?? "#2f2f2f";
      } else {
        design.crownColor = rose;
        design.bandColor = rose;
        design.centerColor = rose;
        design.claspColor = rose;
      }
    }
  }
  if (design.kind === "oval" && !design.leather) {
    design.clasp = "butterfly";
    design.claspPushers = false;
    design.claspFace = null;
  }
  if (design.bracelet?.rails && !design.claspFace && !strip) {
    design.clasp = "butterfly";
    design.claspPushers = true;
  }
  if (
    design.kind === "round" &&
    !design.leather &&
    warmColorHex(design.caseColor) &&
    warmColorHex(design.bandColor) &&
    ((design.bracelet && design.bracelet.columns === 1) || (!design.bracelet && design.bezel === "fluted"))
  ) {
    // An all-gold fluted watch or single-column link read is the 3-link president band. Genuine 5-link jubilee & smooth mesh stay as detected.
    design.bracelet = { columns: 3, centerFrac: 0.44, pitch: 0.22 };
    design.centerColor = design.bandColor;
  }
  if (design.bracelet && design.bracelet.columns === 3 && !design.bracelet.pitch) {
    const center = rgb(design.centerColor);
    const band = rgb(design.bandColor);
    if (center && band) {
      const centerLuma = (center[0] + center[1] + center[2]) / 3;
      const bandLuma = (band[0] + band[1] + band[2]) / 3;
      if (centerLuma < 120 && bandLuma > centerLuma + 40) design.bracelet = { ...design.bracelet, pitch: 0.36 };
    }
  }

  if (front && !frontIsClearlyBack && !design.dial) {
    const read = sampleImage(front);
    const circle = settleFace(read.data, read.width, read.height, caseCircle(read.data, read.width, read.height));
    const face = circle.radius > 4 ? circle : { ...circle, cx: read.width / 2, cy: read.height / 2, radius: Math.min(read.width, read.height) * 0.32, ry: Math.min(read.width, read.height) * 0.32 };
    design.dial = cropCircle(front, read.width, read.height, face, 0.62);
  }

  const stripPlate = Boolean(design.claspFace);
  let casebackOnly = false;
  let backIsDial = false;
  if (back) {
    const peek = sampleImage(back);
    backIsDial = showsWatchFace(peek.data, peek.width, peek.height);
  }
  design.backIsDial = backIsDial;
  if (back && !backIsDial) {
    if (design.kind === "round") {
      const etched = engravedCaseback(back);
      if (etched && !isHollowCrop(etched)) design.caseback = seatOnSteel(etched);
    }
    const read = sampleImage(back);
    const circle = settleFace(read.data, read.width, read.height, solidCase(read.data, read.width, read.height));
    const loop = analyzeLoopClasp(read.data, read.width, read.height, !design.bracelet && !design.leather, Boolean(design.leather));
    casebackOnly = !loop && circle.radius > Math.min(read.width, read.height) * 0.22;
    const found = design.kind === "chrono" ? metalDisc(read.data, read.width, read.height) : brightDisc(read.data, read.width, read.height);
    const tintedCase = warmColorHex(design.caseColor) || tintedBlueHex(design.caseColor);
    const brightTarget = tintedCase && found && found.radius > 8 && found.radius < circle.radius * 0.85 ? found : null;
    const steel = brightTarget ?? metalDisc(read.data, read.width, read.height);
    // Every watch uses the engraved steel disc, not the whole back photo. Strap, buckle and crown stay outside it.
    if (casebackOnly && design.kind === "round" && circle.radius > 8) {
      const plate = pickRoundCasebackPhoto(back, read, circle, warmColorHex(design.caseColor));
      if (plate) design.caseback = plate;
      const silver = warmColorHex(design.caseColor) ? enclosedSilverDisc(read.data, read.width, read.height) : null;
      const innerDisc = silver && silver.radius > circle.radius * 0.28 && silver.radius < circle.radius * 0.92 ? silver : null;
      if (innerDisc && !design.bracelet && !design.leather && warmColorHex(design.caseColor)) {
        const tone = warmRingTone(read.data, read.width, read.height, innerDisc);
        const next = tone ? rgb(tone) : null;
        const current = rgb(design.caseColor);
        if (tone && next && current && warmColorHex(tone) && next[0] - next[2] > current[0] - current[2] + 6) {
          design.caseColor = tone;
          design.metal = tone;
          design.crownColor = tone;
          if (warmColorHex(design.bandColor)) {
            design.bandColor = tone;
            design.centerColor = tone;
            design.claspColor = tone;
          }
        }
      }
    } else if (design.kind === "oval") {
      const plate = ovalCasebackPlate(read.data, read.width, read.height);
      const onlyDisc = plate
        ? cropEllipse(back, read.width, read.height, plate, 1, 1)
        : steel && steel.radius > 8
          ? cropCircle(back, read.width, read.height, steel, CASE_SIDE.casebackDisc)
          : null;
      // The engraved oval plate is nearly white, so the sheet test would throw the writing away.
      if (onlyDisc && (plate || !isHollowCrop(onlyDisc))) design.caseback = onlyDisc;
    } else if (steel && steel.radius > 8 && design.kind !== "square") {
      const onlyDisc = cropCircle(back, read.width, read.height, steel, CASE_SIDE.casebackDisc);
      if (onlyDisc && !isHollowCrop(onlyDisc)) design.caseback = onlyDisc;
    }
    // The bright center of a steel caseback is only the brushed middle, whereas a silver disc inside a gold case is the whole caseback.
    const disc = !design.caseback && found && (warmColorHex(design.caseColor) ? found.radius < circle.radius * 0.85 : found.radius < circle.radius * 0.72 && circle.kind !== "round") ? found : null;
    const source = disc ?? circle;
    const cropped = design.caseback
      ? null
      : design.kind === "oval" && !disc
        ? null
        : source.radius > 4
          ? cropCircle(back, read.width, read.height, source, disc ? 1 : circle.kind === "chrono" ? 0.78 : circle.kind === "round" ? CASE_SIDE.casebackInset : 0.72)
          : null;
    if (cropped && !isHollowCrop(cropped)) design.caseback = cropped;
    if (design.kind === "round" && !design.caseback) {
      const plate = pickRoundCasebackPhoto(back, read, circle, warmColorHex(design.caseColor));
      if (plate) design.caseback = plate;
    }
    if (design.kind === "square") {
      const detected = caseBackRect(read.data, read.width, read.height);
      // A back photo with the opened bracelet can make the row-based crop span
      // the entire loop. Keep the caseback crop tied to the detected case head.
      const head = caseCircle(read.data, read.width, read.height);
      const headRect = head.radius > 8
        ? {
            left: Math.max(0, head.cx - head.radius * 0.96),
            right: Math.min(read.width, head.cx + head.radius * 0.96),
            top: Math.max(0, head.cy - head.ry * 0.96),
            bottom: Math.min(read.height, head.cy + head.ry * 0.96),
          }
        : null;
      const detectedW = detected ? detected.right - detected.left : 0;
      const detectedH = detected ? detected.bottom - detected.top : 0;
      const headW = headRect ? headRect.right - headRect.left : 0;
      const headH = headRect ? headRect.bottom - headRect.top : 0;
      const rect = detected && headRect && detectedW <= headW * 1.18 && detectedH <= headH * 1.18
        ? detected
        : headRect ?? detected;
      const plate = rect ? cropRect(back, read.width, read.height, rect) : null;
      design.caseback = plate && !isHollowCrop(plate) ? faceOut(plate) : null;
    }
    if (!stripPlate && loop?.plate && design.clasp !== "tang" && design.clasp !== "butterfly") {
      design.claspFace = cropRect(back, read.width, read.height, loop.plate);
    } else if (!stripPlate && !loop) {
      const plate = findClaspPlate(read.data, read.width, read.height);
      const faceCircle = caseCircle(read.data, read.width, read.height);
      if (plate && claspClear(plate, faceCircle) && design.clasp !== "tang") {
        design.claspFace = cropRect(back, read.width, read.height, plate);
      }
    }
    if (design.kind === "round" && !design.caseback) {
      const plate = perspectiveCaseback(read.data, read.width, read.height);
      if (plate) {
        const faced = cropEllipse(back, read.width, read.height, plate, 1, 1);
        if (faced && !isHollowCrop(faced)) {
          design.caseback = faced;
          console.info("WATCH_CASEBACK_PLATE", JSON.stringify({ cx: Math.round(plate.cx), cy: Math.round(plate.cy), rx: Math.round(plate.radius), ry: Math.round(plate.ry) }));
        }
      }
    }
  }
  // Some uploads place an opened bracelet in the Side slot. Treat it as clasp
  // evidence, not as a case profile; the Back slot can independently remain the
  // engraved caseback photo.
  if (side && sideIsLoopView) {
    const read = sampleImage(side);
    const loop = analyzeLoopClasp(read.data, read.width, read.height, !design.bracelet && !design.leather, Boolean(design.leather));
    if (loop) {
      design.clasp = loop.clasp;
      design.claspPushers = loop.pushers;
      if (loop.claspColor) design.claspColor = loop.claspColor;
      if (!design.claspFace && loop.plate && loop.clasp !== "tang" && loop.clasp !== "butterfly") {
        design.claspFace = cropRect(side, read.width, read.height, loop.plate);
      }
      console.info("WATCH_SIDE_LOOP", JSON.stringify({ clasp: loop.clasp, pushers: loop.pushers, plate: Boolean(loop.plate) }));
    } else if (!design.claspFace && !sideLooksLikeCaseback) {
      const plate = findClaspPlate(read.data, read.width, read.height);
      if (plate) {
        design.claspFace = cropRect(side, read.width, read.height, plate);
        design.clasp = "deployant";
        design.claspPushers = true;
        console.info("WATCH_SIDE_CLASP_PLATE", JSON.stringify({ width: plate.right - plate.left, height: plate.bottom - plate.top }));
      }
    }
  }
  let fromStrip = false;
  let keptMeshPlate = false;
  const stripHasHead = strip ? (() => { const r = sampleImage(strip); return hasWatchHeadInStrip(r.data, r.width, r.height); })() : false;
  if (!design.claspFace && strip && !stripHasHead && design.clasp !== "tang") {
    const marked = brushedClaspPlate(strip, true);
    if (marked && plateHasInk(marked)) {
      design.claspFace = marked;
      fromStrip = true;
    } else {
      const read = sampleImage(strip);
      const plate = findClaspPlate(read.data, read.width, read.height);
      if (plate) {
        design.claspFace = cropRect(strip, read.width, read.height, plate);
        fromStrip = true;
      }
    }
  }
  if (design.clasp === "tang") design.claspFace = null;
  if (design.leather && back && !casebackOnly && !backIsDial) {
    const marked = leatherClaspPlate(back);
    if (marked) {
      design.clasp = "deployant";
      design.claspFace = marked;
      design.claspPushers = true;
      design.claspColor = design.caseColor;
    }
  }
  const meshPackshot =
    !design.bracelet &&
    !design.leather &&
    Boolean(front && (frontMeshBand(front) || fullWidthDarkBand(front)));
  if (meshPackshot && back && !backIsDial) {
    const marked = warmColorHex(design.bandColor)
      ? goldMeshPlate(back)
      : meshClaspFace(back) ?? (design.kind === "square" ? meshClaspFace(back) : null);
    if (marked) {
      design.claspFace = marked;
      keptMeshPlate = true;
    }
  }
  const allGold =
    design.kind === "round" &&
    !design.leather &&
    warmColorHex(design.caseColor) &&
    warmColorHex(design.bandColor) &&
    design.bracelet?.columns === 3;
  if (
    back &&
    !backIsDial &&
    !stripPlate &&
    !casebackOnly &&
    design.bracelet &&
    design.kind !== "oval" &&
    !design.leather &&
    !allGold &&
    (design.clasp === "deployant" || design.clasp === "butterfly")
  ) {
    const marked = steelClaspFace(back);
    if (marked) {
      design.clasp = "deployant";
      design.claspFace = marked;
    }
  }
  const ceramicLinks =
    design.bracelet?.columns === 3 &&
    hexLuma(design.centerColor) < 100 &&
    hexLuma(design.bandColor) > hexLuma(design.centerColor) + 20 &&
    hexLuma(design.bandColor) < 220 &&
    !warmColorHex(design.bandColor) &&
    !warmColorHex(design.centerColor);
  let keepClasp = false;
  if (ceramicLinks) {
    // Dark ceramic centers with steel rails. The end link is the lug, so it meets the case.
    const cParts = rgb(design.centerColor);
    const cSpread = cParts ? Math.max(...cParts) - Math.min(...cParts) : 0;
    const pureBlackCeramic = hexLuma(design.centerColor) < 62 && cSpread < 18;
    design.lugStyle = "integrated";
    design.beringGlobeCaseback = true;
    design.caseColor = polishedFlatSteel(design.caseColor);
    design.metal = design.caseColor;
    design.crownColor = design.caseColor;
    design.bandColor = design.caseColor;
    if (pureBlackCeramic) design.centerColor = "#1c1c1e";
    design.bracelet = { columns: 3, centerFrac: 0.62, pitch: design.bracelet?.pitch && design.bracelet.pitch >= 0.28 ? design.bracelet.pitch : 0.36 };
    design.clasp = "deployant";
    design.claspPushers = true;
    design.claspColor = design.caseColor;
    const marked =
      (back && !backIsDial && !casebackOnly ? ceramicClaspFace(back) ?? steelClaspFace(back) : null) ??
      (strip && !stripHasHead ? ceramicClaspFace(strip, true) : null);
    if (marked && plateHasInk(marked)) {
      design.claspFace = marked;
      keepClasp = true;
    }
    if (back && !backIsDial) {
      if (!design.caseback || !plateHasInk(design.caseback)) {
        const globe = engravedCaseback(back);
        if (globe && plateHasInk(globe)) design.caseback = globe;
      }
      if (!design.caseback || !plateHasInk(design.caseback)) {
        const read = sampleImage(back);
        const circle = settleFace(read.data, read.width, read.height, solidCase(read.data, read.width, read.height));
        if (circle.radius > 8) {
          const cropped = cropCircle(back, read.width, read.height, circle, CASE_SIDE.casebackInset * 0.9);
          if (cropped && !isHollowCrop(cropped)) design.caseback = cropped;
        }
      }
    }
  }
  const steelGold =
    design.kind === "round" &&
    design.bracelet?.columns === 3 &&
    warmColorHex(design.centerColor) &&
    !warmColorHex(design.caseColor) &&
    !warmColorHex(design.bandColor);
  if (steelGold) {
    design.clasp = "safety";
    design.claspPushers = false;
    design.claspColor = design.claspFace ? design.centerColor : design.bandColor;
    if (back && !backIsDial && !casebackOnly) {
      const marked = goldClaspFace(back);
      if (marked) design.claspFace = marked;
    }
  }
  if (allGold) {
    // All-gold 3-link clasp is a single deployant in the bracelet gold. The caseback disc is not the cover.
    design.clasp = "deployant";
    design.claspPushers = true;
    design.bandColor = design.caseColor;
    design.centerColor = design.caseColor;
    design.crownColor = design.caseColor;
    design.metal = design.caseColor;
    design.claspColor = design.caseColor;
    const marked =
      (back && !backIsDial && !casebackOnly ? goldWordPlate(back) ?? engravedClaspFace(back) : null) ??
      (strip ? goldWordPlate(strip) ?? engravedClaspFace(strip) : null);
    if (marked && plateHasInk(marked)) {
      design.claspFace = marked;
      keepClasp = true;
    }
  }

  if (design.kind === "oval" && !design.leather) {
    design.clasp = "butterfly";
    design.claspFace = null;
  }
  // A back photo that is only the case is not a lock. A plate taken from the band photo stays.
  if (!stripPlate && !fromStrip && !keepClasp && !keptMeshPlate && (casebackOnly || (design.claspFace && !plateHasInk(design.claspFace)))) {
    design.claspFace = null;
  }
  if (!design.claspFace && back && !backIsDial && !casebackOnly && design.clasp === "deployant" && warmColorHex(design.bandColor)) {
    const marked = goldWordPlate(back);
    if (marked) design.claspFace = marked;
  }
  if (design.leather && ((back && !backIsDial && openPinBuckle(back)) || (front && openPinBuckle(front)))) {
    design.clasp = "tang";
    design.claspPushers = false;
    design.claspColor = design.caseColor;
    const tab = (back && !backIsDial ? tangTabMark(back) : null) ?? (front ? tangTabMark(front) : null);
    design.claspFace = tab;
  }
  if (!design.claspFace && !design.leather && back && !backIsDial && !casebackOnly && design.clasp !== "tang") {
    const marked = brushedClaspPlate(back);
    if (marked && plateHasInk(marked)) {
      const bytes = marked.getContext("2d")?.getImageData(0, 0, marked.width, marked.height).data;
      let tone = 140;
      if (bytes && bytes.length > 16) {
        let sum = 0;
        let count = 0;
        for (let i = 0; i < bytes.length; i += 16) {
          sum += (bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3;
          count += 1;
        }
        tone = sum / Math.max(1, count);
      }
      // A bright engraved plate on a five-link bracelet stays a butterfly and keeps the writing.
      // A coloured plate is the folding lock in the photo, so it becomes a deployant.
      if (design.clasp === "butterfly" && tone < 155) {
        design.clasp = "deployant";
        design.claspPushers = true;
      }
      design.claspFace = marked;
    }
  }
  const ceramicPlate =
    design.bracelet?.columns === 3 && hexLuma(design.centerColor) < 80 && !warmColorHex(design.centerColor);
  if (!ceramicPlate && design.clasp !== "safety" && design.claspFace && design.claspFace.height > design.claspFace.width * 1.55) {
    design.claspFace = turnPortrait90(design.claspFace);
  }
  if (design.leather) design.bracelet = null;
  const warmMesh = design.clasp === "safety" && !design.bracelet && !design.leather && warmColorHex(design.bandColor);
  const tangTab = Boolean(design.leather && design.clasp === "tang" && design.claspFace);
  if (!warmMesh && !ceramicPlate && !keptMeshPlate && !tangTab && design.claspFace && !realLockPlate(design.claspFace)) design.claspFace = null;
  if (!tangTab && !keptMeshPlate && design.claspFace && discNotLock(design.claspFace)) design.claspFace = null;
  if (!back) design.caseback = null;
  if (!design.claspFace) design.claspColor = design.leather ? design.caseColor : design.bandColor;
  if (
    design.claspFace &&
    !ceramicPlate &&
    !(design.clasp === "safety" && !design.bracelet && !design.leather) &&
    !(design.leather && design.clasp === "tang")
  ) {
    design.claspFace = etchClaspDecal(design.claspFace, design.claspColor, design.clasp);
  }
  if (design.caseback && design.kind !== "square" && back) {
    const read = sampleImage(back);
    const plate = design.kind === "oval" ? ovalCasebackPlate(read.data, read.width, read.height) : null;
    const short = plate ? Math.min(plate.radius, plate.ry) * 0.9 : 0;
    const disc = plate
      ? { ...plate, radius: short, ry: short }
      : metalDisc(read.data, read.width, read.height);
    let bump = disc ? crownBumpAngle(read.data, read.width, read.height, disc) : null;
    const levelMesh = design.clasp === "safety" && !design.bracelet && !design.leather && warmColorHex(design.bandColor);
    if (levelMesh) {
      const quarter = Math.PI / 2;
      const squared = bump === null ? 0 : Math.round(bump / quarter) * quarter;
      bump = squared + Math.PI;
    }
    if (bump !== null) design.caseback = aimCaseback(design.caseback, bump);
  }
  if (design.caseback && design.kind === "square") design.caseback = engraveOnMetal(design.caseback, design.caseColor);
  else if (design.caseback && !design.beringGlobeCaseback) design.caseback = seatOnSteel(design.caseback);
  if (design.claspFace) design.claspFace = squareToFront(design.claspFace);

  // Calvin Klein's blue date dial and centered gold three-link bracelet are
  // one integrated assembly. Treating the end row as a separate lug exposes
  // a gap at the case. Keep this signature narrow so other watch builds stay
  // on their existing rules.
  if (front && design.kind === "round" && design.bracelet?.columns === 3 && design.date && twoToneLinkBand(front) && hasGoldDialWordmark(front)) {
    const read = sampleImage(front);
    const circle = resolveFrontCircle(read.data, read.width, read.height);
    const face = blueFace(read.data, read.width, read.height);
    if (
      circle.radius > 8 &&
      face &&
      face.radius > 8 &&
      !warmColorHex(design.caseColor) &&
      hexLuma(design.caseColor) > 145 &&
      design.lugStyle !== "tapered" &&
      design.lugStyle !== "straight"
    ) {
      design.lugStyle = "integrated";
      design.bracelet = { columns: 3, centerFrac: 0.36, pitch: 0.22 };
      // The rear photo contains both the caseback and folding clasp. The
      // clasp is rebuilt as a small center-link closure; a crop of the whole
      // bracelet must never become its face plate.
      design.clasp = "deployant";
      design.claspPushers = false;
      design.claspFace = null;
      design.claspColor = design.centerColor;
    }
  }
  // Square chronographs with a dark, full-width woven band are mesh builds.
  // Keep them out of the link/leather heuristics, take their band tone from
  // the actual band pixels, and build the rear safety lock from the loop view.
  const squareFront = front ? sampleImage(front) : null;
  const squareCircle = squareFront ? caseCircle(squareFront.data, squareFront.width, squareFront.height) : null;
  const squareBandTone = front ? darkSquareChronoBandTone(front) : null;
  const squarePushers = squareFront && squareCircle
    ? hasSidePushers(squareFront.data, squareFront.width, squareFront.height, squareCircle)
    : false;
  const meshTone = squareBandTone ?? (front ? darkSquareChronoBandTone(front) : null);
  const roundMeshHead =
    squareFront &&
    findCircularWatchHead(squareFront.data, squareFront.width, squareFront.height);
  const plainRoundMesh =
    roundMeshHead &&
    roundMeshHead.radius > 8 &&
    subdialCount(squareFront!.data, squareFront!.width, squareFront!.height, squareCircle!) < 2 &&
    !squarePushers;
  if (front && squareFront && squareCircle && meshTone && design.kind === "square" && !design.leather && !design.bracelet && !plainRoundMesh) {
    design.bracelet = null;
    design.leather = null;
    design.innerLeather = null;
    design.bandColor = meshTone;
    design.centerColor = meshTone;
    design.claspColor = meshTone;
    design.clasp = "safety";
    design.claspPushers = false;
    design.squareChrono = true;
    design.dialSourceRejected = false;
    design.lugStyle = "straight";
    design.crownColor = meshTone;
    const bronze =
      squareWarmCaseHex(squareFront.data, squareFront.width, squareFront.height, squareCircle) ??
      smoothCaseHex(squareFront.data, squareFront.width, squareFront.height, squareCircle);
    if (bronze && warmColorHex(bronze)) {
      // Keep the sampled case finish as the material base color. A fixed
      // darkening factor made this bronze watch render brown/near-black under
      // the scene lights, even when the reference is a lighter brushed bronze.
      design.metal = bronze;
      design.caseColor = bronze;
    }
    // Side photo: black knurled crown and two black pushers, blue stone on the crown end.
    design.crownColor = "#16181b";
    design.cabochon = true;
    design.crownStyle = "cabochon";
    for (const photo of [side, front, back]) {
      if (!photo) continue;
      const read = sampleImage(photo);
      if (hasCabochon(read.data, read.width, read.height)) {
        design.cabochon = true;
        design.crownStyle = "cabochon";
        break;
      }
    }
    const dialRect = squareDialBounds(squareFront.data, squareFront.width, squareFront.height, squareCircle);
    const dialW = dialRect.right - dialRect.left;
    const dialH = dialRect.bottom - dialRect.top;
    const dialInnerR = Math.min(dialW, dialH) / 2;
    const chronoSubs = subdialCount(squareFront.data, squareFront.width, squareFront.height, squareCircle);
    const darkInner = darkDialCircle(squareFront.data, squareFront.width, squareFront.height);
  const roundInnerDial =
      (darkInner && darkInner.radius > 10) ||
      (chronoSubs >= 2 && dialInnerR > 12 && dialInnerR < squareCircle.radius * 0.9);
    if (roundInnerDial && dialInnerR > 10) {
      const face =
        darkInner && darkInner.radius > 10
          ? darkInner
          : ({
              kind: "round" as const,
              cx: (dialRect.left + dialRect.right) / 2,
              cy: (dialRect.top + dialRect.bottom) / 2,
              radius: dialInnerR * 0.98,
              ry: dialInnerR * 0.98,
            } satisfies CircleRead);
      const cropped = cropCircle(front, squareFront.width, squareFront.height, face, 0.985);
      if (cropped) {
        design.dial = centerDialCanvas(cropped);
        design.bezelFrac = Math.min(0.91, Math.max(0.78, face.radius / Math.max(squareCircle.radius, 1)));
      }
    } else if (dialW > 12 && dialH > 12) {
      const inset = 0.03;
      const cropped = cropRect(front, squareFront.width, squareFront.height, {
        left: dialRect.left + dialW * inset,
        right: dialRect.right - dialW * inset,
        top: dialRect.top + dialH * inset,
        bottom: dialRect.bottom - dialH * inset,
      });
      if (cropped) design.dial = centerDialCanvas(cropped);
    }
    design.dialSourceRejected = false;
    design.bezelFrac = SQUARE_MESH_PROFILE.dialFill;
    if (!design.dialColor || design.dialColor === "#d7e4ea") {
      const inner = {
        kind: "round" as const,
        cx: (dialRect.left + dialRect.right) / 2,
        cy: (dialRect.top + dialRect.bottom) / 2,
        radius: Math.min(dialW, dialH) / 2,
        ry: Math.min(dialW, dialH) / 2,
      };
      design.dialColor = faceColor(squareFront.data, squareFront.width, squareFront.height, inner);
    }
  }

  applyInnerFaceFromPhoto(design, front);
  if (front && !frontIsClearlyBack && !design.bracelet && !design.leather) {
    harmonizeMeshWatchColors(design, front);
    applyApertureDialFromPhoto(design, front);
    finalizeMeshWatchRoundCase(design, front);
    keepRoundMesh(design, front);
    if (back && !backIsDial) replenishMeshBackAndClasp(design, back, side, strip);
    if (!design.squareChrono) design.claspFace = null;
    assignMeshWeaveTile(design, front, strip);
  }
  syncRoundLeatherChrono(design, front, side, sideIsLoopView);
  if (!design.bracelet && !design.leather) {
    const coolFromPhoto =
      front && (frontMeshBand(front) || fullWidthDarkBand(front))
        ? (() => {
            const read = sampleImage(front);
            const circle =
              findCircularWatchHead(read.data, read.width, read.height) ??
              resolveFrontCircle(read.data, read.width, read.height);
            return circle.radius > 8 ? coolTintCaseHex(read.data, read.width, read.height, circle) : null;
          })()
        : null;
    if (coolFromPhoto || tintedBlueHex(design.caseColor)) {
      design.accent = null;
      design.accentWide = false;
      if (coolFromPhoto) {
        design.caseColor = coolFromPhoto;
        design.metal = coolFromPhoto;
        design.crownColor = coolFromPhoto;
      } else {
        design.crownColor = design.caseColor;
        design.metal = design.caseColor;
      }
    }
  }

  if (!design.bracelet && !design.leather && !design.squareChrono && front && (frontMeshBand(front) || fullWidthDarkBand(front))) {
    design.caseback = null;
  }
  promoteRoundDressIfSquareMisread(design, front);
  finalizeSquareChronoDial(design, front);
  design.modeledDressCaseback = Boolean(
    design.kind === "round" &&
      !design.leather &&
      design.bracelet &&
      !design.beringGlobeCaseback &&
      (isTwoToneDressBracelet(design) ||
        (warmColorHex(design.centerColor) && hexLuma(design.bandColor) > hexLuma(design.centerColor) + 4) ||
        (design.bracelet.columns === 5 && warmColorHex(design.centerColor)) ||
        Boolean(front && twoToneLinkBand(front))),
  );
  if (back && design.modeledDressCaseback && !casebackHasEngraving(design.caseback)) {
    const etched = engravedCaseback(back);
    if (etched && !isHollowCrop(etched)) design.caseback = seatOnSteel(etched);
  }
  if (back && design.modeledDressCaseback && !casebackHasEngraving(design.caseback)) {
    const read = sampleImage(back);
    const head = settleFace(read.data, read.width, read.height, solidCase(read.data, read.width, read.height));
    const plate = pickRoundCasebackPhoto(back, read, head, false);
    if (plate && !isHollowCrop(plate)) design.caseback = seatOnSteel(plate);
  }
  if (design.kind === "round" && design.bracelet && design.caseback) design.modeledDressCaseback = true;
  const ckCasualPhotoSignature = Boolean(
    front &&
      design.kind === "round" &&
      design.bracelet?.columns === 3 &&
      design.date &&
      twoToneLinkBand(front) &&
      hasGoldDialWordmark(front) &&
      !warmColorHex(design.caseColor) &&
      blueDialHex(design.dialColor),
  );
  const ckCasualSignature =
    design.lugStyle !== "integrated" &&
    (isCalvinKleinCasualTwoTone(design) || ckCasualPhotoSignature);
  if (ckCasualSignature) {
    design.clasp = "deployant";
    design.claspPushers = false;
    design.claspFace = null;
    // The outer cover is gold with the Calvin Klein script (25200198 class).
    design.claspColor = design.centerColor;
    if (design.lugStyle === "integrated") design.lugStyle = "tapered";
  }
  if (design.dial) design.dial = centerDialCanvas(design.dial);

  design.parts = partSheet(design);
  design.checks = checkParts(design);
  const failedChecks = design.checks.filter((check) => !check.ok);
  if (failedChecks.length) {
    console.warn("WATCH_PART_QA", JSON.stringify(failedChecks.map(({ id, issue }) => ({ part: id, issue }))));
  }
  return design;
}

/** Only promote when bracelet corners made a round dress read as square. Never touch chronographs. */
function promoteRoundDressIfSquareMisread(
  design: WatchDesign,
  front: (CanvasImageSource & { width: number; height: number }) | null,
) {
  if (!front || design.kind !== "square" || design.squareChrono) return;
  const read = sampleImage(front);
  const box = caseCircle(read.data, read.width, read.height);
  const pushers = hasSidePushers(read.data, read.width, read.height, box);
  const subs = subdialCount(read.data, read.width, read.height, box);
  if (pushers || subs >= 2) return;
  const roundHead = findCircularWatchHead(read.data, read.width, read.height);
  if (!roundHead || roundHead.radius < 12 || roundHead.radius / Math.max(roundHead.ry, 1) < 0.86) return;
  const cols = design.bracelet?.columns;
  const dressBracelet = cols === 3 || cols === 5;
  if (!dressBracelet) return;
  const flutedSteel =
    design.bezel === "fluted" && !warmColorHex(design.caseColor) && !warmColorHex(design.bandColor);
  const twoToneSmooth =
    design.bezel === "smooth" && warmColorHex(design.centerColor) && !warmColorHex(design.bandColor);
  if (!(flutedSteel || twoToneSmooth) || roundHead.radius <= box.radius * 0.52) return;
  design.kind = "round";
  design.squareChrono = false;
  console.info(
    "WATCH_ROUND_PROMOTE",
    JSON.stringify({ subs, columns: cols, fluted: flutedSteel, twoTone: twoToneSmooth }),
  );
}

function finalizeSquareChronoDial(
  design: WatchDesign,
  front: (CanvasImageSource & { width: number; height: number }) | null,
) {
  if (!front || design.kind !== "square") return;
  const read = sampleImage(front);
  const circle = settleFace(read.data, read.width, read.height, caseCircle(read.data, read.width, read.height));
  if (!design.squareChrono) return;
  design.dialSourceRejected = false;
  const accent = sampleChronoAccentHex(read.data, read.width, read.height, circle);
  if (accent) design.accent = accent;
  design.date = design.date || hasDateWindow(read.data, read.width, read.height, circle);
  const dialRect = squareDialBounds(read.data, read.width, read.height, circle);
  const dialW = dialRect.right - dialRect.left;
  const dialH = dialRect.bottom - dialRect.top;
  const dialInnerR = Math.min(dialW, dialH) / 2;
  const subs = subdialCount(read.data, read.width, read.height, circle);
  const darkInner = darkDialCircle(read.data, read.width, read.height);
  const roundInner =
    Boolean(darkInner && darkInner.radius > 10) ||
    (subs >= 2 && dialInnerR > 12 && dialInnerR < circle.radius * 0.92);
  let cropped: HTMLCanvasElement | null = null;
  if (roundInner && dialInnerR > 10) {
    const face =
      darkInner && darkInner.radius > 10
        ? darkInner
        : ({
            kind: "round" as const,
            cx: (dialRect.left + dialRect.right) / 2,
            cy: (dialRect.top + dialRect.bottom) / 2,
            radius: dialInnerR * 0.985,
            ry: dialInnerR * 0.985,
          } satisfies CircleRead);
    cropped = cropCircle(front, read.width, read.height, face, 0.992);
    if (cropped) {
      cropped = centerDialCanvas(cropped);
      cropped = maskDialCanvasCircle(cropped);
      design.bezelFrac = Math.min(0.91, Math.max(0.78, face.radius / Math.max(circle.radius, 1)));
    }
  } else if (dialW > 12 && dialH > 12) {
    const inset = 0.018;
    cropped = cropRect(front, read.width, read.height, {
      left: dialRect.left + dialW * inset,
      right: dialRect.right - dialW * inset,
      top: dialRect.top + dialH * inset,
      bottom: dialRect.bottom - dialH * inset,
    });
    if (cropped) cropped = maskDialCanvasRoundedSquare(cropped, 0.13);
  }
  if (cropped && dialCanvasHasInk(cropped)) {
    design.dial = cropped;
  }
  console.info(
    "WATCH_SQUARE_CHRONO_DIAL",
    JSON.stringify({
      inset: true,
      roundInner,
      photo: Boolean(design.dial),
      accent: design.accent,
      date: design.date,
    }),
  );
}

function sampleChronoAccentHex(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  circle: CircleRead,
) {
  const tallies = new Map<string, number>();
  const inner = Math.min(circle.radius, circle.ry) * 0.62;
  for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 18) {
    for (let dist = inner * 0.35; dist <= inner; dist += inner * 0.11) {
      const x = Math.round(circle.cx + Math.cos(angle) * dist);
      const y = Math.round(circle.cy + Math.sin(angle) * dist * (circle.ry / Math.max(circle.radius, 1)));
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      if (luma < 35 || luma > 220) continue;
      const vivid = blue > red + 28 && green > red + 8 && blue > 95;
      const orange = red > blue + 36 && red > green + 10;
      if (!vivid && !orange) continue;
      const hex = `#${[red, green, blue]
        .map((channel) => Math.round(channel / 16) * 16)
        .map((channel) => channel.toString(16).padStart(2, "0"))
        .join("")}`;
      tallies.set(hex, (tallies.get(hex) ?? 0) + 1);
    }
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [hex, count] of tallies) {
    if (count > bestCount) {
      best = hex;
      bestCount = count;
    }
  }
  return bestCount > 6 ? best : null;
}

/** Leather round watches (e.g. Tissot Couturier): sculpted lugs and chrono crown hardware. */
function syncRoundLeatherChrono(
  design: WatchDesign,
  front: (CanvasImageSource & { width: number; height: number }) | null,
  side: (CanvasImageSource & { width: number; height: number }) | null,
  sideIsLoopView: boolean,
) {
  if (design.kind === "square" || design.kind === "oval" || design.squareChrono) return;
  if (!design.leather && design.kind !== "chrono") return;
  const read = front ? sampleImage(front) : side ? sampleImage(side) : null;
  if (!read) return;
  const circle = settleFace(read.data, read.width, read.height, caseCircle(read.data, read.width, read.height));
  const subs = subdialCount(read.data, read.width, read.height, circle);
  let pushers = hasSidePushers(read.data, read.width, read.height, circle);
  if (side && !sideIsLoopView) {
    const sideRead = sampleImage(side);
    const sideCircle = caseCircle(sideRead.data, sideRead.width, sideRead.height);
    if (hasSidePushers(sideRead.data, sideRead.width, sideRead.height, sideCircle)) pushers = true;
  }
  const chrono =
    design.kind === "chrono" ||
    subs >= 2 ||
    (pushers && subs >= 1) ||
    (design.leather && pushers) ||
    (design.leather && subs >= 1 && design.date);
  if (!chrono) {
    if (design.leather && design.lugStyle === "hooded") design.lugStyle = "tapered";
    if (design.leather && !design.bracelet && design.kind === "round" && design.bezel === "smooth") {
      design.kind = "chrono";
      design.lugStyle = "tapered";
      design.crownStyle = "guarded";
    }
    return;
  }
  design.kind = "chrono";
  design.lugStyle = "tapered";
  design.bracelet = null;
  design.crownStyle = "guarded";
  if (design.bezel !== "fluted") design.bezel = "smooth";
  if (!(design.bezelFrac > 0.82)) design.bezelFrac = Math.max(design.bezelFrac, 0.86);
  if (front) design.date = design.date || hasDateWindow(read.data, read.width, read.height, circle);
  if (design.depth < 1.04) design.depth = 1.08;
  console.info(
    "WATCH_LEATHER_CHRONO",
    JSON.stringify({ subs, pushers, lugs: design.lugStyle, strap: design.leather }),
  );
}

function faceOut(canvas: HTMLCanvasElement) {
  const turned = document.createElement("canvas");
  turned.width = canvas.width;
  turned.height = canvas.height;
  const ctx = turned.getContext("2d");
  if (!ctx) return canvas;
  ctx.translate(turned.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(canvas, 0, 0);
  return turned;
}

/** Square backs are the engraving on the case metal. A full photo pasted on the back is not the caseback. */
function engraveOnMetal(plate: HTMLCanvasElement, metal: string) {
  const ctx = plate.getContext("2d", { willReadFrequently: true });
  if (!ctx) return plate;
  const { width, height } = plate;
  const src = ctx.getImageData(0, 0, width, height).data;
  const lumas: number[] = [];
  for (let i = 0; i < src.length; i += 16) {
    if (src[i + 3] < 128) continue;
    lumas.push((src[i] + src[i + 1] + src[i + 2]) / 3);
  }
  lumas.sort((a, b) => a - b);
  const med = lumas[Math.floor(lumas.length * 0.55)] ?? 170;
  let ink = 0;
  for (const luma of lumas) {
    if (luma < med - 28) ink += 1;
  }
  const share = lumas.length ? ink / lumas.length : 0;
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const oCtx = out.getContext("2d");
  if (!oCtx) return plate;
  const tone = rgb(metal) ?? [180, 170, 160];
  const dst = oCtx.createImageData(width, height);
  const bytes = dst.data;
  const engraved = med > 120 && share > 0.012 && share < 0.32;
  for (let i = 0, p = 0; i < src.length; i += 4, p += 4) {
    const luma = (src[i] + src[i + 1] + src[i + 2]) / 3;
    const mark = engraved && src[i + 3] > 128 && luma < med - 28;
    if (mark) {
      const depth = Math.min(1, (med - luma) / 80);
      bytes[p] = Math.round(tone[0] * (0.22 + (1 - depth) * 0.25));
      bytes[p + 1] = Math.round(tone[1] * (0.22 + (1 - depth) * 0.25));
      bytes[p + 2] = Math.round(tone[2] * (0.22 + (1 - depth) * 0.25));
    } else {
      bytes[p] = tone[0];
      bytes[p + 1] = tone[1];
      bytes[p + 2] = tone[2];
    }
    bytes[p + 3] = 255;
  }
  oCtx.putImageData(dst, 0, 0);
  return out;
}

function seatOnSteel(canvas: HTMLCanvasElement) {
  const seated = document.createElement("canvas");
  seated.width = canvas.width;
  seated.height = canvas.height;
  const ctx = seated.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#c5c9ce";
  ctx.fillRect(0, 0, seated.width, seated.height);
  ctx.drawImage(canvas, 0, 0);
  const img = ctx.getImageData(0, 0, seated.width, seated.height);
  const bytes = img.data;
  const lumas: number[] = [];
  for (let i = 0; i < bytes.length; i += 16) lumas.push((bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3);
  lumas.sort((a, b) => a - b);
  const med = lumas[Math.floor(lumas.length * 0.5)] ?? 180;
  for (let i = 0; i < bytes.length; i += 4) {
    const luma = (bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3;
    if (luma >= med - 6) continue;
    const depth = Math.min(0.72, (med - luma) / 140);
    bytes[i] = Math.round(bytes[i] * (1 - depth));
    bytes[i + 1] = Math.round(bytes[i + 1] * (1 - depth));
    bytes[i + 2] = Math.round(bytes[i + 2] * (1 - depth));
  }
  ctx.putImageData(img, 0, 0);
  return seated;
}

/** A real lock plate has dark engraved strokes contrasting against its plate ground. */
function plateHasInk(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return true;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const lumas: number[] = [];
  for (let i = 0; i < data.length; i += 16) {
    lumas.push((data[i] + data[i + 1] + data[i + 2]) / 3);
  }
  if (lumas.length < 8) return false;
  const sorted = [...lumas].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length * 0.62)] ?? 160;
  let contrast = 0;
  for (const luma of lumas) {
    if (luma < med - 15) contrast += 1;
  }
  return contrast / lumas.length > 0.01;
}

export function casebackHasEngraving(canvas: HTMLCanvasElement | null) {
  return Boolean(canvas && plateHasInk(canvas));
}

/** A lock photo is a metal plate with engraved strokes. A black crop or a single highlight is not a lock. */
function realLockPlate(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const lumas: number[] = [];
  for (let i = 0; i < data.length; i += 16) {
    if (data[i + 3] < 128) continue;
    lumas.push((data[i] + data[i + 1] + data[i + 2]) / 3);
  }
  if (lumas.length < 12) return false;
  const sorted = [...lumas].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
  if (med < 72 || med > 242) return false;
  let ink = 0;
  for (const luma of lumas) {
    if (luma < med - 18 && luma > Math.max(36, med - 165)) ink += 1;
  }
  const share = ink / lumas.length;
  return share > 0.012 && share < 0.38;
}

/** The dial and the caseback are not a lock. A lock is a folding plate with a line of writing, so anything else stays a plain cover. */
function discNotLock(plate: HTMLCanvasElement) {
  const ctx = plate.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  const { width, height } = plate;
  const data = ctx.getImageData(0, 0, width, height).data;
  if (showsWatchFace(data, width, height)) return true;
  const cx = width / 2;
  const cy = height / 2;
  const bins = 24;
  const hit = new Array<number>(bins).fill(0);
  for (const scale of [0.34, 0.42]) {
    const reach = Math.min(width, height) * scale;
    for (let bin = 0; bin < bins; bin += 1) {
      const angle = (bin / bins) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(angle) * reach);
      const y = Math.round(cy + Math.sin(angle) * reach);
      if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
      const index = (y * width + x) * 4;
      if (data[index + 3] < 128) continue;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      const beside = (data[index + 4] + data[index + 5] + data[index + 6]) / 3;
      if (Math.abs(beside - luma) > 18) hit[bin] = 1;
    }
  }
  const marked = hit.reduce((sum, value) => sum + value, 0);
  return marked >= 8;
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("watch photo failed"));
    image.src = url;
  });
}

function sampleContent(image: CanvasImageSource & { width: number; height: number }) {
  const probe = sampleImage(image);
  const box = foregroundBox(probe.data, probe.width, probe.height);
  if (!box || box.w < 8 || box.h < 8) return probe;
  const left = Math.max(0, Math.floor((box.left / probe.width) * image.width));
  const top = Math.max(0, Math.floor((box.top / probe.height) * image.height));
  const cropW = Math.min(image.width - left, Math.ceil((box.w / probe.width) * image.width));
  const cropH = Math.min(image.height - top, Math.ceil((box.h / probe.height) * image.height));
  const shortSide = Math.min(cropW, cropH);
  const longSide = Math.max(cropW, cropH);
  const scale = Math.min(200 / shortSide, 720 / longSide);
  const width = Math.max(1, Math.round(cropW * scale));
  const height = Math.max(1, Math.round(cropH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return probe;
  ctx.drawImage(image, left, top, cropW, cropH, 0, 0, width, height);
  return { data: ctx.getImageData(0, 0, width, height).data, width, height };
}

function sampleImage(image: CanvasImageSource & { width: number; height: number }) {
  const scale = SAMPLE / Math.max(image.width, image.height);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", {
    willReadFrequently: true,
    colorSpace: "srgb",
  } as CanvasRenderingContext2DSettings);
  if (!ctx) return { data: new Uint8ClampedArray(), width, height };
  ctx.drawImage(image, 0, 0, width, height);
  return { data: ctx.getImageData(0, 0, width, height).data, width, height };
}

function isSheet(data: Uint8ClampedArray, index: number) {
  if (data[index + 3] < 128) return true;
  const red = data[index];
  const green = data[index + 1];
  const blue = data[index + 2];
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return red >= 246 && green >= 246 && blue >= 246 && spread < 14;
}

type CircleRead = {
  kind: WatchKind;
  cx: number;
  cy: number;
  radius: number;
  ry: number;
};

function settleFace(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead): CircleRead {
  if (circle.kind === "square") {
    const face = brightFace(data, width, height);
    if (face?.kind === "square") return circle;
    if (face?.kind === "oval") return face;
    const blue = face ? null : blueFace(data, width, height);
    const gold = face || blue ? null : smoothGoldFace(data, width, height);
    const chosen = face ?? (blue ? steelAround(data, width, height, blue) : null) ?? (gold ? metalAround(data, width, height, gold) : null);
    if (!chosen) return circle;
    // A round dial set inside a square case is smaller than the case. The case stays square.
    if (chosen.radius < circle.radius * 0.86 && chosen.radius > circle.radius * 0.28) return circle;
    const chrono = face ? subdialCount(data, width, height, face) >= 2 : false;
    return { ...chosen, kind: chrono ? "chrono" : "round" };
  }
  if (circle.kind === "oval") {
    const bright = brightFace(data, width, height);
    const caseTall = circle.ry / Math.max(1, circle.radius) >= 1.22;
    if (!caseTall && bright && bright.ry / Math.max(1, bright.radius) < 1.38 && subdialCount(data, width, height, bright) >= 2) {
      const roundCase = metalAround(data, width, height, bright);
      return { ...roundCase, kind: "chrono" };
    }
    return circle;
  }
  if (circle.kind !== "round") return circle;
  const bright = brightFace(data, width, height);
  if (bright?.kind === "oval") return bright;
  const smooth = bright && bright.radius < circle.radius * 0.78 ? metalAround(data, width, height, bright) : smoothGoldFace(data, width, height);
  const dark = !smooth ? darkDialCircle(data, width, height) : null;
  const face = dark ? steelAround(data, width, height, dark) : !smooth || smooth.radius > circle.radius * 0.92 ? circle : { ...smooth, kind: "round" as const };
  const subs = subdialCount(data, width, height, face);
  // A front packshot often hides the pushers. Two or more subdials on a round dial are enough to
  // treat the watch as a chronograph; side photos can still refine crown hardware later.
  if (subs >= 2) return { ...face, kind: "chrono" };
  if (hasSidePushers(data, width, height, face) && subs >= 1) return { ...face, kind: "chrono" };
  return face;
}

function darkDialCircle(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const spans: { left: number; right: number; span: number; count: number }[] = [];
  let maxSpan = 0;
  let equator = 0;
  for (let y = 0; y < height; y += 1) {
    let left = -1;
    let right = -1;
    let count = 0;
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      if (isSheet(data, idx)) continue;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const luma = (r + g + b) / 3;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      if (luma < 56 && spread < 22) {
        count += 1;
        if (left < 0) left = x;
        right = x;
      }
    }
    const span = left < 0 ? 0 : right - left + 1;
    const solidSpan = span > 0 && count / span > 0.72 ? span : 0;
    if (solidSpan > maxSpan) {
      maxSpan = solidSpan;
      equator = y;
    }
    spans.push({ left, right, span: solidSpan, count });
  }
  if (maxSpan < 44) return null;
  let top = equator;
  let bottom = equator;
  while (top > 0 && spans[top - 1].count > 16) top -= 1;
  while (bottom < height - 1 && spans[bottom + 1].count > 16) bottom += 1;
  const halfW = maxSpan / 2;
  const halfH = Math.max(8, (bottom - top) / 2);
  if (halfH / halfW < 0.78 || halfH / halfW > 1.28) return null;
  const mid = spans[equator];
  return {
    kind: "round",
    cx: mid && mid.left >= 0 ? (mid.left + mid.right) / 2 : width / 2,
    cy: (top + bottom) / 2,
    radius: halfW,
    ry: halfH,
  };
}

function isBlueDialPixel(data: Uint8ClampedArray, index: number) {
  if (isSheet(data, index)) return false;
  const red = data[index];
  const green = data[index + 1];
  const blue = data[index + 2];
  const luma = (red + green + blue) / 3;
  return blue > red + 16 && blue >= green && luma > 20 && luma < 160;
}

function blueFace(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const spans: { left: number; right: number; span: number; count: number }[] = [];
  let maxSpan = 0;
  let equator = 0;
  for (let y = 0; y < height; y += 1) {
    let left = -1;
    let right = -1;
    let count = 0;
    for (let x = 0; x < width; x += 1) {
      if (!isBlueDialPixel(data, (y * width + x) * 4)) continue;
      count += 1;
      if (left < 0) left = x;
      right = x;
    }
    const span = left < 0 ? 0 : right - left + 1;
    const solidSpan = span > 0 && count / span > 0.72 ? span : 0;
    if (solidSpan > maxSpan) {
      maxSpan = solidSpan;
      equator = y;
    }
    spans.push({ left, right, span: solidSpan, count });
  }
  if (maxSpan < 36) return null;
  let top = equator;
  let bottom = equator;
  while (top > 0 && spans[top - 1].count > 12) top -= 1;
  while (bottom < height - 1 && spans[bottom + 1].count > 12) bottom += 1;
  const halfW = maxSpan / 2;
  const halfH = Math.max(8, (bottom - top) / 2);
  if (halfH / halfW < 0.72 || halfH / halfW > 1.35) return null;
  const mid = spans[equator];
  return {
    kind: "round",
    cx: mid && mid.left >= 0 ? (mid.left + mid.right) / 2 : width / 2,
    cy: (top + bottom) / 2,
    radius: halfW,
    ry: halfH,
  };
}

function smoothGoldFace(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const smoothAt = (x: number, y: number) => {
    if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2) return false;
    const index = (y * width + x) * 4;
    if (isSheet(data, index)) return false;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const luma = (red + green + blue) / 3;
    if (red < blue + 12 || red < 100 || luma < 150 || luma > 245) return false;
    let low = luma;
    let high = luma;
    for (const dy of [-2, 0, 2]) {
      for (const dx of [-2, 0, 2]) {
        const next = ((y + dy) * width + (x + dx)) * 4;
        const tone = (data[next] + data[next + 1] + data[next + 2]) / 3;
        if (tone < low) low = tone;
        if (tone > high) high = tone;
      }
    }
    return high - low < 18;
  };
  const spans: { left: number; right: number; span: number; count: number }[] = [];
  let maxSpan = 0;
  let equator = 0;
  for (let y = 0; y < height; y += 1) {
    let count = 0;
    let run = 0;
    let start = 0;
    let left = -1;
    let right = -1;
    let span = 0;
    const close = (end: number) => {
      if (run > span) {
        span = run;
        left = start;
        right = end;
      }
      run = 0;
    };
    for (let x = 0; x < width; x += 1) {
      if (!smoothAt(x, y)) {
        close(x - 1);
        continue;
      }
      count += 1;
      if (run === 0) start = x;
      run += 1;
    }
    close(width - 1);
    if (span > maxSpan) {
      maxSpan = span;
      equator = y;
    }
    spans.push({ left, right, span, count });
  }
  if (maxSpan < 36) return null;
  let top = equator;
  let bottom = equator;
  while (top > 0 && spans[top - 1].span > maxSpan * 0.72) top -= 1;
  while (bottom < height - 1 && spans[bottom + 1].span > maxSpan * 0.72) bottom += 1;
  const halfW = maxSpan / 2;
  const halfH = Math.max(8, (bottom - top) / 2);
  if (halfH / halfW < 0.72 || halfH / halfW > 1.35) return null;
  const mid = spans[equator];
  return {
    kind: "round",
    cx: mid && mid.left >= 0 ? (mid.left + mid.right) / 2 : width / 2,
    cy: (top + bottom) / 2,
    radius: halfW,
    ry: halfH,
  };
}

function metalAround(data: Uint8ClampedArray, width: number, height: number, face: CircleRead): CircleRead {
  const reaches: number[] = [];
  for (let step = 0; step < 24; step += 1) {
    const angle = (step / 24) * Math.PI * 2;
    let seen = 0;
    let far = face.radius;
    for (let radius = face.radius * 1.02; radius < face.radius * 1.35; radius += 1) {
      const x = Math.round(face.cx + Math.cos(angle) * radius);
      const y = Math.round(face.cy + Math.sin(angle) * radius);
      if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) break;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) break;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      const metal = (spread < 36 && luma > 120 && luma < 236) || (red > blue + 12 && luma > 120 && luma < 240);
      if (metal) {
        seen += 1;
        far = radius;
      } else if (seen > 2) break;
    }
    if (seen > 2) reaches.push(far);
  }
  if (reaches.length < 8) return face;
  reaches.sort((a, b) => a - b);
  const radius = Math.min(reaches[Math.floor(reaches.length * 0.35)] ?? face.radius, face.radius * 1.16);
  if (radius < face.radius * 1.04) return face;
  return { ...face, radius, ry: radius };
}

function steelAround(data: Uint8ClampedArray, width: number, height: number, face: CircleRead): CircleRead {
  const reaches: number[] = [];
  for (let step = 0; step < 24; step += 1) {
    const angle = (step / 24) * Math.PI * 2;
    let seen = 0;
    let far = face.radius;
    for (let radius = face.radius * 1.02; radius < face.radius * 1.5; radius += 1) {
      const x = Math.round(face.cx + Math.cos(angle) * radius);
      const y = Math.round(face.cy + Math.sin(angle) * radius);
      if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) break;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) break;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      const steel = spread < 36 && luma > 120 && luma < 236 && Math.abs(red - blue) < 24;
      if (steel) {
        seen += 1;
        far = radius;
      } else if (seen > 2) break;
    }
    if (seen > 2) reaches.push(far);
  }
  if (reaches.length < 8) return face;
  reaches.sort((a, b) => a - b);
  const radius = Math.min(reaches[Math.floor(reaches.length * 0.35)] ?? face.radius, face.radius * 1.12);
  if (radius < face.radius * 1.06) return face;
  return { ...face, radius, ry: radius };
}

function isDialPixel(data: Uint8ClampedArray, index: number) {
  if (isSheet(data, index)) return false;
  const red = data[index];
  const green = data[index + 1];
  const blue = data[index + 2];
  if (isLeatherPixel(red, green, blue)) return false;
  const luma = (red + green + blue) / 3;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return luma > 216 && spread < 34;
}

function brightFace(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const spans: { left: number; right: number; span: number; count: number }[] = [];
  let maxSpan = 0;
  let equator = 0;
  for (let y = 0; y < height; y++) {
    let left = -1;
    let right = -1;
    let count = 0;
    for (let x = 0; x < width; x++) {
      if (!isDialPixel(data, (y * width + x) * 4)) continue;
      count += 1;
      if (left < 0) left = x;
      right = x;
    }
    const span = left < 0 ? 0 : right - left + 1;
    const solidSpan = span > 0 && count / span > 0.72 ? span : 0;
    if (solidSpan > maxSpan) {
      maxSpan = solidSpan;
      equator = y;
    }
    spans.push({ left, right, span: solidSpan, count });
  }
  if (maxSpan < 28) return null;
  let top = equator;
  let bottom = equator;
  while (top > 0 && spans[top - 1].count > 18) top -= 1;
  while (bottom < height - 1 && spans[bottom + 1].count > 18) bottom += 1;
  const halfW = maxSpan / 2;
  const halfH = Math.max(8, (bottom - top) / 2);
  const tall = halfH / halfW;
  if (tall < 0.5 || tall > 2.15) return null;
  const mid = spans[equator];
  const rectSpan = Math.round(maxSpan * 0.36);
  const rectQ = bottom - top >= maxSpan * 0.9
    && equator - rectSpan >= top
    && equator + rectSpan <= bottom
    && (spans[equator - rectSpan]?.span ?? 0) >= maxSpan * 0.94
    && (spans[equator + rectSpan]?.span ?? 0) >= maxSpan * 0.94;
  return {
    kind: rectQ ? "square" : tall > 1.35 ? "oval" : "round",
    cx: mid && mid.left >= 0 ? (mid.left + mid.right) / 2 : width / 2,
    cy: (top + bottom) / 2,
    radius: halfW,
    ry: halfH,
  };
}

function subdialCount(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const groundSamples: number[] = [];
  for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 6) {
    const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * 0.25);
    const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * 0.25);
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const idx = (y * width + x) * 4;
    groundSamples.push((data[idx] + data[idx + 1] + data[idx + 2]) / 3);
  }
  groundSamples.sort((a, b) => a - b);
  const dialLuma = groundSamples[Math.floor(groundSamples.length / 2)] ?? 180;
  const isBlackDial = dialLuma < 85;
  // Exclude 12 o'clock (-pi/2) where brand logos sit; scan 3, 6, 9, 10 (-5pi/6), and 2 (-pi/6) o'clock for chronographs.
  let lateralHits = 0;
  let hits = 0;
  const angles = [0, Math.PI / 2, Math.PI, -Math.PI / 6, (-5 * Math.PI) / 6];
  for (const angle of angles) {
    const cx = circle.cx + Math.cos(angle) * circle.radius * 0.42;
    const cy = circle.cy + Math.sin(angle) * circle.ry * 0.42;
    const ring = Math.min(circle.radius, circle.ry) * 0.155;
    let contrast = 0;
    let count = 0;
    for (let step = 0; step < 16; step++) {
      const theta = (step / 16) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(theta) * ring);
      const y = Math.round(cy + Math.sin(theta) * ring);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      const red = data[index];
      const blue = data[index + 2];
      const luma = (red + data[index + 1] + blue) / 3;
      count += 1;
      if (dialLuma < 120) {
        if (!isBlackDial && luma > dialLuma + 34) contrast += 1;
        else if (isBlackDial && luma > dialLuma + 46) contrast += 1;
      } else if (luma < dialLuma - 42 && luma < 180 && red < blue + 18) {
        contrast += 1;
      }
    }
    // Hour markers and dive-bezel numerals can hit a few sample points. A real
    // chronograph register has a visible circular track around most of its ring.
    const minRatio = dialLuma < 120 ? 0.58 : 0.55;
    if (count > 8 && contrast / count > minRatio) {
      hits += 1;
      if (Math.abs(Math.cos(angle)) > 0.4) lateralHits += 1;
    }
  }
  return lateralHits >= 1 && hits >= 2 ? hits : 0;
}

function isLeatherPixel(red: number, green: number, blue: number) {
  const luma = (red + green + blue) / 3;
  // Genuine brown/tan leather has stronger red-over-green slope than yellow/rose gold links.
  return luma > 28 && luma < 122 && red < 162 && red > green * 1.24 && green > blue + 6;
}

/** Pale calfskin lining. Rose gold is more orange, so its blue stays lower. */
function isLiningPixel(red: number, green: number, blue: number) {
  const luma = (red + green + blue) / 3;
  return luma > 135 && luma < 236 && blue > 110 && red - blue < 85 && red > green + 4 && green > blue + 4 && red < 252 && green > 135;
}

function peeledRatio(data: Uint8ClampedArray, width: number, height: number) {
  let opaque = 0;
  let total = 0;
  for (let y = 0; y < height; y += 3) {
    for (let x = 0; x < width; x += 3) {
      total += 1;
      if (!isSheet(data, (y * width + x) * 4)) opaque += 1;
    }
  }
  return total > 0 ? opaque / total : 1;
}

function findCircularWatchHead(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const minDim = Math.min(width, height);
  if (minDim < 60) return null;
  const lumaAt = (x: number, y: number) => {
    const cx = Math.min(width - 1, Math.max(0, x));
    const cy = Math.min(height - 1, Math.max(0, y));
    const idx = (cy * width + cx) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]] as const;
  };
  const colDiff = (a: readonly [number, number, number], b: readonly [number, number, number]) =>
    Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const rMin = Math.round(minDim * 0.16);
  const rMax = Math.round(minDim * 0.44);
  const scoreAt = (cx: number, cy: number, r: number) => {
    let radialSum = 0;
    let ringPrev: readonly [number, number, number] | null = null;
    let tangSum = 0;
    let count = 0;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      if (Math.abs(Math.sin(a)) > 0.88) continue;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const out = lumaAt(Math.round(cx + ca * (r + 3)), Math.round(cy + sa * (r + 3)));
      const inn = lumaAt(Math.round(cx + ca * (r - 3)), Math.round(cy + sa * (r - 3)));
      const rim = lumaAt(Math.round(cx + ca * r), Math.round(cy + sa * r));
      radialSum += colDiff(out, inn);
      if (ringPrev) tangSum += colDiff(rim, ringPrev);
      ringPrev = rim;
      count += 1;
    }
    if (count < 12) return 0;
    const meanRad = radialSum / count;
    const meanTang = tangSum / Math.max(1, count - 1);
    return meanRad - meanTang * 0.35;
  };
  let best: { score: number; cx: number; cy: number; r: number } | null = null;
  for (let cy = Math.round(height * 0.22); cy <= Math.round(height * 0.78); cy += 6) {
    for (let cx = Math.round(width * 0.16); cx <= Math.round(width * 0.84); cx += 6) {
      for (let r = rMin; r <= rMax; r += 4) {
        if (cx - r < 2 || cx + r > width - 2 || cy - r < 2 || cy + r > height - 2) continue;
        const score = scoreAt(cx, cy, r);
        if (!best || score > best.score) best = { score, cx, cy, r };
      }
    }
  }
  if (!best || best.score < 26) return null;
  let refined = best;
  for (let dy = -4; dy <= 4; dy += 2) {
    for (let dx = -4; dx <= 4; dx += 2) {
      for (let dr = -3; dr <= 3; dr += 1) {
        const cx = best.cx + dx;
        const cy = best.cy + dy;
        const r = best.r + dr;
        if (cx - r < 2 || cx + r > width - 2 || cy - r < 2 || cy + r > height - 2) continue;
        const score = scoreAt(cx, cy, r);
        if (score > refined.score) refined = { score, cx, cy, r };
      }
    }
  }
  const candidate: CircleRead = { kind: "round", cx: refined.cx, cy: refined.cy, radius: refined.r, ry: refined.r };
  const chrono = subdialCount(data, width, height, candidate) >= 2;
  return { ...candidate, kind: chrono ? "chrono" : "round" };
}

function hasWatchHeadInStrip(data: Uint8ClampedArray, width: number, height: number) {
  const peeled = dropBackdrop(data, width, height);
  const head = findCircularWatchHead(peeled, width, height);
  if (!head) return false;
  // A genuine circular watch head is solid throughout its interior disk (unlike a narrow straight bracelet strip).
  let interiorSolid = 0;
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2;
    const x = Math.min(width - 1, Math.max(0, Math.round(head.cx + Math.cos(a) * head.radius * 0.58)));
    const y = Math.min(height - 1, Math.max(0, Math.round(head.cy + Math.sin(a) * head.radius * 0.58)));
    if (!isSheet(peeled, (y * width + x) * 4)) interiorSolid += 1;
  }
  if (interiorSolid < 8) return false;
  const rowY = Math.min(height - 1, Math.max(0, Math.round(head.cy)));
  let rowLeft = width;
  let rowRight = 0;
  for (let x = 0; x < width; x += 1) {
    if (!isSheet(peeled, (rowY * width + x) * 4)) {
      if (x < rowLeft) rowLeft = x;
      if (x > rowRight) rowRight = x;
    }
  }
  if (rowRight - rowLeft + 1 < head.radius * 1.55) return false;
  // Verify full 4-quadrant circular bezel contrast (diagonal arcs distinguish a watch head from rectangular clasps).
  let hits = 0;
  for (let k = 0; k < 16; k += 1) {
    const a = (k / 16) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const ox = Math.min(width - 1, Math.max(0, Math.round(head.cx + ca * (head.radius + 3))));
    const oy = Math.min(height - 1, Math.max(0, Math.round(head.cy + sa * (head.radius + 3))));
    const ix = Math.min(width - 1, Math.max(0, Math.round(head.cx + ca * (head.radius - 3))));
    const iy = Math.min(height - 1, Math.max(0, Math.round(head.cy + sa * (head.radius - 3))));
    const oIdx = (oy * width + ox) * 4;
    const iIdx = (iy * width + ix) * 4;
    if (isSheet(peeled, iIdx)) continue;
    const d = Math.hypot(peeled[oIdx] - peeled[iIdx], peeled[oIdx + 1] - peeled[iIdx + 1], peeled[oIdx + 2] - peeled[iIdx + 2]);
    if (d > 30) hits += 1;
  }
  const box = foregroundBox(peeled, width, height);
  // A clasp sitting in a long bracelet is not the watch head. The band keeps going above and below it.
  if (box && head.cy - box.top > head.radius * 2 && box.bottom - head.cy > head.radius * 2) return false;
  return hits >= 10;
}

/** The smooth rose frame. The woven band ripples, and the polished highlights sit above this body. */
function squareWarmCaseHex(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const warm: number[][] = [];
  const x0 = Math.max(0, Math.round(circle.cx - circle.radius * 0.95));
  const x1 = Math.min(width - 1, Math.round(circle.cx + circle.radius * 0.95));
  const y0 = Math.max(0, Math.round(circle.cy - circle.ry * 0.95));
  const y1 = Math.min(height - 1, Math.round(circle.cy + circle.ry * 0.15));
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      if (luma < 105 || luma > 225) continue;
      if (red < blue + 16 || red < 110) continue;
      warm.push([red, green, blue]);
    }
  }
  return warm.length >= 12 ? pickTint(warm) ?? pickHex(warm) : null;
}

function smoothCaseHex(data: Uint8ClampedArray, width: number, height: number, _circle: CircleRead) {
  const samples: number[][] = [];
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const index = (y * width + x) * 4;
      const next = ((y + 1) * width + x) * 4;
      if (isSheet(data, index) || isSheet(data, next)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const ripple = Math.abs(luma - (data[next] + data[next + 1] + data[next + 2]) / 3);
      if (ripple > 5 || luma < 165 || luma > 185) continue;
      if (red - blue < 48 || green < blue + 8) continue;
      samples.push([red, green, blue]);
    }
  }
  if (samples.length < 16) return null;
  const warmest = samples
    .map((sample) => ({ sample, warm: sample[0] - sample[2] }))
    .sort((a, b) => b.warm - a.warm)
    .slice(0, Math.max(8, Math.floor(samples.length * 0.25)))
    .map((item) => item.sample);
  return pickRange(warmest, 0.2, 0.8);
}

function squareCaseAspect(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const half = Math.max(8, circle.radius);
  const x0 = Math.max(0, Math.round(width * 0.3));
  const x1 = Math.min(width - 1, Math.round(width * 0.7));
  const smooth = (y: number) => {
    let rip = 0;
    let n = 0;
    const row = Math.max(1, Math.min(height - 2, y));
    for (let x = x0; x <= x1; x += 2) {
      const index = (row * width + x) * 4;
      const next = ((row + 1) * width + x) * 4;
      if (isSheet(data, index) || isSheet(data, next)) continue;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      const lumaNext = (data[next] + data[next + 1] + data[next + 2]) / 3;
      rip += Math.abs(luma - lumaNext);
      n += 1;
    }
    // Hands on the dial ripple a little. The woven band ripples a lot.
    return n > 4 && rip / n < 14;
  };
  let top = Math.round(circle.cy);
  let bottom = top;
  for (let y = top; y >= 1; y -= 1) {
    if (!smooth(y)) break;
    top = y;
  }
  for (let y = bottom; y <= height - 2; y += 1) {
    if (!smooth(y)) break;
    bottom = y;
  }
  const span = bottom - top;
  const mid = Math.round((top + bottom) / 2);
  let left = width;
  let right = 0;
  for (let x = 0; x < width; x += 1) {
    if (isSheet(data, (mid * width + x) * 4)) continue;
    if (x < left) left = x;
    if (x > right) right = x;
  }
  const across = right - left;
  if (span < 12 || across < 12) return Math.min(1.5, Math.max(0.9, circle.ry / half));
  return Math.min(1.55, Math.max(0.9, span / across));
}

function squareDialBounds(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead): ClaspRect {
  const minX = Math.max(0, Math.round(circle.cx - circle.radius * 0.88));
  const maxX = Math.min(width - 1, Math.round(circle.cx + circle.radius * 0.88));
  const minY = Math.max(0, Math.round(circle.cy - circle.ry * 0.88));
  const maxY = Math.min(height - 1, Math.round(circle.cy + circle.ry * 0.88));
  const lumas: number[] = [];
  for (let y = Math.round(circle.cy - circle.ry * 0.35); y <= Math.round(circle.cy + circle.ry * 0.35); y += 2) {
    for (let x = Math.round(circle.cx - circle.radius * 0.35); x <= Math.round(circle.cx + circle.radius * 0.35); x += 2) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const idx = (y * width + x) * 4;
      lumas.push((data[idx] + data[idx + 1] + data[idx + 2]) / 3);
    }
  }
  lumas.sort((a, b) => a - b);
  const centerTone = lumas[Math.floor(lumas.length * 0.5)] ?? 180;
  const matches = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (isSheet(data, idx)) return false;
    const tone = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
    return Math.abs(tone - centerTone) < 42;
  };
  let left = Math.round(circle.cx - circle.radius * 0.72);
  let right = Math.round(circle.cx + circle.radius * 0.72);
  let top = Math.round(circle.cy - circle.ry * 0.72);
  let bottom = Math.round(circle.cy + circle.ry * 0.72);
  for (let x = Math.round(circle.cx); x >= minX; x--) {
    if (!matches(x, Math.round(circle.cy)) && !matches(x, Math.round(circle.cy - circle.ry * 0.25))) {
      left = x + 2;
      break;
    }
  }
  for (let x = Math.round(circle.cx); x <= maxX; x++) {
    if (!matches(x, Math.round(circle.cy)) && !matches(x, Math.round(circle.cy - circle.ry * 0.25))) {
      right = x - 2;
      break;
    }
  }
  for (let y = Math.round(circle.cy); y >= minY; y--) {
    if (!matches(Math.round(circle.cx), y) && !matches(Math.round(circle.cx - circle.radius * 0.2), y)) {
      top = y + 2;
      break;
    }
  }
  for (let y = Math.round(circle.cy); y <= maxY; y++) {
    if (!matches(Math.round(circle.cx), y) && !matches(Math.round(circle.cx - circle.radius * 0.2), y)) {
      bottom = y - 2;
      break;
    }
  }
  if (right - left < circle.radius * 0.6 || bottom - top < circle.ry * 0.6) {
    return {
      left: circle.cx - circle.radius * 0.72,
      right: circle.cx + circle.radius * 0.72,
      top: circle.cy - circle.ry * 0.72,
      bottom: circle.cy + circle.ry * 0.72,
    };
  }
  return { left, right, top, bottom };
}

function detectMatteStrap(
  front: (CanvasImageSource & { width: number; height: number }) | null,
  back: (CanvasImageSource & { width: number; height: number }) | null,
  strip: (CanvasImageSource & { width: number; height: number }) | null,
): string | null {
  for (const photo of [strip, front, back]) {
    if (!photo) continue;
    const read = sampleImage(photo);
    const data = dropBackdrop(withoutCase(read.data, read.width, read.height), read.width, read.height);
    let bandData = data;
    let bandW = read.width;
    let bandH = read.height;
    if (photo !== strip) {
      const peeled = dropBackdrop(read.data, read.width, read.height);
      const circle = resolveFrontCircle(read.data, read.width, read.height);
      const sub = underCase(peeled, read.width, read.height, circle);
      if (!sub) continue;
      bandData = sub.data;
      bandW = sub.width;
      bandH = sub.height;
    } else if (!hasCleanBackdrop(read.data, read.width, read.height)) {
      continue;
    }
    const box = foregroundBox(bandData, bandW, bandH);
    if (!box || box.w < 12 || box.h < 12) continue;
    const vertical = box.h >= box.w;
    const pitch = measurePitch(bandData, bandW, bandH, box, vertical);
    if (pitch && pitch >= 0.14) continue;
    const outerLumas: number[] = [];
    const midLumas: number[] = [];
    const samples: number[][] = [];
    let brightMetal = 0;
    let microRipple = 0;
    let rippleCount = 0;
    for (let y = box.top + 2; y <= box.bottom - 2; y += 2) {
      let prev = -1;
      for (let x = box.left + 2; x <= box.right - 2; x += 2) {
        const idx = (y * bandW + x) * 4;
        if (isSheet(bandData, idx)) {
          prev = -1;
          continue;
        }
        const r = bandData[idx];
        const g = bandData[idx + 1];
        const b = bandData[idx + 2];
        const luma = (r + g + b) / 3;
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        const across = vertical ? (x - box.left) / Math.max(1, box.w) : (y - box.top) / Math.max(1, box.h);
        if (across < 0.18 || across > 0.82) outerLumas.push(luma);
        else if (across > 0.3 && across < 0.7) {
          if (isLiningPixel(r, g, b)) continue;
          midLumas.push(luma);
          samples.push([r, g, b]);
          if (luma > 185 && spread < 26) brightMetal += 1;
          if (prev >= 0) {
            microRipple += Math.abs(luma - prev);
            rippleCount += 1;
          }
          prev = luma;
        }
      }
    }
    if (samples.length < 28 || outerLumas.length < 8 || midLumas.length < 8) continue;
    outerLumas.sort((a, b) => a - b);
    midLumas.sort((a, b) => a - b);
    const outerMed = outerLumas[Math.floor(outerLumas.length * 0.5)];
    const midMed = midLumas[Math.floor(midLumas.length * 0.5)];
    const p10 = midLumas[Math.floor(midLumas.length * 0.1)];
    const p92 = midLumas[Math.floor(midLumas.length * 0.92)];
    const meanRipple = rippleCount > 0 ? microRipple / rippleCount : 99;
    const metalSpecFrac = brightMetal / samples.length;
    // Reject metallic mesh/steel rails: bright outer rails flanking dark center, high specular glint, or high wire ripple.
    if (Math.abs(outerMed - midMed) > 30 || p92 - p10 > 74 || meanRipple > 11 || metalSpecFrac > 0.16) continue;
    // Reject neutral mid/light silver steel even if smooth; accept matte black/charcoal, brown/tan, or dyed matte colors.
    const roughTone = pickRange(samples, 0.28, 0.56);
    if (!roughTone) continue;
    const roughParts = rgb(roughTone);
    const roughLuma = roughParts ? (roughParts[0] + roughParts[1] + roughParts[2]) / 3 : 255;
    const roughSpread = roughParts ? Math.max(...roughParts) - Math.min(...roughParts) : 99;
    const tone = roughLuma < 78 && roughSpread < 26 ? pickRange(samples, 0.08, 0.26) ?? roughTone : roughTone;
    const rgbTone = rgb(tone);
    if (!rgbTone) continue;
    const spreadTone = Math.max(...rgbTone) - Math.min(...rgbTone);
    const lumaTone = (rgbTone[0] + rgbTone[1] + rgbTone[2]) / 3;
    if (lumaTone > 76 && spreadTone < 22) continue;
    // Warm brown/tan/gold straps are either classified by leatherBandHex or are metallic gold/rose-gold meshes.
    if (rgbTone[0] > rgbTone[2] + 10 && rgbTone[0] > rgbTone[1]) continue;
    // A blue band is mesh, including where the wires read smooth. It is not a hide.
    if (rgbTone[2] > rgbTone[0] + 10 && rgbTone[2] > 55) continue;
    return tone;
  }
  return null;
}

function leatherBandHex(raw: Uint8ClampedArray, width: number, height: number) {
  const data = dropBackdrop(raw, width, height);
  const circle = caseCircle(data, width, height);
  const outside = circle.radius * 1.12;
  const samples: number[][] = [];
  let brightOrSteel = 0;
  let totalOutside = 0;
  let ring = 0;
  let ringLeather = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const dx = x - circle.cx;
      const dy = y - circle.cy;
      const dist = Math.hypot(dx, dy);
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      if (dist > circle.radius * 0.82 && dist < circle.radius * 1.05) {
        ring += 1;
        if (isLeatherPixel(r, g, b)) ringLeather += 1;
      }
      if (dist < outside) continue;
      totalOutside += 1;
      const luma = (r + g + b) / 3;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      if (spread < 18 || luma > 138) brightOrSteel += 1;
      if (!isLeatherPixel(r, g, b)) continue;
      samples.push([r, g, b]);
    }
  }
  // Metal two-tone or all-gold bracelets have abundant bright gold/steel highlights on the strap; matte leather straps do not.
  if (samples.length < 48 || (totalOutside > 0 && brightOrSteel / totalOutside > 0.34) || (ring > 20 && ringLeather / ring > 0.35)) {
    return null;
  }
  return pickRange(samples, 0.14, 0.42);
}

function leatherHex(data: Uint8ClampedArray, width: number, height: number) {
  const samples: number[][] = [];
  for (let y = 0; y < height; y += 3) {
    for (let x = 0; x < width; x += 3) {
      const index = (y * width + x) * 4;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      if (!isLeatherPixel(r, g, b)) continue;
      samples.push([r, g, b]);
    }
  }
  if (samples.length < 12) return null;
  return pickRange(samples, 0.14, 0.42);
}

function outsideLeatherHex(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const samples: number[][] = [];
  const hide: number[][] = [];
  const keepOut = circle.radius * 0.94;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (Math.hypot(x - circle.cx, y - circle.cy) < keepOut) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      const luma = (r + g + b) / 3;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      // Black or charcoal hide. The pale lining is a different colour and must not replace it.
      if (luma > 18 && luma < 68 && spread < 26) hide.push([r, g, b]);
      if (!isLeatherPixel(r, g, b)) continue;
      samples.push([r, g, b]);
    }
  }
  if (hide.length > 80 && hide.length > samples.length * 2) return pickRange(hide, 0.1, 0.32);
  if (samples.length < 24) return null;
  return pickRange(samples, 0.14, 0.42);
}

function innerLeatherHex(data: Uint8ClampedArray, width: number, height: number) {
  const samples: number[][] = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      if (!isLiningPixel(r, g, b)) continue;
      samples.push([r, g, b]);
    }
  }
  if (samples.length < 64) return null;
  const tone = pickRange(samples, 0.2, 0.48);
  if (!tone) return null;
  const parts = rgb(tone);
  if (!parts || !isLiningPixel(parts[0], parts[1], parts[2])) return null;
  return tone;
}

/** The crown cap, when the photo shows the end and its mark. A side-on crown is a thin bar and is left alone. */
function crownCap(image: CanvasImageSource & { width: number; height: number }) {
  const read = sampleImage(image);
  const { data, width, height } = read;
  const minDim = Math.min(width, height);
  if (minDim < 40) return null;
  const seen = new Uint8Array(width * height);
  const metalAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    if (isSheet(data, index)) return false;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const luma = (red + green + blue) / 3;
    const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
    if (luma < 120 || luma > 235) return false;
    if (isLiningPixel(red, green, blue)) return false;
    return (red > blue + 28 && red > 140 && spread > 22) || (spread < 20 && luma > 145 && luma < 210);
  };
  let best: { left: number; right: number; top: number; bottom: number; span: number } | null = null;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const start = y * width + x;
      if (seen[start] || !metalAt(x, y)) continue;
      const stack: [number, number][] = [[x, y]];
      seen[start] = 1;
      let left = x;
      let right = x;
      let top = y;
      let bottom = y;
      let count = 0;
      let lumaSum = 0;
      let ink = 0;
      let core = 0;
      while (stack.length > 0 && count < 2500) {
        const next = stack.pop();
        if (!next) break;
        const [cx, cy] = next;
        count += 1;
        if (cx < left) left = cx;
        if (cx > right) right = cx;
        if (cy < top) top = cy;
        if (cy > bottom) bottom = cy;
        const index = (cy * width + cx) * 4;
        lumaSum += (data[index] + data[index + 1] + data[index + 2]) / 3;
        for (const [dx, dy] of [
          [2, 0],
          [-2, 0],
          [0, 2],
          [0, -2],
        ] as const) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const ni = ny * width + nx;
          if (seen[ni] || !metalAt(nx, ny)) continue;
          seen[ni] = 1;
          stack.push([nx, ny]);
        }
      }
      const spanX = right - left;
      const spanY = bottom - top;
      const span = Math.max(spanX, spanY);
      if (count < 12 || span < minDim * 0.04 || span > minDim * 0.18) continue;
      const aspect = spanX / Math.max(1, spanY);
      if (aspect < 0.7 || aspect > 1.45) continue;
      if (lumaSum / count < 145) continue;
      const midX = (left + right) / 2;
      const midY = (top + bottom) / 2;
      const rad = span * 0.34;
      for (let py = top; py <= bottom; py += 2) {
        for (let px = left; px <= right; px += 2) {
          if (Math.hypot(px - midX, py - midY) > rad) continue;
          const index = (py * width + px) * 4;
          core += 1;
          if ((data[index] + data[index + 1] + data[index + 2]) / 3 < 145) ink += 1;
        }
      }
      if (core < 8 || ink / core < 0.06 || ink / core > 0.5) continue;
      if (!best || span > best.span) best = { left, right, top, bottom, span };
    }
  }
  if (!best) return null;
  const pad = best.span * 0.08;
  const midX = (best.left + best.right) / 2;
  const midY = (best.top + best.bottom) / 2;
  const half = best.span / 2 + pad;
  return cropRect(image, width, height, {
    left: Math.max(0, midX - half),
    right: Math.min(width - 1, midX + half),
    top: Math.max(0, midY - half),
    bottom: Math.min(height - 1, midY + half),
  });
}

function leatherPatch(
  image: CanvasImageSource & { width: number; height: number },
  data: Uint8ClampedArray,
  sampleWidth: number,
  sampleHeight: number,
) {
  let best = 0;
  let bestX = 0;
  let bestY = 0;
  for (let y = 2; y < sampleHeight - 2; y += 2) {
    let run = 0;
    let start = 0;
    for (let x = 0; x < sampleWidth; x++) {
      const index = (y * sampleWidth + x) * 4;
      if (isLeatherPixel(data[index], data[index + 1], data[index + 2])) {
        if (run === 0) start = x;
        run += 1;
        if (run > best) {
          best = run;
          bestX = start;
          bestY = y;
        }
      } else {
        run = 0;
      }
    }
  }
  if (best < 16) return null;
  const scaleX = image.width / sampleWidth;
  const scaleY = image.height / sampleHeight;
  const cropW = Math.max(8, best * 0.7);
  const sx = (bestX + best * 0.15) * scaleX;
  const sy = Math.max(0, (bestY - 18) * scaleY);
  const sw = cropW * scaleX;
  const sh = 40 * scaleY;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function warmBucklePixel(red: number, green: number, blue: number) {
  const luma = (red + green + blue) / 3;
  // Bright rose-gold hardware shares red-over-blue luminance with pale beige calfskin lining,
  // so exempt vivid warm metallic rose-gold highlights from the matte-lining exclusion.
  const roseGoldHighlight = red >= 224 && red > blue + 24 && red - green >= 22 && luma > 165 && luma < 240;
  if (!roseGoldHighlight && isLiningPixel(red, green, blue)) return false;
  return red > blue + 18 && red > 130 && luma > 110 && luma < 238;
}

function buckleMetalPixel(red: number, green: number, blue: number) {
  if (warmBucklePixel(red, green, blue)) return true;
  if (isLeatherPixel(red, green, blue) || isLiningPixel(red, green, blue)) return false;
  const luma = (red + green + blue) / 3;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return spread < 20 && luma > 160 && luma < 238;
}

/** The rose-gold or steel buckle is the hardware farthest from the case, out on the strap. */
function buckleHardware(image: CanvasImageSource & { width: number; height: number }) {
  const read = sampleImage(image);
  const data = read.data;
  const width = read.width;
  const height = read.height;
  const solid = solidCase(data, width, height);
  const disc =
    solid.radius > Math.min(width, height) * 0.32
      ? (metalDisc(data, width, height) ?? brightDisc(data, width, height) ?? findCircularWatchHead(data, width, height) ?? darkDialCircle(data, width, height))
      : null;
  const circle = disc && disc.radius > 8 ? disc : solid;
  const limit = circle.radius * circle.radius * 1.08;
  let farX = 0;
  let farY = 0;
  let farD = 0;
  const hasWarmCluster = (cx: number, cy: number) => {
    let hits = 0;
    for (let oy = Math.max(0, cy - 6); oy <= Math.min(height - 1, cy + 6); oy += 2) {
      for (let ox = Math.max(0, cx - 6); ox <= Math.min(width - 1, cx + 6); ox += 2) {
        const oi = (oy * width + ox) * 4;
        if (isSheet(data, oi)) continue;
        if (warmBucklePixel(data[oi], data[oi + 1], data[oi + 2])) hits += 1;
      }
    }
    return hits >= 4;
  };
  const hasSteelCluster = (cx: number, cy: number) => {
    let hits = 0;
    for (let oy = Math.max(0, cy - 6); oy <= Math.min(height - 1, cy + 6); oy += 2) {
      for (let ox = Math.max(0, cx - 6); ox <= Math.min(width - 1, cx + 6); ox += 2) {
        const oi = (oy * width + ox) * 4;
        if (isSheet(data, oi)) continue;
        if (buckleMetalPixel(data[oi], data[oi + 1], data[oi + 2])) hits += 1;
      }
    }
    return hits >= 9;
  };
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const dx = x - circle.cx;
      const dy = y - circle.cy;
      const dist = dx * dx + dy * dy;
      if (dist < limit || dist <= farD) continue;
      if (!warmBucklePixel(data[index], data[index + 1], data[index + 2])) continue;
      if (!hasWarmCluster(x, y)) continue;
      farD = dist;
      farX = x;
      farY = y;
    }
  }
  if (farD < limit) {
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const index = (y * width + x) * 4;
        if (isSheet(data, index)) continue;
        const dx = x - circle.cx;
        const dy = y - circle.cy;
        const dist = dx * dx + dy * dy;
        if (dist < limit || dist <= farD) continue;
        if (!buckleMetalPixel(data[index], data[index + 1], data[index + 2])) continue;
        if (!hasSteelCluster(x, y)) continue;
        farD = dist;
        farX = x;
        farY = y;
      }
    }
  }
  if (farD < limit) return null;
  const reach = Math.min(width, height) * 0.3;
  const reach2 = reach * reach;
  let left = width;
  let right = 0;
  let top = height;
  let bottom = 0;
  let count = 0;
  for (let y = Math.max(0, farY - reach); y <= Math.min(height - 1, farY + reach); y += 2) {
    for (let x = Math.max(0, farX - reach); x <= Math.min(width - 1, farX + reach); x += 2) {
      const dx = x - farX;
      const dy = y - farY;
      if (dx * dx + dy * dy > reach2) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      if (!buckleMetalPixel(data[index], data[index + 1], data[index + 2])) continue;
      count += 1;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (count < 24 || right - left < 12 || bottom - top < 12) return null;
  return { data, width, height, left, right, top, bottom };
}

/** A pin buckle is a metal frame. Leather shows through the middle. A folding plate is solid metal. */
function openPinBuckle(image: CanvasImageSource & { width: number; height: number }) {
  const box = buckleHardware(image);
  if (!box) return false;
  const spanX = box.right - box.left;
  const spanY = box.bottom - box.top;
  let hole = 0;
  let leatherHole = 0;
  let total = 0;
  const x0 = box.left + spanX * 0.25;
  const x1 = box.right - spanX * 0.25;
  const y0 = box.top + spanY * 0.25;
  const y1 = box.bottom - spanY * 0.25;
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const index = (Math.round(y) * box.width + Math.round(x)) * 4;
      if (isSheet(box.data, index)) continue;
      const r = box.data[index];
      const g = box.data[index + 1];
      const b = box.data[index + 2];
      const luma = (r + g + b) / 3;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      total += 1;
      if (!buckleMetalPixel(r, g, b)) {
        hole += 1;
        if (isLeatherPixel(r, g, b) || isLiningPixel(r, g, b) || (luma < 105 && spread < 26)) leatherHole += 1;
      }
    }
  }
  return total > 8 && hole / total > 0.3 && leatherHole / total > 0.2;
}

/** The name is engraved on one bar of the frame, not across a solid plate. */
function buckleBarMark(image: CanvasImageSource & { width: number; height: number }) {
  const box = buckleHardware(image);
  if (!box) return null;
  const spanX = box.right - box.left;
  const spanY = box.bottom - box.top;
  const strips = [
    { left: box.left, right: box.left + spanX * 0.24, top: box.top, bottom: box.bottom },
    { left: box.right - spanX * 0.24, right: box.right, top: box.top, bottom: box.bottom },
    { left: box.left, right: box.right, top: box.top, bottom: box.top + spanY * 0.24 },
    { left: box.left, right: box.right, top: box.bottom - spanY * 0.24, bottom: box.bottom },
  ];
  let best: (typeof strips)[number] | null = null;
  let bestInk = 0;
  for (const strip of strips) {
    let ink = 0;
    let metal = 0;
    for (let y = strip.top; y <= strip.bottom; y += 2) {
      for (let x = strip.left; x <= strip.right; x += 2) {
        const index = (Math.round(y) * box.width + Math.round(x)) * 4;
        if (isSheet(box.data, index)) continue;
        const red = box.data[index];
        const green = box.data[index + 1];
        const blue = box.data[index + 2];
        if (!warmBucklePixel(red, green, blue)) continue;
        metal += 1;
        if ((red + green + blue) / 3 < 150) ink += 1;
      }
    }
    if (metal < 6) continue;
    const score = ink / metal;
    if (score > bestInk) {
      bestInk = score;
      best = strip;
    }
  }
  if (!best || bestInk < 0.05) return null;
  const cropped = cropRect(image, box.width, box.height, best);
  if (!cropped) return null;
  return cropped.height > cropped.width ? turnPortrait90(cropped) : cropped;
}

/** The letter on a pin buckle sits on the leather tab just past the frame, not on a folding plate. */
function tangTabMark(image: CanvasImageSource & { width: number; height: number }) {
  const box = buckleHardware(image);
  if (!box) return null;
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  const ux = cx - box.width / 2;
  const uy = cy - box.height / 2;
  const len = Math.hypot(ux, uy) || 1;
  const dx = ux / len;
  const dy = uy / len;
  const span = Math.max(box.right - box.left, box.bottom - box.top);
  let bestX = -1;
  let bestY = -1;
  let best = 0;
  for (let t = span * 0.42; t <= span * 1.05; t += 2) {
    const x = Math.round(cx + dx * t);
    const y = Math.round(cy + dy * t);
    if (x < 6 || y < 6 || x >= box.width - 6 || y >= box.height - 6) continue;
    let metal = 0;
    let leather = 0;
    for (let oy = -8; oy <= 8; oy += 2) {
      for (let ox = -8; ox <= 8; ox += 2) {
        const index = ((y + oy) * box.width + (x + ox)) * 4;
        const red = box.data[index];
        const green = box.data[index + 1];
        const blue = box.data[index + 2];
        if (isLeatherPixel(red, green, blue)) leather += 1;
        else if (buckleMetalPixel(red, green, blue)) metal += 1;
      }
    }
    if (metal >= 3 && leather >= 4 && metal > best) {
      best = metal;
      bestX = x;
      bestY = y;
    }
  }
  if (bestX < 0) return null;
  const pad = Math.max(8, Math.round(span * 0.18));
  return cropRect(image, box.width, box.height, {
    left: Math.max(0, bestX - pad),
    right: Math.min(box.width - 1, bestX + pad),
    top: Math.max(0, bestY - pad),
    bottom: Math.min(box.height - 1, bestY + pad),
  });
}

function leatherClaspPlate(image: CanvasImageSource & { width: number; height: number }) {
  const longest = Math.max(image.width, image.height);
  const fit = Math.min(1, 420 / longest);
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const scratchCtx = scratch.getContext("2d", { willReadFrequently: true });
  if (!scratchCtx) return null;
  scratchCtx.drawImage(image, 0, 0, width, height);
  const data = scratchCtx.getImageData(0, 0, width, height).data;
  const circle = solidCase(data, width, height);
  const limit2 = circle.radius * circle.radius * 0.72;
  const leatherAt = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const index = (y * width + x) * 4;
    return isLeatherPixel(data[index], data[index + 1], data[index + 2]);
  };
  const winW = Math.max(16, Math.round(width * 0.062));
  const winH = Math.max(18, Math.round(height * 0.088));
  let best: { score: number; x: number; y: number } | null = null;
  for (let y0 = Math.round(height * 0.72); y0 <= height - winH - 2; y0 += 2) {
    for (let x0 = Math.round(width * 0.2); x0 <= width - winW - Math.round(width * 0.2); x0 += 2) {
      const midX = x0 + winW / 2;
      const midY = y0 + winH / 2;
      const dx = midX - circle.cx;
      const dy = midY - circle.cy;
      if (dx * dx + dy * dy < limit2) continue;
      let steel = 0;
      let ink = 0;
      let lining = 0;
      let sheetPx = 0;
      let count = 0;
      const lumas: number[] = [];
      for (let y = y0; y < y0 + winH; y += 2) {
        for (let x = x0; x < x0 + winW; x += 2) {
          const index = (y * width + x) * 4;
          count += 1;
          if (data[index + 3] < 128 || isSheet(data, index)) {
            sheetPx += 1;
            continue;
          }
          const r = data[index];
          const g = data[index + 1];
          const b = data[index + 2];
          if (isLiningPixel(r, g, b)) lining += 1;
          const luma = (r + g + b) / 3;
          const spread = Math.max(r, g, b) - Math.min(r, g, b);
          lumas.push(luma);
          if (luma > 165 && luma < 242 && spread < 22) steel += 1;
          if (luma > 35 && luma < 145 && spread < 24) ink += 1;
        }
      }
      if (sheetPx > count * 0.1 || lining > count * 0.08 || steel < count * 0.72) continue;
      lumas.sort((a, b) => a - b);
      const plateTone = lumas[Math.floor(lumas.length * 0.7)] ?? 200;
      // Reject windows crossed by the horizontal fold groove between the convex bridge and flat logo pad.
      let groove = false;
      for (let y = y0; y < y0 + winH; y += 2) {
        let dark = 0;
        let cols = 0;
        for (let x = x0; x < x0 + winW; x += 2) {
          const index = (y * width + x) * 4;
          cols += 1;
          if ((data[index] + data[index + 1] + data[index + 2]) / 3 < plateTone - 28) dark += 1;
        }
        if (cols > 4 && dark / cols > 0.45) {
          groove = true;
          break;
        }
      }
      if (groove) continue;
      let left = 0;
      let right = 0;
      for (let y = y0; y < y0 + winH; y += 3) {
        if (leatherAt(x0 - 10, y) || leatherAt(x0 - 18, y)) left += 1;
        if (leatherAt(x0 + winW + 10, y) || leatherAt(x0 + winW + 18, y)) right += 1;
      }
      if (left < 1 || right < 1) continue;
      const score = steel - ink * 2 + (left + right) * 4 + (y0 > height * 0.8 ? 16 : 0);
      if (!best || score > best.score) best = { score, x: x0, y: y0 };
    }
  }
  if (!best) return null;
  let plateLeft = best.x;
  let plateRight = best.x + winW;
  let plateTop = best.y;
  let plateBottom = best.y + winH;
  const steelAt = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const index = (y * width + x) * 4;
    if (data[index + 3] < 128 || isSheet(data, index)) return false;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const luma = (red + green + blue) / 3;
    const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
    return luma > 165 && luma < 242 && spread < 22;
  };
  for (let step = 0; step < 48; step += 1) {
    const grow = (edge: "left" | "right" | "top" | "bottom") => {
      const horizontal = edge === "left" || edge === "right";
      const at = edge === "left" ? plateLeft - 2 : edge === "right" ? plateRight + 2 : edge === "top" ? plateTop - 2 : plateBottom + 2;
      const start = horizontal ? plateTop : plateLeft;
      const end = horizontal ? plateBottom : plateRight;
      let hits = 0;
      let seen = 0;
      for (let cursor = start; cursor < end; cursor += 2) {
        seen += 1;
        if (horizontal ? steelAt(at, cursor) : steelAt(cursor, at)) hits += 1;
      }
      if (seen > 2 && hits / seen > 0.7) {
        if (edge === "left") plateLeft = at;
        if (edge === "right") plateRight = at;
        if (edge === "top") plateTop = at;
        if (edge === "bottom") plateBottom = at;
      }
    };
    grow("left");
    grow("right");
    grow("top");
    grow("bottom");
  }
  const plateW = plateRight - plateLeft;
  const plateH = plateBottom - plateTop;
  if (plateW < width * 0.16 || plateH < height * 0.1 || plateW < plateH * 1.15) return null;
  const insetX = Math.max(2, Math.round(winW * 0.14));
  const insetY = Math.max(2, Math.round(winH * 0.16));
  const cropped = cropRect(image, width, height, {
    left: best.x + insetX,
    right: Math.min(width - 1, best.x + winW - insetX),
    top: best.y + insetY,
    bottom: Math.min(height - 1, best.y + winH - insetY),
  });
  if (!cropped) return null;
  const clean = sanitizeClaspCrop(cropped);
  const cCtx = clean.getContext("2d", { willReadFrequently: true });
  if (cCtx) {
    const img = cCtx.getImageData(0, 0, clean.width, clean.height);
    const px = img.data;
    const vals: number[] = [];
    for (let i = 0; i < px.length; i += 16) vals.push((px[i] + px[i + 1] + px[i + 2]) / 3);
    vals.sort((a, b) => a - b);
    const base = vals[Math.floor(vals.length * 0.65)] ?? 200;
    for (let y = 0; y < clean.height; y += 1) {
      const inCoreY = y >= clean.height * 0.14 && y <= clean.height * 0.86;
      for (let x = 0; x < clean.width; x += 1) {
        const i = (y * clean.width + x) * 4;
        const l = (px[i] + px[i + 1] + px[i + 2]) / 3;
        const inCoreX = x >= clean.width * 0.14 && x <= clean.width * 0.86;
        if (!inCoreX || !inCoreY) {
          if (base - l > 18) {
            px[i] = Math.round(base);
            px[i + 1] = Math.round(base);
            px[i + 2] = Math.round(base);
          }
          continue;
        }
        if (base - l >= 11 && base - l <= 36) {
          px[i] = Math.round(px[i] * 0.68);
          px[i + 1] = Math.round(px[i + 1] * 0.68);
          px[i + 2] = Math.round(px[i + 2] * 0.68);
        }
      }
    }
    cCtx.putImageData(img, 0, 0);
  }
  const oriented = clean.height > clean.width * 1.05 ? turnPortrait90(clean, Math.PI / 2) : clean;
  return fitClaspCanvas(oriented);
}

function hasSidePushers(data: Uint8ClampedArray, width: number, height: number, face: CircleRead) {
  const reach: number[] = [];
  for (let angle = -0.84; angle <= 0.841; angle += 0.04) {
    let far = face.radius * 0.92;
    let seenMetal = false;
    for (let r = face.radius * 0.92; r <= face.radius * 1.52; r += 1) {
      const x = Math.round(face.cx + Math.cos(angle) * r);
      const y = Math.round(face.cy + Math.sin(angle) * r);
      if (x < 0 || y < 0 || x >= width || y >= height) break;
      const idx = (y * width + x) * 4;
      if (isSheet(data, idx)) {
        if (seenMetal) break;
        continue;
      }
      seenMetal = true;
      far = r;
    }
    reach.push(far);
  }
  if (reach.length < 9) return false;
  const minProm = Math.max(2.2, face.radius * 0.035);
  let peaks = 0;
  for (let i = 1; i < reach.length - 1; i++) {
    if (reach[i] < reach[i - 1] || reach[i] <= reach[i + 1]) continue;
    let leftMin = reach[i];
    for (let l = i - 1; l >= Math.max(0, i - 8); l--) leftMin = Math.min(leftMin, reach[l]);
    let rightMin = reach[i];
    for (let r = i + 1; r <= Math.min(reach.length - 1, i + 8); r++) rightMin = Math.min(rightMin, reach[r]);
    if (reach[i] - Math.max(leftMin, rightMin) >= minProm) peaks += 1;
  }
  return peaks >= 3;
}

function dialPixelBright(data: Uint8ClampedArray, index: number) {
  if (isSheet(data, index)) return false;
  const red = data[index];
  const green = data[index + 1];
  const blue = data[index + 2];
  const luma = (red + green + blue) / 3;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return luma >= 168 && spread <= 34 && !(red > green + 8 && red > blue + 8);
}

function dialPixelDark(data: Uint8ClampedArray, index: number) {
  if (isSheet(data, index)) return false;
  const red = data[index];
  const green = data[index + 1];
  const blue = data[index + 2];
  const luma = (red + green + blue) / 3;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return luma < 70 && spread < 28;
}

function faceIsDisk(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  face: CircleRead,
  match: (data: Uint8ClampedArray, index: number) => boolean,
) {
  const aspect = face.ry / Math.max(1, face.radius);
  if (aspect < 0.82 || aspect > 1.22) return false;
  const filled = (fx: number, fy: number) => {
    let hit = 0;
    let seen = 0;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const x = Math.round(face.cx + fx * face.radius + dx);
        const y = Math.round(face.cy + fy * face.ry + dy);
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        seen += 1;
        if (match(data, (y * width + x) * 4)) hit += 1;
      }
    }
    return seen > 0 && hit / seen > 0.55;
  };
  const edges = [[0, -0.62], [0, 0.62], [-0.62, 0], [0.62, 0]].filter(([x, y]) => filled(x, y)).length;
  const corners = [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].filter(([x, y]) => filled(x, y)).length;
  return edges >= 3 && corners === 0;
}

/** Bronze or steel in the four corners of the case box. A round case is already empty there. */
function squareCaseMetal(data: Uint8ClampedArray, width: number, height: number, box: CircleRead) {
  if (box.radius < 12) return false;
  let metal = 0;
  let seen = 0;
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    let hit = false;
    let visible = false;
    for (const scale of [0.78, 0.92]) {
      const x = Math.round(box.cx + sx * box.radius * scale);
      const y = Math.round(box.cy + sy * box.radius * scale);
      if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
      visible = true;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma > 220 && spread < 18) continue;
      if (isLeatherPixel(red, green, blue)) continue;
      if (luma > 72) hit = true;
    }
    if (visible) seen += 1;
    if (hit) metal += 1;
  }
  return seen >= 3 && metal >= 3;
}

/** Metal sitting in the dial's square corners is a square case. A round case has already ended there. */
function metalFrameAround(data: Uint8ClampedArray, width: number, height: number, face: CircleRead) {
  let metal = 0;
  let seen = 0;
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const x = Math.round(face.cx + sx * face.radius * 0.96);
    const y = Math.round(face.cy + sy * face.ry * 0.96);
    if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
    seen += 1;
    const index = (y * width + x) * 4;
    if (isSheet(data, index)) continue;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const luma = (red + green + blue) / 3;
    const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
    if (luma > 214 && spread < 20) continue;
    if (isLeatherPixel(red, green, blue)) continue;
    if (luma > 55) metal += 1;
  }
  if (seen < 3) return true;
  return metal >= 2;
}

function circularDialInside(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const faces = [whiteDialCircle(data, width, height), darkDialCircle(data, width, height)];
  for (const face of faces) {
    if (!face) continue;
    const match = face === faces[0] ? dialPixelBright : dialPixelDark;
    if (!faceIsDisk(data, width, height, face, match)) continue;
    if (metalFrameAround(data, width, height, face)) continue;
    return {
      ...face,
      kind: subdialCount(data, width, height, face) >= 2 ? "chrono" : "round",
      ry: (face.radius + face.ry) / 2,
      radius: (face.radius + face.ry) / 2,
    };
  }
  return null;
}

/** Past the flat side a square is still metal at the corners. A round case has already ended. */
function squareCorners(data: Uint8ClampedArray, width: number, height: number, box: CircleRead) {
  let corners = 0;
  let cornerMetal = 0;
  let sides = 0;
  let sideGone = 0;
  const reach = box.radius * 1.12;
  for (let step = 0; step < 48; step += 1) {
    const angle = (step / 48) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = Math.round(box.cx + cos * reach);
    const y = Math.round(box.cy + sin * reach);
    let metal = false;
    if (x >= 0 && y >= 0 && x < width && y < height) {
      const index = (y * width + x) * 4;
      if (!isSheet(data, index)) {
        const red = data[index];
        const green = data[index + 1];
        const blue = data[index + 2];
        if (!isLeatherPixel(red, green, blue) && (red + green + blue) / 3 > 45) metal = true;
      }
    }
    if (Math.abs(Math.abs(cos) - Math.abs(sin)) < 0.28) {
      corners += 1;
      if (metal) cornerMetal += 1;
    }
    if (Math.abs(cos) > 0.92 || Math.abs(sin) > 0.92) {
      sides += 1;
      if (!metal) sideGone += 1;
    }
  }
  return corners >= 6 && sides >= 4 && cornerMetal / corners > 0.55 && sideGone / sides > 0.5;
}

function resolveFrontCircle(data: Uint8ClampedArray, width: number, height: number): CircleRead {
  const peeled = dropBackdrop(data, width, height);
  const found = caseCircle(peeled, width, height);
  let hollow = 0;
  let disk = 0;
  if (found.radius > Math.min(width, height) * 0.36) {
    for (let dy = -Math.round(found.radius * 0.65); dy <= Math.round(found.radius * 0.65); dy += 4) {
      for (let dx = -Math.round(found.radius * 0.65); dx <= Math.round(found.radius * 0.65); dx += 4) {
        if (dx * dx + dy * dy > found.radius * found.radius * 0.42) continue;
        const px = Math.min(width - 1, Math.max(0, Math.round(found.cx + dx)));
        const py = Math.min(height - 1, Math.max(0, Math.round(found.cy + dy)));
        disk += 1;
        if (isSheet(peeled, (py * width + px) * 4)) hollow += 1;
      }
    }
  }

  const hollowLoop = disk > 16 && hollow / disk > 0.05;
  const darkHead = hollowLoop ? darkDialCircle(peeled, width, height) : null;
  const steelWrapped = darkHead ? steelAround(peeled, width, height, darkHead) : null;
  const darkExpanded = darkHead
    ? (steelWrapped && steelWrapped.radius > darkHead.radius * 1.02
        ? steelWrapped
        : metalAround(peeled, width, height, darkHead))
    : null;
  const wrappedDark = darkHead && darkExpanded
    ? {
        ...darkExpanded,
        kind: (subdialCount(peeled, width, height, darkHead) >= 2 || hasSidePushers(peeled, width, height, darkExpanded)
          ? "chrono"
          : "round") as WatchKind,
      }
    : null;
  const brightOval = !hollowLoop ? brightFace(peeled, width, height) : null;
  const roundHead = wrappedDark ?? findCircularWatchHead(data, width, height);
  const insetDial =
    found.kind === "square" && roundHead && roundHead.radius < found.radius * 0.86 && roundHead.radius > found.radius * 0.28;
  const roundCase = Boolean(insetDial && roundHead && brightOval?.kind !== "oval" && !squareCorners(peeled, width, height, found));
  const raw = roundCase && roundHead
    ? {
        ...roundHead,
        kind: (subdialCount(peeled, width, height, roundHead) >= 2 && hasSidePushers(peeled, width, height, roundHead)
          ? "chrono"
          : "round") as WatchKind,
      }
    : !insetDial &&
        found.kind !== "oval" &&
        (hollowLoop || (found.kind === "square" && (found.radius > Math.min(width, height) * 0.44 || peeledRatio(peeled, width, height) > 0.72)))
      ? roundHead ?? found
      : found;
  const settled = settleFace(peeled, width, height, raw);
  if (
    hollowLoop &&
    raw.radius > 8 &&
    (settled.radius > raw.radius * 1.18 || Math.hypot(settled.cx - raw.cx, settled.cy - raw.cy) > raw.radius * 0.28)
  ) {
    return raw;
  }
  return raw.kind === "chrono" && hollowLoop ? { ...settled, kind: "chrono" } : settled;
}

function caseCircle(data: Uint8ClampedArray, width: number, height: number): CircleRead {
  return measureCase(data, width, height);
}

function measureCase(data: Uint8ClampedArray, width: number, height: number): CircleRead {
  const spans: { left: number; right: number; span: number }[] = [];
  let maxSpan = 0;
  let equator = 0;
  for (let y = 0; y < height; y++) {
    let left = -1;
    let right = -1;
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const tone = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (tone >= 226 && spread <= 16 && red < blue + 18) continue;
      if (isLeatherPixel(red, green, blue)) continue;
      if (left < 0) left = x;
      right = x;
    }
    const span = left < 0 ? 0 : right - left + 1;
    if (span > maxSpan) {
      maxSpan = span;
      equator = y;
    }
    spans.push({ left, right, span });
  }

  const head = caseHead(spans, maxSpan, equator);
  const kind = shapeKind(head.spans, maxSpan);
  const mid = spans[equator];
  const body = rowsWiderThan(spans, maxSpan, kind === "oval" ? 0.52 : 0.5);
  let cx = mid && mid.left >= 0 ? (mid.left + mid.right) / 2 : width / 2;
  let cy = equator;
  let radius = maxSpan / 2;

  // Exclude 3 o'clock crown protrusion on round cases by measuring off-equator chord symmetry.
  if (kind === "round" && radius > 12) {
    const mids: number[] = [];
    const radii: number[] = [];
    const yMin = Math.max(0, Math.round(equator - radius * 0.36));
    const yMax = Math.min(height - 1, Math.round(equator + radius * 0.36));
    for (let y = yMin; y <= yMax; y++) {
      const dy = Math.abs(y - equator);
      if (dy < radius * 0.16) continue;
      const row = spans[y];
      if (!row || row.left < 0 || row.span < radius * 1.4) continue;
      mids.push((row.left + row.right) / 2);
      const cos = Math.sqrt(Math.max(0.2, 1 - (dy / radius) ** 2));
      radii.push((row.span / 2) / cos);
    }
    if (mids.length >= 4) {
      mids.sort((a, b) => a - b);
      radii.sort((a, b) => a - b);
      cx = mids[Math.floor(mids.length / 2)];
      radius = Math.min(radius, radii[Math.floor(radii.length / 2)]);
      const approxR = radius;
      const topRow = Math.max(0, Math.round(equator - approxR * 0.35));
      const botRow = Math.min(height - 1, Math.round(equator + approxR * 0.35));
      if (spans[topRow]?.span && spans[botRow]?.span) {
        const balance = (spans[botRow].span - spans[topRow].span) * 0.25;
        if (Math.abs(balance) < approxR * 0.08) cy = equator + balance;
      }
    }
  }

  const caseBody = rowsWiderThan(spans, maxSpan, 0.74);
  const vertical = head.clipped ? head : kind === "square" ? caseBody : body;
  return {
    kind,
    cx,
    cy,
    radius,
    ry: Math.max(radius, (vertical.bottom - vertical.top) / 2),
  };
}

/** Polished steel links. The dark gaps between them are not a leather strap. */
function polishedLinkBand(photo: CanvasImageSource & { width: number; height: number } | null) {
  if (!photo) return false;
  const read = sampleImage(photo);
  const peeled = dropBackdrop(read.data, read.width, read.height);
  const circle = resolveFrontCircle(read.data, read.width, read.height);
  const band = underCase(peeled, read.width, read.height, circle);
  if (!band) return false;
  let steel = 0;
  let seen = 0;
  for (let y = 0; y < band.height; y += 2) {
    for (let x = 0; x < band.width; x += 2) {
      const index = (y * band.width + x) * 4;
      if (band.data[index + 3] < 128 || isSheet(band.data, index)) continue;
      seen += 1;
      const red = band.data[index];
      const green = band.data[index + 1];
      const blue = band.data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma > 140 && spread < 30 && Math.abs(red - blue) < 24) steel += 1;
    }
  }
  return seen > 40 && steel > seen * 0.16;
}

/** A steady band past the head is the strap. An oval keeps narrowing, so its tips stay part of the case. */
function caseHead(spans: { span: number }[], maxSpan: number, equator: number) {
  const walk = (dir: number) => {
    let end = equator;
    let plateau = 0;
    let prev = spans[equator]?.span ?? 0;
    for (let y = equator + dir; y >= 0 && y < spans.length; y += dir) {
      const span = spans[y]?.span ?? 0;
      if (span < maxSpan * 0.2) break;
      const away = Math.abs(y - equator) > maxSpan * 0.34;
      const flatBand = away && span < maxSpan * 0.92 && span > prev - 1;
      if (flatBand) {
        plateau += 1;
        if (plateau > 8) break;
        continue;
      }
      plateau = 0;
      prev = span;
      end = y;
    }
    return end;
  };
  const top = walk(-1);
  const bottom = walk(1);
  const clipped = top > 2 || bottom < spans.length - 3;
  return {
    spans: clipped ? spans.slice(top, bottom + 1) : spans,
    top,
    bottom,
    clipped,
  };
}

function rowsWiderThan(spans: { span: number }[], maxSpan: number, frac: number) {
  let top = 0;
  let bottom = spans.length - 1;
  for (let y = 0; y < spans.length; y++) {
    if (spans[y].span > maxSpan * frac) {
      top = y;
      break;
    }
  }
  for (let y = spans.length - 1; y >= 0; y--) {
    if (spans[y].span > maxSpan * frac) {
      bottom = y;
      break;
    }
  }
  return { top, bottom };
}

function shapeKind(spans: { span: number }[], maxSpan: number): WatchKind {
  if (maxSpan < 8) return "round";
  let fat = 0;
  let wide = 0;
  for (const row of spans) {
    if (row.span > maxSpan * 0.72) fat += 1;
    if (row.span > maxSpan * 0.5) wide += 1;
  }
  const body = rowsWiderThan(spans, maxSpan, 0.5);
  const caseBody = rowsWiderThan(spans, maxSpan, 0.74);
  const caseSpans = spans.slice(caseBody.top, caseBody.bottom + 1).map((row) => row.span).sort((a, b) => a - b);
  const bodyWidth = caseSpans.length >= 6 ? caseSpans[Math.floor(caseSpans.length * 0.85)] : maxSpan;
  const caseMid = Math.round((caseBody.top + caseBody.bottom) / 2);
  const off38 = Math.round(bodyWidth * 0.38);
  const chordAt = (dy: number) =>
    caseMid - dy >= caseBody.top && caseMid + dy <= caseBody.bottom
      ? Math.min(spans[caseMid - dy]?.span ?? 0, spans[caseMid + dy]?.span ?? 0)
      : 0;
  // Rectangles keep ~94%+ of bodyWidth at +-0.38*W from equator, unlike circles (~65%) or ovals (~85%).
  const flatSides = bodyWidth >= 24 && chordAt(off38) >= bodyWidth * 0.94;
  const fit = profileFit(spans, maxSpan, body.top, body.bottom);
  const caseFit = profileFit(spans, maxSpan, caseBody.top, caseBody.bottom);
  const tall = (body.bottom - body.top) / Math.max(1, maxSpan);
  const caseTall = (caseBody.bottom - caseBody.top) / Math.max(1, bodyWidth) > 1.15;
  if (!flatSides && caseTall && caseFit.ellipse + 0.03 < caseFit.square && caseFit.ellipse < 0.22) return "oval";
  if (!flatSides && tall > 1.25 && fit.ellipse + 0.04 < fit.square && fit.ellipse < 0.16 && caseFit.ellipse + 0.02 < caseFit.square) return "oval";
  if (flatSides || fat / maxSpan >= 0.8 || caseFit.square + 0.015 < caseFit.ellipse) return "square";
  if (!flatSides && wide / maxSpan > 1.45 && wide > fat * 2.05 && fit.ellipse + 0.04 < fit.square && caseFit.ellipse + 0.02 < caseFit.square) return "oval";
  return "round";
}

function profileFit(spans: { span: number }[], maxSpan: number, top: number, bottom: number) {
  const caseH = Math.max(1, bottom - top);
  const mid = (top + bottom) / 2;
  const half = caseH / 2;
  let ellipseErr = 0;
  let squareErr = 0;
  let count = 0;
  for (let y = top; y <= bottom; y++) {
    const t = Math.min(1, Math.abs(y - mid) / half);
    const actual = (spans[y]?.span ?? 0) / maxSpan;
    const ellipse = Math.sqrt(Math.max(0, 1 - t * t));
    const square = t < 0.8 ? 1 : Math.max(0, (1 - t) / 0.2);
    ellipseErr += Math.abs(actual - ellipse);
    squareErr += Math.abs(actual - square);
    count += 1;
  }
  return {
    ellipse: ellipseErr / Math.max(1, count),
    square: squareErr / Math.max(1, count),
  };
}

function readFinish(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const coolCase = coolTintCaseHex(data, width, height, circle);
  const outer = ringSample(data, width, height, circle, 0.86, 0.95, true);
  const past = ringSample(data, width, height, circle, 0.98, 1.12, true);
  const inner = ringSample(data, width, height, circle, 0.72, 0.83, true);
  const tight = ringSample(data, width, height, circle, 0.76, 0.81, true);
  const dial = ringSample(data, width, height, circle, 0.28, 0.48, false);
  // Colored diver bezels (e.g. teal/blue ring with white minute ticks) have high tick ripple across painted rings; never turn them into fluted teeth.
  let paintedCount = 0;
  let bezelSeen = 0;
  for (let i = 0; i < 72; i += 1) {
    const a = (i / 72) * Math.PI * 2;
    const x = Math.round(circle.cx + Math.cos(a) * circle.radius * 0.87);
    const y = Math.round(circle.cy + Math.sin(a) * circle.ry * 0.87);
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const idx = (y * width + x) * 4;
    if (isSheet(data, idx)) continue;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const luma = (r + g + b) / 3;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    bezelSeen += 1;
    if (luma < 205 && spread > 22 && !(r > g + 4 && g > b)) paintedCount += 1;
  }
  const paintedDiverBezel = bezelSeen >= 18 && paintedCount / bezelSeen >= 0.25;
  // True fluted bezels reverse brightness sign across the outer rim, or just outside a dial-sized circle.
  const bezel: BezelStyle =
    !paintedDiverBezel && ((outer.ripple > 22 && outer.flips >= 12) || (past.ripple > 20 && past.flips >= 14)) ? "fluted" : "smooth";
  console.info("BEZEL", JSON.stringify({ ripple: outer.ripple, flips: outer.flips, pastRipple: past.ripple, pastFlips: past.flips, bezel }));
  if (coolCase) {
    return { bezel: "smooth" as const, accent: null as string | null, accentWide: false };
  }
  if (!inner.warm || inner.warmCount < 8) {
    return { bezel, accent: null as string | null, accentWide: false };
  }
  const hex = (value: number) => Math.min(255, Math.round(value)).toString(16).padStart(2, "0");
  // Wide stepped ring (like Bellissima rose-gold inner bezel) keeps strong warm density across 0.72..0.83.
  // A gold dial is warm in the middle too, so it is not an inner bezel.
  const dialWarm = Boolean(dial.warm && dial.warmCount >= 8);
  const accentWide = bezel === "smooth" && inner.warmCount >= 18 && tight.warmCount >= 8 && !dialWarm;
  if (dialWarm) return { bezel, accent: null as string | null, accentWide: false };
  return {
    bezel,
    accent: `#${hex(inner.warm[0])}${hex(inner.warm[1])}${hex(inner.warm[2])}`,
    accentWide,
  };
}

/** A thin pale-gold wire around the dial. The blue case around it is not the lip. */
function goldLip(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const samples: number[][] = [];
  for (let step = 0; step < 96; step++) {
    const angle = (step / 96) * Math.PI * 2;
    if (Math.abs(Math.sin(angle)) > 0.78) continue;
    for (const frac of [0.74, 0.8, 0.86, 0.9]) {
      const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * frac);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * frac);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      if (luma < 150 || luma > 232 || blue < 100 || red > 248) continue;
      if (red > blue + 18 && green > blue + 6 && red > green - 10) samples.push([red, green, blue]);
    }
  }
  if (samples.length < 10) return null;
  return pickRange(samples, 0.32, 0.62);
}

function ringSample(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  circle: CircleRead,
  inner: number,
  outer: number,
  skipEnds: boolean,
) {
  const lumas: number[] = [];
  let previous = -1;
  let prevDelta = 0;
  let flips = 0;
  let armed = false;
  let ripple = 0;
  let rippleCount = 0;
  let red = 0;
  let green = 0;
  let blue = 0;
  let warmCount = 0;
  for (let step = 0; step < 144; step++) {
    const angle = (step / 144) * Math.PI * 2;
    if (skipEnds && Math.abs(Math.sin(angle)) > 0.72) {
      armed = false;
      prevDelta = 0;
      continue;
    }
    for (const frac of [inner, (inner + outer) / 2, outer]) {
      const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * frac);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.radius * frac);
      if (x < 0 || y < 0 || x >= width || y >= height || isSheet(data, (y * width + x) * 4)) {
        if (frac === outer) {
          armed = false;
          prevDelta = 0;
        }
        continue;
      }
      const index = (y * width + x) * 4;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      const luma = (r + g + b) / 3;
      lumas.push(luma);
      if (frac === outer) {
        if (armed && previous >= 0) {
          const delta = luma - previous;
          ripple += Math.abs(delta);
          rippleCount += 1;
          if (Math.abs(delta) >= 9) {
            const sign = Math.sign(delta);
            if (prevDelta && sign !== prevDelta) flips += 1;
            prevDelta = sign;
          }
        }
        previous = luma;
        armed = true;
      }
      if (r > g + 5 && r > b + 12) {
        red += r;
        green += g;
        blue += b;
        warmCount += 1;
      }
    }
  }
  const mean = lumas.reduce((sum, value) => sum + value, 0) / Math.max(1, lumas.length);
  const variance = lumas.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, lumas.length);
  return {
    deviation: Math.sqrt(variance),
    ripple: rippleCount ? ripple / rippleCount : 0,
    flips,
    warmCount,
    warm: warmCount ? ([red / warmCount, green / warmCount, blue / warmCount] as [number, number, number]) : null,
  };
}

function hasCabochon(data: Uint8ClampedArray, width: number, height: number) {
  let hits = 0;
  for (let y = 2; y < height - 2; y += 2) {
    for (let x = 2; x < width - 2; x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma < 200 || spread > 28) continue;
      let warm = false;
      for (const [dx, dy] of [
        [4, 0],
        [-4, 0],
        [0, 4],
        [0, -4],
      ]) {
        const next = ((y + dy) * width + (x + dx)) * 4;
        if (next < 0 || next + 2 >= data.length) continue;
        if (data[next] > data[next + 2] + 18 && data[next] > 110) warm = true;
      }
      if (warm) hits += 1;
    }
  }
  return hits > 6;
}

function solidCase(data: Uint8ClampedArray, width: number, height: number): CircleRead {
  const spans: { span: number }[] = [];
  let maxSpan = 0;
  let equator = 0;
  let cx = width / 2;
  for (let y = 0; y < height; y++) {
    let runLeft = -1;
    let best = 0;
    let bestLeft = 0;
    let bestRight = 0;
    const close = (right: number) => {
      if (runLeft < 0) return;
      const span = right - runLeft;
      if (span > best) {
        best = span;
        bestLeft = runLeft;
        bestRight = right - 1;
      }
      runLeft = -1;
    };
    for (let x = 0; x < width; x++) {
      if (isSheet(data, (y * width + x) * 4)) close(x);
      else if (runLeft < 0) runLeft = x;
    }
    close(width);
    spans.push({ span: best });
    if (best > maxSpan) {
      maxSpan = best;
      equator = y;
      cx = (bestLeft + bestRight) / 2;
    }
  }
  const head = caseHead(spans, maxSpan, equator);
  const kind = shapeKind(head.spans, maxSpan);
  const body = rowsWiderThan(spans, maxSpan, kind === "oval" ? 0.52 : 0.5);
  const vertical = head.clipped ? head : body;
  return {
    kind,
    cx,
    cy: equator,
    radius: maxSpan / 2,
    ry: Math.max(maxSpan / 2, (vertical.bottom - vertical.top) / 2),
  };
}

function brightDisc(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const metal = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const index = (y * width + x) * 4;
      if (data[index + 3] < 128) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma >= 150 && luma <= 247 && spread < 32) metal[y * width + x] = 1;
    }
  }
  const seen = new Uint8Array(width * height);
  let best: number[] = [];
  const stack: number[] = [];
  for (let start = 0; start < metal.length; start++) {
    if (!metal[start] || seen[start]) continue;
    const cells: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const cell = stack.pop() as number;
      cells.push(cell);
      const x = cell % width;
      const y = (cell - x) / width;
      const neighbors = [cell - 1, cell + 1, cell - width, cell + width];
      for (const next of neighbors) {
        if (next < 0 || next >= metal.length || seen[next] || !metal[next]) continue;
        if (Math.abs((next % width) - x) > 1) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (cells.length > best.length) best = cells;
  }
  if (best.length < 40) return null;
  let sx = 0;
  let sy = 0;
  for (const cell of best) {
    sx += cell % width;
    sy += (cell - (cell % width)) / width;
  }
  const cx = sx / best.length;
  const cy = sy / best.length;
  const distances = best.map((cell) => Math.hypot((cell % width) - cx, (cell - (cell % width)) / width - cy));
  distances.sort((a, b) => a - b);
  const radius = distances[Math.floor(distances.length * 0.9)] ?? 0;
  if (radius < 10) return null;
  return { kind: "round", cx, cy, radius, ry: radius };
}

/** Silver caseback inside a gold case. The light sheet around the photo is the same brightness, so a region that touches the frame is the sheet. */
function enclosedSilverDisc(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const silver = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = (y * width + x) * 4;
      if (data[index + 3] < 128 || isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma < 176 || luma > 252 || spread >= 20 || red > blue + 14) continue;
      silver[y * width + x] = 1;
    }
  }
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  let best: number[] = [];
  for (let start = 0; start < silver.length; start += 1) {
    if (!silver[start] || seen[start]) continue;
    const cells: number[] = [];
    let touchesBorder = false;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const cell = stack.pop() as number;
      cells.push(cell);
      const x = cell % width;
      const y = (cell - x) / width;
      if (x < 3 || y < 3 || x > width - 4 || y > height - 4) touchesBorder = true;
      for (const next of [cell - 1, cell + 1, cell - width, cell + width]) {
        if (next < 0 || next >= silver.length || seen[next] || !silver[next]) continue;
        if (Math.abs((next % width) - x) > 1) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (touchesBorder || cells.length < 80) continue;
    if (cells.length > best.length) best = cells;
  }
  if (best.length < 80) return null;
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  for (const cell of best) {
    const x = cell % width;
    const y = (cell - x) / width;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  // The engraved letters are darker than the disc, so they sit just inside this bright box.
  const radius = (Math.min(maxX - minX, maxY - minY) / 2) * 1.06;
  if (radius < 12) return null;
  return { kind: "round", cx, cy, radius, ry: radius };
}

/** Gold case ring just outside a silver caseback. The mesh is paler, so this is the case body. */
function warmRingTone(data: Uint8ClampedArray, width: number, height: number, disc: CircleRead) {
  const samples: number[][] = [];
  for (let step = 0; step < 72; step += 1) {
    const angle = (step / 72) * Math.PI * 2;
    for (const frac of [1.05, 1.12, 1.2]) {
      const x = Math.round(disc.cx + Math.cos(angle) * disc.radius * frac);
      const y = Math.round(disc.cy + Math.sin(angle) * disc.radius * frac);
      if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
      const index = (y * width + x) * 4;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (red <= blue + 18 || luma < 150 || luma > 215 || spread < 36) continue;
      samples.push([red, green, blue]);
    }
  }
  return samples.length > 12 ? pickRange(samples, 0.35, 0.65) : null;
}

/** Oval caseback plate: the bright disc is wider than the inscribed circle, and the engraving sits on the long sides. */
/** A green or blue face inside the case. The bracelet around a wide silhouette is not the dial. */
function saturatedFace(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead): CircleRead | null {
  if (circle.radius < 16) return null;
  let sx = 0;
  let sy = 0;
  let n = 0;
  const reach = Math.min(circle.radius, circle.ry);
  const y0 = Math.max(0, Math.round(circle.cy - reach));
  const y1 = Math.min(height - 1, Math.round(circle.cy + reach));
  const x0 = Math.max(0, Math.round(circle.cx - reach));
  const x1 = Math.min(width - 1, Math.round(circle.cx + reach));
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const dx = (x - circle.cx) / Math.max(1, circle.radius);
      const dy = (y - circle.cy) / Math.max(1, circle.ry);
      if (dx * dx + dy * dy > 0.9) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      const painted = green > red + 16 && green > blue + 6 && spread > 22;
      if (!painted) continue;
      sx += x;
      sy += y;
      n += 1;
    }
  }
  if (n < 30) return null;
  const cx = sx / n;
  const cy = sy / n;
  const distances: number[] = [];
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (!(green > red + 16 && green > blue + 6 && spread > 22)) continue;
      distances.push(Math.hypot(x - cx, y - cy));
    }
  }
  distances.sort((a, b) => a - b);
  const radius = distances[Math.floor(distances.length * 0.9)] ?? 0;
  if (radius < 12) return null;
  return { kind: "round", cx, cy, radius, ry: radius };
}

/** Inner orange dial only. White markers and the black dive bezel are not this face. */
function orangeFace(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead): CircleRead | null {
  if (circle.radius < 16) return null;
  const orange = (red: number, green: number, blue: number) =>
    red > 150 && red > blue + 28 && green > 45 && red >= green - 12;
  const distances: number[] = [];
  const reach = Math.min(circle.radius, circle.ry);
  const y0 = Math.max(0, Math.round(circle.cy - reach));
  const y1 = Math.min(height - 1, Math.round(circle.cy + reach));
  const x0 = Math.max(0, Math.round(circle.cx - reach));
  const x1 = Math.min(width - 1, Math.round(circle.cx + reach));
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const dx = (x - circle.cx) / Math.max(1, circle.radius);
      const dy = (y - circle.cy) / Math.max(1, circle.ry);
      if (dx * dx + dy * dy > 0.92) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      if (!orange(data[index], data[index + 1], data[index + 2])) continue;
      distances.push(Math.hypot(x - circle.cx, y - circle.cy));
    }
  }
  if (distances.length < 40) return null;
  distances.sort((a, b) => a - b);
  const radius = distances[Math.floor(distances.length * 0.98)] ?? 0;
  if (radius < 12) return null;
  return { kind: "round", cx: circle.cx, cy: circle.cy, radius, ry: radius };
}

/** Inner edge of the black dive bezel. Minute hashes are not the bezel. */
function paintedDialInnerFrac(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  circle: CircleRead,
) {
  const paint = (red: number, green: number, blue: number) => {
    const luma = (red + green + blue) / 3;
    const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
    const lume = luma > 140 && chroma < 120;
    const colour = chroma > 28 && luma > 50 && luma < 230;
    return lume || colour;
  };
  const dark = (red: number, green: number, blue: number) => {
    const luma = (red + green + blue) / 3;
    const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
    return luma < 72 && chroma < 50;
  };
  const reaches: number[] = [];
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    let last = 0.42;
    let darkHits = 0;
    for (let t = 0.38; t <= 0.86; t += 0.008) {
      const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * t);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * t);
      if (x < 0 || y < 0 || x >= width || y >= height) break;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) break;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      if (paint(red, green, blue)) {
        last = t;
        darkHits = 0;
      } else if (dark(red, green, blue) && t > 0.52) {
        darkHits += 1;
        if (darkHits >= 8) break;
      } else {
        darkHits = 0;
      }
    }
    if (last > 0.5) reaches.push(last);
  }
  if (reaches.length < 12) return null;
  reaches.sort((a, b) => a - b);
  return Math.min(0.74, Math.max(0.62, (reaches[Math.floor(reaches.length * 0.8)] ?? 0.68) + 0.02));
}

function applyDiveInnerFace(
  design: WatchDesign,
  front: CanvasImageSource & { width: number; height: number },
) {
  const read = sampleImage(front);
  const circle = resolveFrontCircle(read.data, read.width, read.height);
  if (circle.radius <= 8) {
    design.diveBezel = true;
    return;
  }
  const face = orangeFace(read.data, read.width, read.height, circle);
  const painted = paintedDialInnerFrac(read.data, read.width, read.height, circle);
  const orangeFrac =
    face && face.radius > circle.radius * 0.28 && face.radius < circle.radius * 0.82
      ? face.radius / circle.radius
      : 0;
  const prior = design.bezelFrac > 0.55 && design.bezelFrac < 0.74 ? design.bezelFrac : 0;
  const holeFrac = Math.max(orangeFrac, painted ?? 0, prior);
  const frac = Math.min(0.72, Math.max(0.62, holeFrac || 0.66));
  design.bezelFrac = frac;
  design.diveBezel = true;
  const inner = { ...circle, radius: circle.radius * frac * 0.82, ry: circle.ry * frac * 0.82 };
  design.dialColor = faceColor(read.data, read.width, read.height, inner);
  design.dial = cropDiveDial(front, read.width, read.height, circle, frac, design.dialColor);
  design.bezelFace = cropRing(front, read.width, read.height, circle, frac, 0.97);
  const ringCtx = design.bezelFace.getContext("2d");
  if (ringCtx) {
    const image = ringCtx.getImageData(0, 0, design.bezelFace.width, design.bezelFace.height);
    if (!bezelTextureIsCompleteCircle({ width: image.width, height: image.height, data: image.data })) {
      design.bezelFace = null;
    }
  }
}

/** Every new photo: crop the inner face at the bezel hole. Seiko extras stay orange-only. */
function applyInnerFaceFromPhoto(
  design: WatchDesign,
  front: (CanvasImageSource & { width: number; height: number }) | null,
) {
  if (!front) return;
  if (isOrangeSteelDiver(design)) {
    applyOrangeSteelDiver(design, front);
    return;
  }
  if (design.kind !== "round") return;
  if (!design.bracelet && !design.leather) return;
  if (design.diveBezel) applyDiveInnerFace(design, front);
}

function applyOrangeSteelDiver(
  design: WatchDesign,
  front: CanvasImageSource & { width: number; height: number },
) {
  design.lugStyle = "tapered";
  design.outline = null;
  design.clasp = "deployant";
  design.claspPushers = true;
  design.crownStyle = "fluted";
  if (!warmColorHex(design.crownColor)) design.crownColor = "#c9a24a";
  if (design.depth < 1.08) design.depth = 1.12;
  if (design.bracelet) {
    design.bracelet = {
      ...design.bracelet,
      columns: 3,
      pitch: 0.14,
      centerFrac: Math.min(0.4, Math.max(0.32, design.bracelet.centerFrac ?? 0.36)),
    };
  }
  applyDiveInnerFace(design, front);
}

function ovalCasebackPlate(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const stopped = (x: number, y: number) => {
    if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) return true;
    const index = (y * width + x) * 4;
    if (isSheet(data, index)) return true;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    return red >= 248 && green >= 248 && blue >= 248;
  };
  const lumaAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    return (data[index] + data[index + 1] + data[index + 2]) / 3;
  };
  let best = 0;
  let cx = 0;
  let cy = 0;
  const step = Math.max(4, Math.round(Math.min(width, height) / 80));
  for (let y = step * 2; y < height - step * 2; y += step) {
    for (let x = step * 2; x < width - step * 2; x += step) {
      if (stopped(x, y) || lumaAt(x, y) < 190) continue;
      let clear = Math.min(width, height) * 0.34;
      for (let k = 0; k < 12; k += 1) {
        const angle = (k / 12) * Math.PI * 2;
        for (let distance = 4; distance < clear; distance += 3) {
          const px = Math.round(x + Math.cos(angle) * distance);
          const py = Math.round(y + Math.sin(angle) * distance);
          if (stopped(px, py) || lumaAt(px, py) < 150) {
            clear = distance;
            break;
          }
        }
      }
      if (clear > best) {
        best = clear;
        cx = x;
        cy = y;
      }
    }
  }
  if (best < 14 || cx < 1) return null;
  const reach = (dx: number, dy: number) => {
    let far = 0;
    let dark = 0;
    const limit = Math.min(width, height) * 0.46;
    for (let distance = 4; distance < limit; distance += 2) {
      const x = Math.round(cx + dx * distance);
      const y = Math.round(cy + dy * distance);
      if (stopped(x, y)) break;
      if (lumaAt(x, y) < 145) {
        dark += 2;
        if (dark > 12) break;
      } else {
        dark = 0;
        far = distance;
      }
    }
    return far;
  };
  let rx = Math.max(reach(1, 0), reach(-1, 0));
  let ry = Math.max(reach(0, 1), reach(0, -1));
  if (rx < 16 || ry < 16) return null;
  // A walk along the bracelet is longer than the plate. The plate is the oval, not the band.
  const cap = Math.min(rx, ry) * 2.2;
  rx = Math.min(rx, cap);
  ry = Math.min(ry, cap);
  return { kind: "oval", cx, cy, radius: rx, ry };
}

function metalDisc(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const blocked = (x: number, y: number) => {
    if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) return true;
    const index = (y * width + x) * 4;
    if (isSheet(data, index)) return true;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    if (isLeatherPixel(red, green, blue)) return true;
    const luma = (red + green + blue) / 3;
    const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
    const tan = red > green + 12 && green > blue + 4 && spread > 18 && luma < 210;
    const saturatedBlue = blue > red + 16 && blue > green;
    return tan || saturatedBlue || (luma > 242 && spread < 16);
  };
  let bestX = 0;
  let bestY = 0;
  let best = 0;
  for (let y = 4; y < height - 4; y += 4) {
    for (let x = 4; x < width - 4; x += 4) {
      if (blocked(x, y)) continue;
      let clear = 80;
      for (let k = 0; k < 12; k++) {
        const angle = (k / 12) * Math.PI * 2;
        for (let distance = 4; distance < clear; distance += 2) {
          const px = Math.round(x + Math.cos(angle) * distance);
          const py = Math.round(y + Math.sin(angle) * distance);
          if (blocked(px, py)) {
            clear = distance;
            break;
          }
        }
      }
      if (clear > best) {
        best = clear;
        bestX = x;
        bestY = y;
      }
    }
  }
  if (best < 16) return null;
  return { kind: "round", cx: bestX, cy: bestY, radius: best * 0.97, ry: best * 0.97 };
}

function crownBumpAngle(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const reaches: number[] = [];
  const steps = 36;
  for (let i = 0; i < steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    let reach = circle.radius;
    for (let distance = circle.radius * 0.92; distance < circle.radius * 1.4; distance += 1) {
      const x = Math.round(circle.cx + Math.cos(angle) * distance);
      const y = Math.round(circle.cy + Math.sin(angle) * distance);
      if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) break;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) break;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      if (isLeatherPixel(red, green, blue)) break;
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma < 90 || spread > 40) break;
      reach = distance;
    }
    reaches.push(reach);
  }
  let best = -1;
  let bestReach = 0;
  for (let i = 0; i < steps; i += 1) {
    const here = reaches[i];
    let side = here;
    for (let k = 2; k <= 4; k += 1) {
      side = Math.min(side, reaches[(i + k) % steps], reaches[(i - k + steps) % steps]);
    }
    if (here > circle.radius * 1.05 && here > side + circle.radius * 0.035 && here > bestReach) {
      best = i;
      bestReach = here;
    }
  }
  const steel = best < 0 ? null : (best / steps) * Math.PI * 2;
  // Gold stops the steel walk, so a highlight gets picked and the engraving sits cocked.
  // A warm crown is a short narrow spike past the disc, not the long bracelet.
  const fine = 72;
  const limit = circle.radius * 2.15;
  const warmReach: number[] = [];
  const warmTip: boolean[] = [];
  for (let i = 0; i < fine; i += 1) {
    const angle = (i / fine) * Math.PI * 2;
    let reach = circle.radius;
    let dark = 0;
    let tip = false;
    for (let distance = circle.radius * 0.92; distance < limit; distance += 1) {
      const x = Math.round(circle.cx + Math.cos(angle) * distance);
      const y = Math.round(circle.cy + Math.sin(angle) * distance);
      if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) break;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) break;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      if (isLeatherPixel(red, green, blue)) break;
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      const warm = red > blue + 10 && luma >= 70 && luma < 248;
      const steelish = luma >= 90 && spread <= 40;
      if (warm || steelish) {
        dark = 0;
        reach = distance;
        if (warm && distance > circle.radius * 1.2) tip = true;
        continue;
      }
      dark += 1;
      if (dark > 3) break;
    }
    warmReach.push(reach);
    warmTip.push(tip);
  }
  const cap = limit - 1;
  let warmAt = -1;
  let warmScore = 0;
  for (let i = 0; i < fine; i += 1) {
    if (!warmTip[i]) continue;
    const here = warmReach[i];
    if (here >= cap || here < circle.radius * 1.35) continue;
    const left = Math.min(warmReach[(i - 6 + fine) % fine], warmReach[(i - 4 + fine) % fine], warmReach[(i - 3 + fine) % fine]);
    const right = Math.min(warmReach[(i + 6) % fine], warmReach[(i + 4) % fine], warmReach[(i + 3) % fine]);
    const margin = circle.radius * 0.18;
    if (here <= left + margin || here <= right + margin) continue;
    const score = Math.min(here - left, here - right);
    if (score > warmScore) {
      warmScore = score;
      warmAt = i;
    }
  }
  if (warmAt >= 0) {
    const angle = (warmAt / fine) * Math.PI * 2;
    const quarter = Math.PI / 2;
    const nearest = Math.round(angle / quarter) * quarter;
    const delta = Math.abs(Math.atan2(Math.sin(angle - nearest), Math.cos(angle - nearest)));
    const squared = delta < Math.PI / 7 ? nearest : angle;
    return ((squared % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  }
  return steel;
}

function aimCaseback(source: HTMLCanvasElement, bump: number) {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return source;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(-bump);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

/** The word on a lock or a caseback reads across the plate, facing the front. A lean to either side is taken out. A spin past that is left alone. */
function squareToFront(source: HTMLCanvasElement) {
  const read = source.getContext("2d", { willReadFrequently: true });
  if (!read) return source;
  const { width, height } = source;
  const data = read.getImageData(0, 0, width, height).data;
  const lumas: number[] = [];
  for (let i = 0; i < data.length; i += 16) {
    if (data[i + 3] < 128) continue;
    lumas.push((data[i] + data[i + 1] + data[i + 2]) / 3);
  }
  if (lumas.length < 20) return source;
  lumas.sort((a, b) => a - b);
  const med = lumas[Math.floor(lumas.length * 0.55)] ?? 180;
  let sx = 0;
  let sy = 0;
  let n = 0;
  const marks: number[] = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const index = (y * width + x) * 4;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      if (luma > med - 16 || luma < 36) continue;
      marks.push(x, y);
      sx += x;
      sy += y;
      n += 1;
    }
  }
  if (n < 18) return source;
  const mx = sx / n;
  const my = sy / n;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (let i = 0; i < marks.length; i += 2) {
    const dx = marks[i] - mx;
    const dy = marks[i + 1] - my;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  let angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  if (Math.abs(angle) > Math.PI / 4) angle -= Math.sign(angle) * (Math.PI / 2);
  if (Math.abs(angle) < 0.03 || Math.abs(angle) > 0.42) return source;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return source;
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-angle);
  ctx.drawImage(source, -width / 2, -height / 2);
  return canvas;
}

function faceColor(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const all: { r: number; g: number; b: number; luma: number }[] = [];
  const reach = Math.min(circle.radius, circle.ry) * 0.56;
  for (let y = Math.floor(circle.cy - reach); y <= circle.cy + reach; y += 2) {
    for (let x = Math.floor(circle.cx - reach); x <= circle.cx + reach; x += 2) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const dx = x - circle.cx;
      const dy = y - circle.cy;
      if (dx * dx + dy * dy > reach * reach) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      all.push({ r, g, b, luma: (r + g + b) / 3 });
    }
  }
  if (all.length < 8) return "#d7e4ea";
  all.sort((a, b) => a.luma - b.luma);
  // Trim glare and hand/marker shadows by luma, then use per-channel medians.
  // This preserves saturated orange, green, and blue dials instead of biasing
  // the sample toward whichever pixels happen to be brightest.
  const chosen = all.slice(Math.floor(all.length * 0.18), Math.max(1, Math.floor(all.length * 0.82)));
  const medianChannel = (key: "r" | "g" | "b") => {
    const values = chosen.map((pixel) => pixel[key]).sort((a, b) => a - b);
    return Math.round(values[Math.floor(values.length * 0.5)] ?? 0)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${medianChannel("r")}${medianChannel("g")}${medianChannel("b")}`;
}

function hasSunburst(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const reach = Math.min(circle.radius, circle.ry);
  let changes = 0;
  let rays = 0;
  for (let ray = 0; ray < 8; ray++) {
    const angle = (ray / 8) * Math.PI * 2;
    let previous = 0;
    let flips = 0;
    for (let step = 3; step <= 10; step++) {
      const dist = reach * (0.18 + step * 0.055);
      const x = Math.round(circle.cx + Math.cos(angle) * dist);
      const y = Math.round(circle.cy + Math.sin(angle) * dist);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      if (previous && Math.abs(luma - previous) > 16) flips += 1;
      previous = luma;
    }
    rays += 1;
    changes += flips;
  }
  return rays > 0 && changes / rays > 1.5;
}

function hasDateWindow(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const reach = Math.min(circle.radius, circle.ry);
  const cx = Math.round(circle.cx + reach * 0.52);
  const cy = Math.round(circle.cy);
  const rad = Math.max(4, reach * 0.12);
  let bright = 0;
  let dark = 0;
  let count = 0;
  for (let y = cy - rad; y <= cy + rad; y += 1) {
    for (let x = cx - rad; x <= cx + rad; x += 1) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      count += 1;
      if (luma > 200) bright += 1;
      if (luma < 150) dark += 1;
    }
  }
  return count > 10 && bright / count > 0.2 && dark / count > 0.06;
}

/** Cool bright metal. Gold and blue mesh are not this row. */
function steelBand(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  box: { left: number; right: number; top: number; bottom: number },
) {
  let n = 0;
  let red = 0;
  let blue = 0;
  let luma = 0;
  for (let y = box.top; y <= box.bottom; y += 3) {
    for (let x = box.left; x <= box.right; x += 3) {
      const index = (y * width + x) * 4;
      if (data[index + 3] < 128) continue;
      n += 1;
      red += data[index];
      blue += data[index + 2];
      luma += (data[index] + data[index + 1] + data[index + 2]) / 3;
    }
  }
  if (n < 8) return false;
  return luma / n > 105 && Math.abs(red - blue) / n < 22;
}

/** Four to six seams, spread across the band and about the same distance apart, are five links. */
function evenLinkRow(groups: { x: number; depth: number }[], span: number) {
  if (groups.length < 4 || groups.length > 6) return false;
  const reach = groups[groups.length - 1].x - groups[0].x;
  if (reach < span * 0.55) return false;
  const gaps: number[] = [];
  for (let i = 1; i < groups.length; i++) gaps.push(groups[i].x - groups[i - 1].x);
  const sorted = [...gaps].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)] ?? 0;
  if (med < span * 0.08) return false;
  return gaps.every((gap) => gap > med * 0.55 && gap < med * 1.75);
}

function seamRows(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  box: { left: number; right: number; top: number; bottom: number; w: number; h: number },
  vertical: boolean,
  across0: number,
  across1: number,
) {
  const along = vertical ? box.h : box.w;
  const steps = Math.min(180, Math.max(24, Math.round(along / 2)));
  const rows: number[] = [];
  for (let i = 0; i < steps; i++) {
    const at = (vertical ? box.top : box.left) + (i / Math.max(1, steps - 1)) * Math.max(1, along - 1);
    const samples: number[] = [];
    for (let t = across0; t <= across1; t += 0.05) {
      const x = Math.round(vertical ? box.left + box.w * t : at);
      const y = Math.round(vertical ? at : box.top + box.h * t);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (data[index + 3] < 128) continue;
      samples.push((data[index] + data[index + 1] + data[index + 2]) / 3);
    }
    if (samples.length < 2) {
      rows.push(-1);
      continue;
    }
    samples.sort((a, b) => a - b);
    rows.push(samples[Math.floor(samples.length * 0.5)]);
  }
  const seams: number[] = [];
  for (let y = 2; y < rows.length - 2; y++) {
    if (rows[y] < 0 || rows[y - 2] < 0 || rows[y + 2] < 0) continue;
    const beside = (rows[y - 2] + rows[y + 2]) / 2;
    if (beside - rows[y] > 14) seams.push(y);
  }
  const clustered: number[] = [];
  for (const y of seams) {
    if (!clustered.length || y - clustered[clustered.length - 1] > 3) clustered.push(y);
  }
  return clustered;
}

/** Centre links are shorter than the outer links and sit halfway between them. A 3-link row shares one seam. */
function staggeredCenter(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  box: { left: number; right: number; top: number; bottom: number; w: number; h: number },
  vertical: boolean,
) {
  const center = seamRows(data, width, height, box, vertical, 0.38, 0.62);
  const edge = seamRows(data, width, height, box, vertical, 0.06, 0.22);
  if (center.length < 4 || edge.length < 3) return false;
  const pitchOf = (rows: number[]) => {
    const gaps: number[] = [];
    for (let i = 1; i < rows.length; i++) gaps.push(rows[i] - rows[i - 1]);
    gaps.sort((a, b) => a - b);
    return gaps[Math.floor(gaps.length / 2)] ?? 0;
  };
  const centerPitch = pitchOf(center);
  const edgePitch = pitchOf(edge);
  if (!(centerPitch > 0 && edgePitch > centerPitch * 1.25 && edgePitch < centerPitch * 3)) return false;
  let between = 0;
  for (const seam of center) {
    let near = Infinity;
    for (const other of edge) near = Math.min(near, Math.abs(seam - other));
    if (near > edgePitch * 0.2) between += 1;
  }
  return between >= center.length * 0.5;
}

/** A dark band that is dark across its whole width. A dark center with light rails is a link bracelet. */
function fullWidthDarkBand(front: (CanvasImageSource & { width: number; height: number }) | null) {
  if (!front) return false;
  const read = sampleImage(front);
  const circle = resolveFrontCircle(read.data, read.width, read.height);
  const band = underCase(dropBackdrop(read.data, read.width, read.height), read.width, read.height, circle);
  if (!band) return false;
  const box = foregroundBox(band.data, band.width, band.height);
  if (!box || box.w < 12 || box.h < 12) return false;
  let fullDark = 0;
  let rail = 0;
  let rows = 0;
  for (let y = box.top; y <= box.bottom; y += 2) {
    const lanes = [[], [], []] as number[][];
    for (let x = box.left; x <= box.right; x += 2) {
      const index = (y * band.width + x) * 4;
      if (band.data[index + 3] < 128) continue;
      const luma = (band.data[index] + band.data[index + 1] + band.data[index + 2]) / 3;
      const across = (x - box.left) / Math.max(1, box.w);
      const slot = across < 0.16 ? 0 : across > 0.84 ? 2 : 1;
      lanes[slot].push(luma);
    }
    const mid = (values: number[]) => {
      if (values.length < 2) return null;
      const ordered = [...values].sort((a, b) => a - b);
      return ordered[Math.floor(ordered.length * 0.5)] ?? null;
    };
    const left = mid(lanes[0]);
    const middle = mid(lanes[1]);
    const right = mid(lanes[2]);
    if (left == null || middle == null || right == null) continue;
    rows += 1;
    if (left < 95 && middle < 95 && right < 95) fullDark += 1;
    if (middle < 110 && left > middle + 40 && right > middle + 40) rail += 1;
  }
  return rows >= 6 && fullDark > rows * 0.45 && rail < rows * 0.25;
}

function darkSquareChronoBandTone(front: CanvasImageSource & { width: number; height: number }) {
  const read = sampleImage(front);
  const peeled = dropBackdrop(read.data, read.width, read.height);
  const box = foregroundBox(peeled, read.width, read.height);
  if (!box || box.h < 36 || box.w < 24) return null;
  const channels: [number[], number[], number[]] = [[], [], []];
  let dark = 0;
  let seen = 0;
  const x0 = Math.round(box.left + box.w * 0.35);
  const x1 = Math.round(box.left + box.w * 0.65);
  const y0 = Math.round(box.top + box.h * 0.82);
  const y1 = Math.round(box.bottom - box.h * 0.025);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const i = (y * read.width + x) * 4;
      if (peeled[i + 3] < 128 || isSheet(peeled, i)) continue;
      const luma = (peeled[i] + peeled[i + 1] + peeled[i + 2]) / 3;
      seen += 1;
      if (luma < 105) dark += 1;
      if (luma < 12 || luma > 115) continue;
      channels[0].push(peeled[i]);
      channels[1].push(peeled[i + 1]);
      channels[2].push(peeled[i + 2]);
    }
  }
  if (channels[0].length < 24 || seen < 32 || dark / seen < 0.55) return null;
  const median = (values: number[]) => {
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length * 0.5)] ?? 0;
  };
  return `#${channels.map(median).map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
}

function frontMeshBand(front: (CanvasImageSource & { width: number; height: number }) | null) {
  if (!front) return false;
  const read = sampleImage(front);
  const circle = resolveFrontCircle(read.data, read.width, read.height);
  const band = underCase(dropBackdrop(read.data, read.width, read.height), read.width, read.height, circle);
  if (!band) return false;
  const box = foregroundBox(band.data, band.width, band.height);
  if (!box || box.w < 12 || box.h < 12) return false;
  const vertical = box.h >= box.w;
  const pitch = measurePitch(band.data, band.width, band.height, box, vertical);
  return oneTintBand(band.data, band.width, band.height, box, vertical) && !(pitch && pitch >= 0.15);
}

function readBracelet(data: Uint8ClampedArray, width: number, height: number, forceVertical?: boolean): BraceletBuild | null {
  const box = foregroundBox(data, width, height);
  if (!box) return null;
  const vertical = forceVertical ?? box.h >= box.w;
  const bins = Math.max(12, Math.round(vertical ? box.w : box.h));
  const count = new Float64Array(bins);
  const columns: number[][] = Array.from({ length: bins }, () => []);
  let peak = 0;
  for (let y = box.top; y <= box.bottom; y += 2) {
    for (let x = box.left; x <= box.right; x += 1) {
      const index = (y * width + x) * 4;
      // Polished link faces are nearly white. They are metal, not the backdrop. The backdrop is already clear.
      if (data[index + 3] < 128) continue;
      const across = vertical ? (x - box.left) / Math.max(1, box.w) : (y - box.top) / Math.max(1, box.h);
      const bin = Math.min(bins - 1, Math.max(0, Math.floor(across * bins)));
      columns[bin].push((data[index] + data[index + 1] + data[index + 2]) / 3);
    }
  }
  const tone = new Float64Array(bins);
  const medianBand = new Float64Array(bins);
  const metal = new Float64Array(bins);
  for (let x = 0; x < bins; x++) {
    const samples = columns[x];
    count[x] = samples.length;
    if (samples.length > peak) peak = samples.length;
    if (!samples.length) continue;
    samples.sort((a, b) => a - b);
    tone[x] = samples[Math.floor(samples.length * 0.25)];
    medianBand[x] = samples[Math.floor(samples.length * 0.5)];
    metal[x] = samples[Math.floor(samples.length * 0.72)];
  }
  if (peak < 8) return null;
  let left = 0;
  let right = bins - 1;
  while (left < right && count[left] < peak * 0.35) left += 1;
  while (right > left && count[right] < peak * 0.35) right -= 1;
  const span = right - left;
  if (span < 8) return null;
  const groups: { x: number; depth: number }[] = [];
  for (let x = left + 1; x <= right - 1; x++) {
    const depth = Math.min(tone[x - 1], tone[x + 1]) - tone[x];
    if (depth < 10) continue;
    const last = groups[groups.length - 1];
    if (last && x - last.x < Math.max(2, span * 0.08)) {
      if (depth > last.depth) {
        last.x = x;
        last.depth = depth;
      }
    } else {
      groups.push({ x, depth });
    }
  }
  const pitch = measurePitch(data, width, height, box, vertical);
  const ceramic = ceramicFrac(metal, left, right, medianBand);
  const twoTone = bandTwoTone(data, width, height, box, vertical);
  const hasMacroLinkPitch = Boolean(pitch && pitch >= 0.15);
  const tinted = oneTintBand(data, width, height, box, vertical);
  const mesh = isWeave(groups, span);
  // One colored metal and no link rows is Milanese mesh. Fine wire is lost at this sample size, so hue has to decide it.
  if (mesh || (tinted && !hasMacroLinkPitch)) {
    console.info("BAIL", "mesh", mesh, "tinted", tinted, "pitch", pitch);
    return null;
  }
  if (ceramic && ceramic > 0.45 && !tinted) {
    return { columns: 3, centerFrac: ceramic, pitch: pitch ?? 0.36 };
  }
  // Steel, rose, steel, rose, steel. Polished faces leave shallow gaps, so the colour runs decide it.
  if (hasRailBand(data, width, height, box, vertical)) {
    return { columns: 5, centerFrac: 0.34, pitch: pitch && pitch >= 0.12 && pitch <= 0.5 ? Math.min(pitch, 0.36) : 0.28, rails: true };
  }
  // A warm centre between steel edges is three links.
  if (twoTone) return { columns: 3, centerFrac: 0.4, pitch: pitch && pitch >= 0.16 ? Math.min(pitch, 0.72) : 0.22 };
  // One colour with a fine ripple is Milanese mesh. Link grooves are few and deep. A weave must not become three or five links.
  if (tinted && (fineWeave(tone, left, right) || !(pitch && pitch >= 0.2))) {
    console.info("BAIL", "tintweave", "pitch", pitch);
    return null;
  }
  // Dark non-metallic bands (matte black/charcoal leather or rubber with edge stitching) lack metallic steel/gold sheen.
  const activeMetal: number[] = [];
  for (let x = left; x <= right; x += 1) {
    if (metal[x] > 0) activeMetal.push(metal[x]);
  }
  if (activeMetal.length >= 6) {
    const sortedMetal = [...activeMetal].sort((a, b) => a - b);
    const medMetal = sortedMetal[Math.floor(sortedMetal.length / 2)] ?? 255;
    const brightMetal = sortedMetal.filter((v) => v > 118).length;
    if (brightMetal < sortedMetal.length * 0.2 && medMetal < 95) {
      // Dark holes in a blue mesh sit under luma 95. That cloth stays mesh, not a solid strap.
      let bluePx = 0;
      let seenPx = 0;
      for (let y = box.top; y <= box.bottom; y += 3) {
        for (let x = box.left; x <= box.right; x += 3) {
          const index = (y * width + x) * 4;
          if (data[index + 3] < 128) continue;
          seenPx += 1;
          if (data[index + 2] > data[index] + 10 && data[index + 2] > 40) bluePx += 1;
        }
      }
      if (seenPx > 12 && bluePx > seenPx * 0.45) {
        console.info("BAIL", "bluemesh", medMetal);
        return null;
      }
      console.info("BAIL", "dark", medMetal, brightMetal, sortedMetal.length);
      return { columns: 1, centerFrac: 1 };
    }
  }
  const inner = groups
    .filter((group) => group.x > left + span * 0.05 && group.x < right - span * 0.05)
    .sort((a, b) => a.x - b.x);
  const mid = (left + right) / 2;
  const leftGroove = [...inner].filter((group) => group.x < mid).sort((a, b) => b.depth - a.depth)[0];
  const rightGroove = [...inner].filter((group) => group.x > mid).sort((a, b) => b.depth - a.depth)[0];
  const ranked = [...inner].sort((a, b) => b.depth - a.depth);
  const deepCut = ranked.length ? ranked[0].depth * 0.72 : 0;
  const deepCount = ranked.filter((group) => group.depth >= deepCut && group.depth >= 14).length;
  if (!hasMacroLinkPitch && fineWeave(tone, left, right) && deepCount < 2) {
    console.info("BAIL", "weave", "inner", inner.length);
    return null;
  }
  const centerFrac = leftGroove && rightGroove ? (rightGroove.x - leftGroove.x) / span : 0;
  const metalGrooves: { x: number; depth: number }[] = [];
  for (let x = left + 1; x <= right - 1; x++) {
    const depth = Math.min(metal[x - 1] || 0, metal[x + 1] || 0) - (metal[x] || 0);
    if (depth < 14) continue;
    const last = metalGrooves[metalGrooves.length - 1];
    if (last && x - last.x < Math.max(2, span * 0.07)) {
      if (depth > last.depth) {
        last.x = x;
        last.depth = depth;
      }
    } else metalGrooves.push({ x, depth });
  }
  const lightGrooves: { x: number; depth: number }[] = [];
  for (let x = left + 1; x <= right - 1; x++) {
    const depth = Math.min(metal[x - 1] || 0, metal[x + 1] || 0) - (metal[x] || 0);
    if (depth < 8) continue;
    const last = lightGrooves[lightGrooves.length - 1];
    if (last && x - last.x < Math.max(2, span * 0.06)) {
      if (depth > last.depth) {
        last.x = x;
        last.depth = depth;
      }
    } else lightGrooves.push({ x, depth });
  }
  // Two deep gaps around a wide centre are a 3-link. Brush lines on the outer links are not extra columns.
  if (
    leftGroove &&
    rightGroove &&
    leftGroove.depth >= 12 &&
    rightGroove.depth >= 12 &&
    centerFrac >= 0.3 &&
    centerFrac <= 0.55 &&
    deepCount <= 3
  ) {
    return { columns: 3, centerFrac, pitch: pitch && pitch >= 0.12 ? Math.min(pitch, 0.32) : 0.22 };
  }
  // Evenly spaced seams on a cool steel band are a five-link row. A long link must not throw that row away.
  // Polished centre links leave a shallow seam, so the count includes those. Gold mesh and a dark centre do not.
  if (
    !tinted &&
    !(ceramic && ceramic > 0.28) &&
    steelBand(data, width, height, box) &&
    deepCount >= 2 &&
    (evenLinkRow(inner, span) || evenLinkRow(lightGrooves, span) || staggeredCenter(data, width, height, box, vertical))
  ) {
    return { columns: 5, centerFrac: 0.34, pitch: pitch && pitch >= 0.12 && pitch <= 0.36 ? Math.min(pitch, 0.28) : 0.2 };
  }
  if (!tinted && !mesh && deepCount < 2 && steelBand(data, width, height, box)) {
    return { columns: 3, centerFrac: 0.34, pitch: pitch && pitch >= 0.12 ? Math.min(pitch, 0.32) : 0.22 };
  }
  if (pitch && pitch > 0.32) {
    console.info("BAIL", "longpitch", pitch, "inner", inner.length, "steel", steelBand(data, width, height, box));
    return null;
  }
  if (metalGrooves.length >= 7) {
    const step = (metalGrooves[metalGrooves.length - 1].x - metalGrooves[0].x) / Math.max(1, metalGrooves.length - 1);
    if (step < span * 0.18) return null;
  }
  if (metalGrooves.length >= 4 && metalGrooves.length <= 6 && metalGrooves[metalGrooves.length - 1].x - metalGrooves[0].x > span * 0.5) {
    return { columns: 5, centerFrac: 0.34, pitch: pitch && pitch >= 0.12 ? Math.min(pitch, 0.28) : 0.2 };
  }
  const splitCenter =
    leftGroove && rightGroove
      ? inner.filter(
          (group) => group.x > leftGroove.x + span * 0.06 && group.x < rightGroove.x - span * 0.06 && group.depth >= 10,
        ).length
      : 0;
  if (splitCenter >= 2) {
    return { columns: 5, centerFrac: 0.34, pitch: pitch && pitch >= 0.12 ? Math.min(pitch, 0.28) : 0.2 };
  }
  // Two deep grooves and a wide center row is a 3-link president band. Extra shallow ripples must not turn it into five links.
  if (!mesh && !tinted && deepCount > 0 && deepCount <= 3 && centerFrac > 0.26 && centerFrac < 0.62) {
    return { columns: 3, centerFrac, pitch: pitch && pitch >= 0.16 ? pitch : 0.22 };
  }
  if (inner.length >= 4 && inner.length <= 8 && inner[inner.length - 1].x - inner[0].x > span * 0.55) {
    return pitch ? { columns: 5, centerFrac: 0.2, pitch } : { columns: 5, centerFrac: 0.2 };
  }
  if (leftGroove && rightGroove && centerFrac > 0.16 && centerFrac < 0.92) {
    // A narrow middle is the shadow between mesh wires, not a centre row of links.
    if (centerFrac < 0.28) {
      console.info("BAIL", "narrow", centerFrac);
      return null;
    }
    return pitch ? { columns: 3, centerFrac, pitch } : { columns: 3, centerFrac };
  }
  if (ceramic) {
    return { columns: 3, centerFrac: ceramic, pitch: pitch ?? 0.36 };
  }
  console.info("BAIL", "fall", inner.length, metalGrooves.length, centerFrac, pitch);
  return pitch ? { columns: 1, centerFrac: 1, pitch } : { columns: 1, centerFrac: 1 };
}

function oneTintBand(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  box: { left: number; right: number; top: number; bottom: number; w: number; h: number },
  vertical: boolean,
) {
  const mid: number[][] = [];
  const edge: number[][] = [];
  for (let y = box.top; y <= box.bottom; y += 2) {
    for (let x = box.left; x <= box.right; x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const across = vertical ? (x - box.left) / Math.max(1, box.w) : (y - box.top) / Math.max(1, box.h);
      const sample = [data[index], data[index + 1], data[index + 2]];
      if (across < 0.16 || across > 0.84) edge.push(sample);
      else if (across > 0.3 && across < 0.7) mid.push(sample);
    }
  }
  const family = (samples: number[][]) => {
    if (samples.length < 12) return null;
    const spreads = samples.map((sample) => Math.max(sample[0], sample[1], sample[2]) - Math.min(sample[0], sample[1], sample[2])).sort((a, b) => a - b);
    if ((spreads[Math.floor(spreads.length / 2)] ?? 0) < 22) return null;
    let blue = 0;
    let warm = 0;
    for (const sample of samples) {
      if (sample[2] > sample[0] + 12) blue += 1;
      if (sample[0] > sample[2] + 12) warm += 1;
    }
    if (blue > samples.length * 0.55) return "blue";
    if (warm > samples.length * 0.55) return "warm";
    return null;
  };
  const middle = family(mid);
  const outer = family(edge);
  return Boolean(middle && middle === outer);
}

function fineWeave(tone: Float64Array, left: number, right: number) {
  const span = right - left;
  if (span < 16) return false;
  let flips = 0;
  let outerFlips = 0;
  let previous = 0;
  const edgeSpan = Math.max(3, Math.floor(span * 0.24));
  for (let x = left + 1; x <= right; x++) {
    const delta = tone[x] - tone[x - 1];
    if (Math.abs(delta) < 5) continue;
    const sign = Math.sign(delta);
    if (previous && sign !== previous) {
      flips += 1;
      if (x <= left + edgeSpan || x >= right - edgeSpan) outerFlips += 1;
    }
    previous = sign;
  }
  // True Milanese mesh has fine wire ripples all the way to both outer edges, unlike 3-link or Jubilee bracelets.
  return flips >= 14 && flips > span * 0.24 && outerFlips >= 4;
}

function isWeave(groups: { x: number }[], span: number) {
  if (groups.length < 10 || span < 16) return false;
  const sorted = [...groups].sort((a, b) => a.x - b.x);
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++) gaps.push(sorted[i].x - sorted[i - 1].x);
  gaps.sort((a, b) => a - b);
  const gap = gaps[Math.floor(gaps.length / 2)] ?? span;
  return gap < span * 0.085;
}

/** Steel, rose, wide steel, rose, steel. A warm middle with cool edges is a 3-link, not this. */
function hasRailBand(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  box: { left: number; right: number; top: number; bottom: number; w: number; h: number },
  vertical: boolean,
) {
  const bins = 28;
  const warm = new Float64Array(bins);
  const cool = new Float64Array(bins);
  const count = new Float64Array(bins);
  for (let y = box.top; y <= box.bottom; y += 2) {
    for (let x = box.left; x <= box.right; x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const across = vertical ? (x - box.left) / Math.max(1, box.w) : (y - box.top) / Math.max(1, box.h);
      const bin = Math.min(bins - 1, Math.max(0, Math.floor(across * bins)));
      const red = data[index];
      const blue = data[index + 2];
      const luma = (red + data[index + 1] + blue) / 3;
      count[bin] += 1;
      if (red > blue + 18 && red > 110) warm[bin] += 1;
      if (Math.abs(red - blue) < 24 && luma > 90) cool[bin] += 1;
    }
  }
  const labels: ("W" | "C")[] = [];
  for (let i = 0; i < bins; i += 1) {
    if (count[i] < 3) continue;
    if (warm[i] > cool[i] * 1.3 && warm[i] > count[i] * 0.28) labels.push("W");
    else if (cool[i] > warm[i] && cool[i] > count[i] * 0.28) labels.push("C");
  }
  const runs: { kind: "W" | "C"; n: number }[] = [];
  for (const label of labels) {
    const last = runs[runs.length - 1];
    if (last && last.kind === label) last.n += 1;
    else runs.push({ kind: label, n: 1 });
  }
  if (runs.length !== 5) return false;
  if (runs.some((run, index) => run.kind !== (index % 2 === 0 ? "C" : "W"))) return false;
  const roseL = runs[1];
  const mid = runs[2];
  const roseR = runs[3];
  if (!roseL || !mid || !roseR) return false;
  if (runs[0].n < 2 || runs[4].n < 2 || roseL.n < 2 || roseR.n < 2) return false;
  if (mid.n < roseL.n * 1.2 || mid.n < roseR.n * 1.2) return false;
  return Math.max(roseL.n, roseR.n) / Math.max(1, Math.min(roseL.n, roseR.n)) < 1.8;
}

/** Steel edges with a rose or gold centre. That is a link bracelet, not a leather strap. */
function twoToneLinkBand(photo: CanvasImageSource & { width: number; height: number } | null) {
  if (!photo) return false;
  const read = sampleImage(photo);
  const peeled = dropBackdrop(read.data, read.width, read.height);
  const circle = resolveFrontCircle(read.data, read.width, read.height);
  const band = underCase(peeled, read.width, read.height, circle);
  if (!band) return false;
  const box = foregroundBox(band.data, band.width, band.height);
  if (!box || box.w < 16 || box.h < 12) return false;
  return bandTwoTone(band.data, band.width, band.height, box, box.h >= box.w);
}

/** Steel rails with dark ceramic centers. A link bracelet, never Milanese mesh. */
function blackCenterLinkBand(photo: CanvasImageSource & { width: number; height: number } | null) {
  if (!photo) return false;
  const read = sampleImage(photo);
  const peeled = dropBackdrop(read.data, read.width, read.height);
  const circle = resolveFrontCircle(read.data, read.width, read.height);
  const band = underCase(peeled, read.width, read.height, circle);
  if (!band) return false;
  const box = foregroundBox(band.data, band.width, band.height);
  if (!box || box.w < 16 || box.h < 12) return false;
  const vertical = box.h >= box.w;
  let darkMid = 0;
  let midCount = 0;
  let brightEdge = 0;
  let edgeCount = 0;
  for (let y = box.top; y <= box.bottom; y += 2) {
    for (let x = box.left; x <= box.right; x += 2) {
      const index = (y * band.width + x) * 4;
      if (band.data[index + 3] < 128 || isSheet(band.data, index)) continue;
      const across = vertical ? (x - box.left) / Math.max(1, box.w) : (y - box.top) / Math.max(1, box.h);
      const luma = (band.data[index] + band.data[index + 1] + band.data[index + 2]) / 3;
      if (across > 0.34 && across < 0.66) {
        midCount += 1;
        if (luma < 88) darkMid += 1;
      } else if (across < 0.2 || across > 0.8) {
        edgeCount += 1;
        if (luma > 118) brightEdge += 1;
      }
    }
  }
  return midCount > 10 && edgeCount > 8 && darkMid / midCount > 0.45 && brightEdge / edgeCount > 0.42;
}

function bandTwoTone(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  box: { left: number; right: number; top: number; bottom: number; w: number; h: number },
  vertical: boolean,
) {
  let warmMid = 0;
  let midCount = 0;
  let coolEdge = 0;
  let edgeCount = 0;
  for (let y = box.top; y <= box.bottom; y += 2) {
    for (let x = box.left; x <= box.right; x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const across = vertical ? (x - box.left) / Math.max(1, box.w) : (y - box.top) / Math.max(1, box.h);
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const warm = red > blue + 18 && red > 120;
      const cool = Math.abs(red - blue) < 22 && luma > 90 && luma < 210;
      if (across > 0.34 && across < 0.66) {
        midCount += 1;
        if (warm) warmMid += 1;
      } else if (across < 0.2 || across > 0.8) {
        edgeCount += 1;
        if (cool) coolEdge += 1;
      }
    }
  }
  return midCount > 10 && edgeCount > 8 && warmMid / midCount > 0.45 && coolEdge / edgeCount > 0.4;
}

/** The warm wordmark below 12 o'clock helps scope the CK bracelet rule to this model. */
function hasGoldDialWordmark(photo: CanvasImageSource & { width: number; height: number }) {
  const read = sampleImage(photo);
  const circle = resolveFrontCircle(read.data, read.width, read.height);
  if (circle.radius < 12) return false;
  const bins = new Uint8Array(16);
  let hits = 0;
  const top = circle.cy - circle.ry * 0.44;
  const bottom = circle.cy - circle.ry * 0.35;
  const left = circle.cx - circle.radius * 0.38;
  const right = circle.cx + circle.radius * 0.38;
  for (let x = left; x <= right; x += 1) {
    for (let y = top; y <= bottom; y += 1) {
      const index = (Math.round(y) * read.width + Math.round(x)) * 4;
      const red = read.data[index];
      const green = read.data[index + 1];
      const blue = read.data[index + 2];
      if (red > blue + 22 && red > 135 && green > 88) {
        const bin = Math.min(15, Math.floor(((x - left) / (right - left)) * 16));
        if (!bins[bin]) hits += 1;
        bins[bin] = 1;
        break;
      }
    }
  }
  return hits >= 5 && bins.reduce((sum, value) => sum + value, 0) >= 4;
}

function ceramicFrac(tone: Float64Array, left: number, right: number, medianBand?: Float64Array) {
  const median = (values: number[]) => {
    if (!values.length) return 255;
    const ordered = [...values].sort((a, b) => a - b);
    return ordered[Math.floor(ordered.length / 2)] ?? 255;
  };
  const samples: { i: number; v: number }[] = [];
  for (let x = left; x <= right; x += 1) {
    if (tone[x]) samples.push({ i: x, v: tone[x] });
  }
  if (samples.length < 8) return null;
  const sorted = [...samples].sort((a, b) => a.v - b.v);
  const darkCut = sorted[Math.floor(sorted.length * 0.3)]?.v ?? 255;
  const dark = samples.filter((sample) => sample.v <= darkCut + 8).sort((a, b) => a.i - b.i);
  if (dark.length >= 3) {
    const runLeft = dark[0].i;
    const runRight = dark[dark.length - 1].i;
    const mid = median(dark.map((sample) => sample.v));
    const leftTone = median(samples.filter((sample) => sample.i < runLeft).map((sample) => sample.v));
    const rightTone = median(samples.filter((sample) => sample.i > runRight).map((sample) => sample.v));
    const leftCount = samples.filter((sample) => sample.i < runLeft).length;
    const rightCount = samples.filter((sample) => sample.i > runRight).length;
    if (leftCount >= 2 && rightCount >= 2 && mid < 120 && leftTone > mid + 40 && rightTone > mid + 40 && leftTone > 140 && rightTone > 140) {
      return 0.62;
    }
  }
  if (!medianBand) return null;
  // Ceramic H-link bracelets have bright steel horizontal crossbars that lift 72nd-percentile `metal[x]`.
  // Check the 50th-percentile center against bright 72nd-percentile steel side rails.
  const midDark: number[] = [];
  for (let x = left; x <= right; x += 1) {
    if (medianBand[x] > 0 && medianBand[x] < 96) midDark.push(x);
  }
  if (midDark.length < 4) return null;
  const runLeft = midDark[0];
  const runRight = midDark[midDark.length - 1];
  const bandSpan = Math.max(1, right - left);
  const frac = (runRight - runLeft + 1) / bandSpan;
  if (frac < 0.42 || frac > 0.85) return null;
  const centerVals: number[] = [];
  let darkHits = 0;
  for (let x = runLeft; x <= runRight; x += 1) {
    if (medianBand[x] > 0) {
      centerVals.push(medianBand[x]);
      if (medianBand[x] < 105) darkHits += 1;
    }
  }
  if (!centerVals.length || darkHits / centerVals.length < 0.72) return null;
  const midTone = median(centerVals);
  const leftRail = samples.filter((s) => s.i < runLeft).map((s) => s.v);
  const rightRail = samples.filter((s) => s.i > runRight).map((s) => s.v);
  if (leftRail.length < 2 || rightRail.length < 2) return null;
  const leftTone = median(leftRail);
  const rightTone = median(rightRail);
  if (midTone < 92 && leftTone > midTone + 55 && rightTone > midTone + 55 && leftTone > 145 && rightTone > 145) {
    return 0.62;
  }
  return null;
}

function measurePitch(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  box: { left: number; right: number; top: number; bottom: number; w: number; h: number },
  vertical: boolean,
) {
  const rows: number[] = [];
  const along = vertical ? box.h : box.w;
  const across = Math.max(1, vertical ? box.w : box.h);
  const steps = Math.max(1, Math.round(along));
  for (let step = 0; step <= steps; step++) {
    const samples: number[] = [];
    const at = (vertical ? box.top : box.left) + (along * step) / steps;
    for (let t = 0.35; t <= 0.65; t += 0.08) {
      const x = vertical ? Math.round(box.left + box.w * t) : Math.round(at);
      const y = vertical ? Math.round(at) : Math.round(box.top + box.h * t);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      samples.push((data[index] + data[index + 1] + data[index + 2]) / 3);
    }
    if (samples.length < 2) {
      rows.push(-1);
      continue;
    }
    samples.sort((a, b) => a - b);
    rows.push(samples[Math.floor(samples.length * 0.5)]);
  }
  const seams: number[] = [];
  for (let y = 2; y < rows.length - 2; y++) {
    if (rows[y] < 0 || rows[y - 2] < 0 || rows[y + 2] < 0) continue;
    const beside = (rows[y - 2] + rows[y + 2]) / 2;
    if (Math.abs(rows[y] - beside) > 28) seams.push(y);
  }
  const clustered: number[] = [];
  for (const y of seams) {
    if (!clustered.length || y - clustered[clustered.length - 1] > 3) clustered.push(y);
  }
  if (clustered.length < 3) return null;
  const gaps: number[] = [];
  for (let i = 1; i < clustered.length; i++) gaps.push(clustered[i] - clustered[i - 1]);
  gaps.sort((a, b) => a - b);
  const gap = gaps[Math.floor(gaps.length / 2)];
  const frac = (gap / Math.max(1, steps)) * (along / across);
  if (frac < 0.12 || frac > 0.75) return null;
  return frac;
}

function caseOpening(data: Uint8ClampedArray, width: number, height: number) {
  let bestWhite = 0;
  let bezel = 0;
  let strap = 0;
  let dialY = -1;
  let caseW = 0;
  for (let y = 2; y < height - 2; y += 2) {
    let caseL = -1;
    let caseR = -1;
    let whiteL = -1;
    let whiteR = -1;
    let leatherL = -1;
    let leatherR = -1;
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      const leather = red > green + 8 && red > blue + 8 && luma < 190;
      if (leather) {
        if (leatherL < 0) leatherL = x;
        leatherR = x;
        continue;
      }
      if (luma > 80 && spread < 42) {
        if (caseL < 0) caseL = x;
        caseR = x;
      }
      if (luma > 168 && spread < 34) {
        if (whiteL < 0) whiteL = x;
        whiteR = x;
      }
    }
    const whiteW = whiteR - whiteL;
    const span = caseR - caseL;
    if (whiteW > bestWhite && span > whiteW && span > 16) {
      bestWhite = whiteW;
      bezel = whiteW / span;
      dialY = y;
      caseW = span;
    }
    if (dialY > 0 && y > dialY + caseW * 0.35 && y < dialY + caseW * 0.7 && leatherR > leatherL) {
      const band = leatherR - leatherL;
      if (caseW > 16 && band > caseW * 0.4 && band < caseW * 0.95) strap = band / caseW;
    }
  }
  if (bezel < 0.7) return null;
  return { bezel, strap };
}

/** Inner edge of a dark painted dive bezel. Orange/teal/black rings must not be cropped as the dial. */
function darkDiveBezelInnerFrac(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  circle: CircleRead,
) {
  const ring = (from: number, to: number) => {
    let luma = 0;
    let chroma = 0;
    let n = 0;
    for (let i = 0; i < 48; i++) {
      const angle = (i / 48) * Math.PI * 2;
      const t = (from + to) / 2;
      const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * t);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * t);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      luma += (red + green + blue) / 3;
      chroma += Math.max(red, green, blue) - Math.min(red, green, blue);
      n += 1;
    }
    if (!n) return null;
    return { luma: luma / n, chroma: chroma / n };
  };
  const face = ring(0.28, 0.48);
  if (!face || face.chroma < 26 || face.luma < 60) return null;
  let inner = -1;
  for (let t = 0.52; t <= 0.88; t += 0.02) {
    const band = ring(t, t + 0.04);
    if (!band) continue;
    if (band.luma < 88 && band.luma < face.luma - 36) {
      inner = t;
      break;
    }
  }
  if (inner < 0) return null;
  const confirm = ring(Math.min(0.9, inner + 0.06), Math.min(0.94, inner + 0.12));
  if (!confirm || confirm.luma > 110) return null;
  return Math.min(0.72, Math.max(0.58, inner - 0.02));
}

function measureBezelBorder(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  circle: CircleRead,
  bezel: BezelStyle,
  hasAccent: boolean,
  accentWide: boolean,
) {
  // Sample clean diagonal-horizontal arcs avoiding 12/6 lugs and 3 o'clock crown.
  const angles: number[] = [];
  for (const deg of [22, 30, 38, 46, 54, 126, 134, 142, 150, 158, 202, 210, 218, 226, 234, 306, 314, 322, 330, 338]) {
    angles.push((deg * Math.PI) / 180);
  }
  const steps = 28;
  const rStart = 0.56;
  const rEnd = 0.98;
  const lumas: number[] = [];
  const ripples: number[] = [];
  const warms: number[] = [];
  const rgbs: [number, number, number][] = [];

  for (let s = 0; s < steps; s++) {
    const f = rStart + ((rEnd - rStart) * s) / (steps - 1);
    const ringLuma: number[] = [];
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let warmHits = 0;
    for (const a of angles) {
      const x = Math.round(circle.cx + Math.cos(a) * circle.radius * f);
      const y = Math.round(circle.cy + Math.sin(a) * circle.radius * f);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const idx = (y * width + x) * 4;
      if (isSheet(data, idx)) continue;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      ringLuma.push((r + g + b) / 3);
      rSum += r;
      gSum += g;
      bSum += b;
      if (r > g + 8 && r > b + 16) warmHits += 1;
    }
    const n = Math.max(1, ringLuma.length);
    const sorted = [...ringLuma].sort((a, b) => a - b);
    lumas.push(sorted[Math.floor(sorted.length / 2)] ?? 128);
    let rip = 0;
    for (let k = 1; k < ringLuma.length; k++) rip += Math.abs(ringLuma[k] - ringLuma[k - 1]);
    ripples.push(ringLuma.length > 1 ? rip / (ringLuma.length - 1) : 0);
    warms.push(warmHits / n);
    rgbs.push([rSum / n, gSum / n, bSum / n]);
  }

  const fracAt = (s: number) => rStart + ((rEnd - rStart) * s) / (steps - 1);

  if (bezel === "fluted") {
    // A coloured dial ends where the metal rim begins. Keeping the dial at the outer ridges paints it over the flutes.
    const dial = rgbs[Math.floor(steps * 0.2)];
    const dialLuma = (dial[0] + dial[1] + dial[2]) / 3;
    let colorEdge = -1;
    for (let s = Math.floor(steps * 0.35); s < steps - 2; s++) {
      const rgb = rgbs[s];
      const next = rgbs[s + 1];
      const luma = (rgb[0] + rgb[1] + rgb[2]) / 3;
      const spread = Math.max(rgb[0], rgb[1], rgb[2]) - Math.min(rgb[0], rgb[1], rgb[2]);
      const dist = Math.hypot(rgb[0] - dial[0], rgb[1] - dial[1], rgb[2] - dial[2]);
      const nextDist = Math.hypot(next[0] - dial[0], next[1] - dial[1], next[2] - dial[2]);
      const metal = (rgb[0] > rgb[2] + 18 && rgb[0] > 120) || (spread < 28 && luma > dialLuma + 35 && luma > 120);
      if (dist > 70 && nextDist > 60 && (metal || luma > dialLuma + 50)) {
        colorEdge = s;
        break;
      }
    }
    if (colorEdge >= 0) return Math.min(0.9, Math.max(0.72, fracAt(colorEdge)));
    // The ridges are the outer rim. Dial sunburst also ripples, so a scan from the inside draws the border too wide.
    const outer = ripples.slice(Math.floor(steps * 0.72));
    const maxRip = Math.max(...outer, 0);
    let edge = Math.floor(steps * 0.82);
    for (let s = steps - 3; s >= Math.floor(steps * 0.55); s--) {
      if (ripples[s] < Math.max(8, maxRip * 0.4)) {
        edge = s + 1;
        break;
      }
    }
    return Math.min(0.94, Math.max(0.88, fracAt(edge)));
  }

  if (hasAccent && accentWide) {
    // Wide two-tone bezel (e.g. Bellissima rose-gold inner bezel inside steel rim).
    for (let s = 3; s < steps - 2; s++) {
      if (warms[s] >= 0.35 && warms[s + 1] >= 0.35) {
        return Math.min(0.78, Math.max(0.68, fracAt(s) - 0.01));
      }
    }
    return 0.72;
  }

  // Smooth bezel: detect where the inner dial ground transitions sharply into the outer rim.
  const dialRef = rgbs.slice(0, 5).reduce(
    (acc, c) => [acc[0] + c[0] / 5, acc[1] + c[1] / 5, acc[2] + c[2] / 5],
    [0, 0, 0],
  );
  const dialLuma = (dialRef[0] + dialRef[1] + dialRef[2]) / 3;
  // Dark or saturated colored dial + thin bright rim (e.g. black, navy, emerald, burgundy): scan inward from rim for bright-to-dark drop.
  if (dialLuma < 118) {
    for (let s = steps - 2; s >= Math.floor(steps * 0.35); s--) {
      if (lumas[s] < Math.max(105, dialLuma + 28) && lumas[s + 1] > Math.max(125, dialLuma + 42)) {
        return Math.min(0.93, Math.max(0.75, fracAt(s + 1)));
      }
    }
  }

  let bestStep = -1;
  let bestScore = 0;
  for (let s = Math.floor(steps * 0.32); s < steps - 1; s++) {
    const grad =
      Math.abs(lumas[s + 1] - lumas[s - 1]) +
      Math.hypot(rgbs[s + 1][0] - rgbs[s - 1][0], rgbs[s + 1][1] - rgbs[s - 1][1], rgbs[s + 1][2] - rgbs[s - 1][2]) * 0.45;
    if (grad > bestScore) {
      bestScore = grad;
      bestStep = s;
    }
  }
  if (bestStep >= 0 && bestScore > 20) {
    return Math.min(0.92, Math.max(0.7, fracAt(bestStep)));
  }
  return hasAccent ? 0.79 : 0.82;
}

function detectLugStyle(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead): LugStyle {
  const r = circle.radius;
  if (r < 14) return "tapered";
  const measureRow = (y: number) => {
    let minX = width;
    let maxX = -1;
    let hits = 0;
    let centerHits = 0;
    let wingHits = 0;
    const x0 = Math.max(0, Math.round(circle.cx - r * 0.72));
    const x1 = Math.min(width - 1, Math.round(circle.cx + r * 0.72));
    for (let x = x0; x <= x1; x++) {
      if (isSheet(data, (y * width + x) * 4)) continue;
      hits += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      const dx = Math.abs(x - circle.cx);
      if (dx < r * 0.2) centerHits += 1;
      else if (dx <= r * 0.54) wingHits += 1;
    }
    const span = maxX >= minX ? maxX - minX + 1 : 0;
    return { span, hits, centerHits, wingHits };
  };

  const shoulderSpans: number[] = [];
  const bandSpans: number[] = [];
  let hollowCenterRows = 0;
  let centerBarRows = 0;
  let shoulderChecks = 0;

  for (const sign of [-1, 1]) {
    for (const k of [1.015, 1.035, 1.055]) {
      const y = Math.round(circle.cy + sign * r * k);
      if (y < 0 || y >= height) continue;
      const row = measureRow(y);
      if (row.centerHits >= r * 0.18 && row.wingHits < row.centerHits * 0.6) centerBarRows += 1;
    }
    for (const k of [1.02, 1.045, 1.07, 1.1]) {
      const y = Math.round(circle.cy + sign * r * k);
      if (y < 0 || y >= height) continue;
      const row = measureRow(y);
      shoulderChecks += 1;
      if (row.span > 4) shoulderSpans.push(row.span);
      if (row.span > r * 0.35 && row.centerHits < r * 0.15) hollowCenterRows += 1;
    }
    for (const k of [1.26, 1.34, 1.42]) {
      const y = Math.round(circle.cy + sign * r * k);
      if (y < 0 || y >= height) continue;
      const row = measureRow(y);
      if (row.span > 4) bandSpans.push(row.span);
    }
  }

  if (shoulderChecks > 0 && hollowCenterRows >= 2) return "straight";
  const shoulderW = medianNum(shoulderSpans);
  const bandW = medianNum(bandSpans);
  if (centerBarRows >= 2 && (bandW > r * 0.48 || bandW < 0)) return "center";
  if (shoulderW > 0 && shoulderW < r * 0.45 && (bandW < 0 || bandW > shoulderW * 1.4)) return "center";
  if (shoulderW > 0 && bandW > 0 && shoulderW <= bandW * 1.12) return "hooded";
  if (shoulderW < 0) return "hooded";
  // Integrated case: the end link is a solid bar and it is wider than the band below it.
  // Horns are hollow or narrower than the band, so they stay tapered or straight.
  if (shoulderW > r * 0.85 && bandW > r * 0.55 && shoulderW > bandW * 1.12 && hollowCenterRows === 0) return "integrated";
  return "tapered";
}

function findOvalDial(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead): CircleRead {
  const metalAt = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return true;
    const index = (y * width + x) * 4;
    if (isSheet(data, index) || data[index + 3] < 128) return false;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const luma = (red + green + blue) / 3;
    const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
    return luma > 55 && luma < 220 && spread < 55;
  };
  const lightAt = (x: number, y: number) => {
    if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2) return false;
    const index = (y * width + x) * 4;
    if (data[index + 3] < 128) return false;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const luma = (red + green + blue) / 3;
    const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
    return luma > 190 && spread < 40;
  };
  let best: CircleRead | null = null;
  let bestScore = 0;
  const x0 = Math.max(4, Math.round(circle.cx - circle.radius * 0.8));
  const x1 = Math.min(width - 5, Math.round(circle.cx + circle.radius * 0.8));
  const y0 = Math.max(4, Math.round(circle.cy - circle.ry * 0.45));
  const y1 = Math.min(height - 5, Math.round(circle.cy + circle.ry * 0.45));
  for (let y = y0; y <= y1; y += 4) {
    for (let x = x0; x <= x1; x += 4) {
      if (!lightAt(x, y) || !lightAt(x - 8, y) || !lightAt(x + 8, y) || !lightAt(x, y - 8) || !lightAt(x, y + 8)) continue;
      const reach = (dx: number, dy: number, limit: number) => {
        let run = 0;
        let edge = 0;
        for (let step = 2; step < limit; step++) {
          const px = Math.round(x + dx * step);
          const py = Math.round(y + dy * step);
          if (px < 1 || py < 1 || px >= width - 1 || py >= height - 1) return edge || step;
          if (metalAt(px, py)) {
            run += 1;
            if (run === 1) edge = step;
            if (run >= 6) return edge;
          } else {
            run = 0;
          }
        }
        return 0;
      };
      const left = reach(-1, 0, circle.radius);
      const right = reach(1, 0, circle.radius);
      const up = reach(0, -1, circle.ry);
      const down = reach(0, 1, circle.ry);
      if (left < 6 || right < 6 || up < 8 || down < 8) continue;
      const radius = (left + right) / 2;
      const ry = (up + down) / 2;
      if (ry < radius * 1.15 || ry > radius * 2.1) continue;
      const score = radius * ry;
      if (score > bestScore) {
        bestScore = score;
        best = {
          ...circle,
          kind: "oval",
          cx: x + (right - left) / 2,
          cy: y + (down - up) / 2,
          radius,
          ry,
        };
      }
    }
  }
  return best ?? { ...circle, kind: "oval" };
}

function ovalDialBounds(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const cx = Math.round(circle.cx);
  const cy = Math.round(circle.cy);
  const rx = Math.max(10, circle.radius);
  const ry = Math.max(10, circle.ry);
  const isBrightDial = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const idx = (y * width + x) * 4;
    if (isSheet(data, idx)) return false;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const luma = (r + g + b) / 3;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    return luma > 168 && spread < 36;
  };
  let maxX = 0;
  for (let d = 2; d < rx * 0.95; d++) {
    if (isBrightDial(cx + d, cy) || isBrightDial(cx - d, cy)) maxX = d;
    else if (d > rx * 0.4) break;
  }
  let maxY = 0;
  for (let d = 2; d < ry * 0.95; d++) {
    if (isBrightDial(cx, cy + d) || isBrightDial(cx, cy - d)) maxY = d;
    else if (d > ry * 0.35) break;
  }
  return {
    rx: Math.min(0.92, Math.max(0.86, maxX > rx * 0.35 ? maxX / rx : 0.86)),
    ry: Math.min(0.9, Math.max(0.84, maxY > ry * 0.28 ? maxY / ry : 0.84)),
  };
}

function detectOvalStones(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  circle: CircleRead,
  bounds: { rx: number; ry: number },
): 0 | 4 | 6 {
  let leftHits = 0;
  let rightHits = 0;
  const rx0 = circle.radius * (bounds.rx + 0.04);
  const rx1 = circle.radius * 0.94;
  const ryLim = circle.ry * 0.42;
  for (const side of [-1, 1]) {
    for (let dy = -ryLim; dy <= ryLim; dy += 2) {
      let bright = 0;
      let dark = 0;
      for (let dr = rx0; dr <= rx1; dr += 1) {
        const x = Math.round(circle.cx + side * dr);
        const y = Math.round(circle.cy + dy);
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const idx = (y * width + x) * 4;
        const luma = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
        if (luma > 185) bright += 1;
        else if (luma < 95) dark += 1;
      }
      if (bright >= 1 && dark >= 1 && bright + dark >= 3) {
        if (side < 0) leftHits += 1;
        else rightHits += 1;
      }
    }
  }
  return leftHits >= 2 && rightHits >= 2 ? 6 : 0;
}

function whiteDialCircle(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  minLuma = 168,
  maxFrac = 0.48,
  frame: "core" | "full" = "core",
): CircleRead | null {
  const step = 2;
  const cols = Math.ceil(width / step);
  const rows = Math.ceil(height / step);
  const bright = new Uint8Array(cols * rows);
  const at = (x: number, y: number) => y * cols + x;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const px = x * step;
      const py = y * step;
      if (px >= width || py >= height) continue;
      const index = (py * width + px) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma < minLuma || spread > 34) continue;
      if (red > green + 8 && red > blue + 8) continue;
      bright[at(x, y)] = 1;
    }
  }
  const seen = new Uint8Array(bright.length);
  const stack: number[] = [];
  let best: number[] = [];
  for (let start = 0; start < bright.length; start += 1) {
    if (!bright[start] || seen[start]) continue;
    const cells: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const cell = stack.pop() as number;
      cells.push(cell);
      const x = cell % cols;
      const y = (cell - x) / cols;
      const next = [cell - 1, cell + 1, cell - cols, cell + cols];
      for (const n of next) {
        if (n < 0 || n >= bright.length || seen[n] || !bright[n]) continue;
        if (n === cell - 1 && x === 0) continue;
        if (n === cell + 1 && x === cols - 1) continue;
        seen[n] = 1;
        stack.push(n);
      }
    }
    if (cells.length > best.length) best = cells;
  }
  if (best.length < 40) return null;
  let sumX = 0;
  let sumY = 0;
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  for (const cell of best) {
    const x = (cell % cols) * step;
    const y = Math.floor(cell / cols) * step;
    sumX += x;
    sumY += y;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const cx = frame === "full" ? (minX + maxX) / 2 : sumX / best.length;
  const cy = frame === "full" ? (minY + maxY) / 2 : sumY / best.length;
  const dxs = best.map((cell) => Math.abs((cell % cols) * step - cx));
  const dys = best.map((cell) => Math.abs(Math.floor(cell / cols) * step - cy));
  dxs.sort((a, b) => a - b);
  dys.sort((a, b) => a - b);
  const radius = frame === "full" ? Math.max(8, (maxX - minX) / 2) : dxs[Math.floor(dxs.length * 0.9)] * 1.08;
  const ry = frame === "full" ? Math.max(8, (maxY - minY) / 2) : dys[Math.floor(dys.length * 0.9)] * 1.08;
  if (radius < 10 || ry < 10 || Math.max(radius, ry) > Math.min(width, height) * maxFrac) return null;
  return { kind: "chrono", cx, cy, radius, ry };
}

/** Inner dive face: crop at the bezel hole so hour markers are not sliced. */
function cropDiveDial(
  image: CanvasImageSource & { width: number; height: number },
  sampleWidth: number,
  sampleHeight: number,
  circle: CircleRead,
  holeFrac: number,
  fillHex: string,
) {
  const scaleX = image.width / sampleWidth;
  const scaleY = image.height / sampleHeight;
  const radius = circle.radius * holeFrac * ((scaleX + scaleY) / 2);
  const cx = circle.cx * scaleX;
  const cy = circle.cy * scaleY;
  const size = 768;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = fillHex;
  ctx.fillRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(image, cx - radius, cy - radius, radius * 2, radius * 2, 0, 0, size, size);
  const parsed = Number.parseInt(fillHex.replace("#", ""), 16);
  if (!Number.isFinite(parsed)) return canvas;
  const fillR = (parsed >> 16) & 255;
  const fillG = (parsed >> 8) & 255;
  const fillB = parsed & 255;
  const imageData = ctx.getImageData(0, 0, size, size);
  const data = imageData.data;
  const mid = size / 2;
  const rim = size / 2 - 1;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dist = Math.hypot(x - mid, y - mid);
      if (dist < rim * 0.9 || dist > rim) continue;
      const index = (y * size + x) * 4;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma > 140 && chroma < 120) continue;
      if (Math.abs(red - fillR) < 52 && Math.abs(green - fillG) < 52 && Math.abs(blue - fillB) < 52) continue;
      if (red > 140 && red > blue + 16 && green > 38) continue;
      data[index] = fillR;
      data[index + 1] = fillG;
      data[index + 2] = fillB;
      data[index + 3] = 255;
    }
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function dialCanvasHasInk(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return true;
  const { width, height } = canvas;
  const step = Math.max(2, Math.floor(Math.min(width, height) / 64));
  const data = ctx.getImageData(0, 0, width, height).data;
  let ink = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const index = (y * width + x) * 4;
      if (data[index + 3] < 32) continue;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      if (luma < 252 || data[index + 3] < 250) ink += 1;
    }
  }
  return ink > 12;
}

function maskDialCanvasCircle(canvas: HTMLCanvasElement) {
  const size = canvas.width;
  if (size < 8 || canvas.height !== size) return canvas;
  const out = document.createElement("canvas");
  out.width = size;
  out.height = size;
  const ctx = out.getContext("2d");
  if (!ctx) return canvas;
  ctx.drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.fill();
  return out;
}

function maskDialCanvasRoundedSquare(canvas: HTMLCanvasElement, cornerFrac = 0.12) {
  const { width, height } = canvas;
  if (width < 8 || height < 8) return canvas;
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const ctx = out.getContext("2d");
  if (!ctx) return canvas;
  ctx.drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  const r = Math.min(width, height) * cornerFrac;
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(width - r, 0);
  ctx.quadraticCurveTo(width, 0, width, r);
  ctx.lineTo(width, height - r);
  ctx.quadraticCurveTo(width, height, width - r, height);
  ctx.lineTo(r, height);
  ctx.quadraticCurveTo(0, height, 0, height - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fill();
  return out;
}

/** Shift a round dial crop so its ink sits on the canvas center (fixes crescent gaps in 3D). */
function centerDialCanvas(canvas: HTMLCanvasElement) {
  const size = canvas.width;
  if (size < 8 || canvas.height !== size) return canvas;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const image = ctx.getImageData(0, 0, size, size);
  const data = image.data;
  let sumX = 0;
  let sumY = 0;
  let mass = 0;
  const cx0 = size / 2;
  const cy0 = size / 2;
  const faceR = size / 2 - 2;
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      if (Math.hypot(x - cx0, y - cy0) > faceR) continue;
      const index = (y * size + x) * 4;
      const alpha = data[index + 3];
      if (alpha < 40) continue;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      if (luma > 248 && alpha > 250) continue;
      const w = alpha / 255;
      sumX += x * w;
      sumY += y * w;
      mass += w;
    }
  }
  if (mass < 24) return canvas;
  const shiftX = Math.round(cx0 - sumX / mass);
  const shiftY = Math.round(cy0 - sumY / mass);
  if (Math.abs(shiftX) < 2 && Math.abs(shiftY) < 2) return canvas;
  const out = document.createElement("canvas");
  out.width = size;
  out.height = size;
  const octx = out.getContext("2d");
  if (!octx) return canvas;
  octx.drawImage(canvas, shiftX, shiftY);
  return out;
}

function cropCircle(
  image: CanvasImageSource & { width: number; height: number },
  sampleWidth: number,
  sampleHeight: number,
  circle: CircleRead,
  fraction: number,
  fillHex?: string,
  pad = 1,
) {
  const scaleX = image.width / sampleWidth;
  const scaleY = image.height / sampleHeight;
  const grow = Math.max(1, pad);
  const radius = circle.radius * fraction * grow * ((scaleX + scaleY) / 2);
  const cx = circle.cx * scaleX;
  const cy = circle.cy * scaleY;
  const size = 640;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.clip();
  if (fillHex) {
    ctx.fillStyle = fillHex;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.drawImage(image, cx - radius, cy - radius, radius * 2, radius * 2, 0, 0, size, size);
  if (grow > 1 && fillHex) preserveOuterLume(ctx, size, grow, fillHex);
  return canvas;
}

function preserveOuterLume(
  ctx: CanvasRenderingContext2D,
  size: number,
  grow: number,
  fillHex: string,
) {
  const parsed = Number.parseInt(fillHex.replace("#", ""), 16);
  if (!Number.isFinite(parsed)) return;
  const fillR = (parsed >> 16) & 255;
  const fillG = (parsed >> 8) & 255;
  const fillB = parsed & 255;
  const faceR = (size / 2 - 1) / grow;
  const image = ctx.getImageData(0, 0, size, size);
  const data = image.data;
  const cx = size / 2;
  const cy = size / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist < faceR || dist > size / 2 - 0.5) continue;
      const index = (y * size + x) * 4;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
      const lume = luma > 140 && chroma < 120;
      const paint = red > 140 && red > blue + 16 && green > 38;
      if (lume || paint) continue;
      data[index] = fillR;
      data[index + 1] = fillG;
      data[index + 2] = fillB;
      data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

function cropRing(
  image: CanvasImageSource & { width: number; height: number },
  sampleWidth: number,
  sampleHeight: number,
  circle: CircleRead,
  innerFrac: number,
  outerFrac: number,
) {
  const scaleX = image.width / sampleWidth;
  const scaleY = image.height / sampleHeight;
  const scale = (scaleX + scaleY) / 2;
  const outer = circle.radius * outerFrac * scale;
  const inner = circle.radius * innerFrac * scale;
  const cx = circle.cx * scaleX;
  const cy = circle.cy * scaleY;
  const size = 640;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(image, cx - outer, cy - outer, outer * 2, outer * 2, 0, 0, size, size);
  const hole = Math.max(4, (inner / Math.max(1, outer)) * (size / 2));
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, hole, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#0a0a0a";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

function cropEllipse(
  image: CanvasImageSource & { width: number; height: number },
  sampleWidth: number,
  sampleHeight: number,
  circle: CircleRead,
  rxFrac: number,
  ryFrac: number,
) {
  const scaleX = image.width / sampleWidth;
  const scaleY = image.height / sampleHeight;
  const rx = circle.radius * rxFrac * scaleX;
  const ry = circle.ry * ryFrac * scaleY;
  const cx = circle.cx * scaleX;
  const cy = circle.cy * scaleY;
  const size = 640;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, size / 2 - 2, size / 2 - 2, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(image, cx - rx, cy - ry, rx * 2, ry * 2, 0, 0, size, size);
  return canvas;
}

function metalColor(data: Uint8ClampedArray, width: number, height: number) {
  const samples: { red: number; green: number; blue: number; luma: number; spread: number }[] = [];
  const step = 3;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      if (luma < 90) continue;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      samples.push({ red, green, blue, luma, spread });
    }
  }
  if (samples.length < 8) return "#d5d8de";
  const colored = samples.filter((sample) => sample.spread >= 22 && !isLeatherPixel(sample.red, sample.green, sample.blue));
  const source = colored.length > samples.length * 0.45 && colored.length > 40 ? colored : samples;
  source.sort((a, b) => a.luma - b.luma);
  // Pick the midtone band to avoid white specular highlights and deep shadows.
  // Do not add a saturation/brightness gain: it changed silver into pale gold
  // and shifted gold/rose finishes away from the uploaded photo.
  const start = Math.floor(source.length * 0.38);
  const end = Math.max(start + 1, Math.floor(source.length * 0.62));
  const chosen = source.slice(start, end);
  let red = 0;
  let green = 0;
  let blue = 0;
  for (const sample of chosen) {
    red += sample.red;
    green += sample.green;
    blue += sample.blue;
  }
  const hex = (value: number) => Math.round(value / chosen.length).toString(16).padStart(2, "0");
  return `#${hex(red)}${hex(green)}${hex(blue)}`;
}

function photoSpread(data: Uint8ClampedArray, width: number, height: number) {
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let seen = false;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (isSheet(data, (y * width + x) * 4)) continue;
      seen = true;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (!seen) return 1;
  const boxW = Math.max(1, maxX - minX);
  const boxH = Math.max(1, maxY - minY);
  return Math.max(boxW, boxH) / Math.min(boxW, boxH);
}

function underCase(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  circle: CircleRead,
) {
  const top = Math.min(height - 1, Math.round(circle.cy + Math.max(circle.ry, circle.radius) * 1.05));
  let left = width;
  let right = 0;
  let bottom = top;
  for (let y = top; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (isSheet(data, (y * width + x) * 4)) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y > bottom) bottom = y;
    }
  }
  if (right - left < 12 || bottom - top < 12) return null;
  const cropW = right - left + 1;
  const cropH = bottom - top + 1;
  const out = new Uint8ClampedArray(cropW * cropH * 4);
  for (let y = 0; y < cropH; y++) {
    for (let x = 0; x < cropW; x++) {
      const src = ((top + y) * width + (left + x)) * 4;
      const dst = (y * cropW + x) * 4;
      out[dst] = data[src] ?? 255;
      out[dst + 1] = data[src + 1] ?? 255;
      out[dst + 2] = data[src + 2] ?? 255;
      out[dst + 3] = data[src + 3] ?? 255;
    }
  }
  return { data: out, width: cropW, height: cropH };
}

/** Bracelet under the case, from the full photo, so five link seams stay apart. */
function sampleFrontBand(
  image: CanvasImageSource & { width: number; height: number },
  probe: { width: number; height: number },
  data: Uint8ClampedArray,
  circle: CircleRead,
) {
  const topP = Math.min(probe.height - 1, Math.round(circle.cy + Math.max(circle.ry, circle.radius) * 1.05));
  let leftP = probe.width;
  let rightP = 0;
  let bottomP = topP;
  for (let y = topP; y < probe.height; y += 2) {
    for (let x = 0; x < probe.width; x += 2) {
      if (isSheet(data, (y * probe.width + x) * 4)) continue;
      if (x < leftP) leftP = x;
      if (x > rightP) rightP = x;
      if (y > bottomP) bottomP = y;
    }
  }
  if (rightP - leftP < 12 || bottomP - topP < 12) return null;
  const left = Math.max(0, Math.floor((leftP / probe.width) * image.width));
  const top = Math.max(0, Math.floor((topP / probe.height) * image.height));
  const cropW = Math.min(image.width - left, Math.ceil(((rightP - leftP + 1) / probe.width) * image.width));
  const cropH = Math.min(image.height - top, Math.ceil(((bottomP - topP + 1) / probe.height) * image.height));
  if (cropW < 8 || cropH < 8) return null;
  const scale = Math.min(180 / cropW, 640 / cropH);
  const width = Math.max(1, Math.round(cropW * scale));
  const height = Math.max(1, Math.round(cropH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, left, top, cropW, cropH, 0, 0, width, height);
  return { data: ctx.getImageData(0, 0, width, height).data, width, height };
}

function sideDepth(data: Uint8ClampedArray, width: number, height: number) {
  const spans: number[] = [];
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < height; y++) {
    let left = -1;
    let right = -1;
    for (let x = 0; x < width; x++) {
      if (isSheet(data, (y * width + x) * 4)) continue;
      if (left < 0) left = x;
      right = x;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    if (left >= 0) spans.push(right - left + 1);
  }
  const boxW = Math.max(1, maxX - minX);
  const boxH = Math.max(1, maxY - minY);
  // A three-quarter face is not the edge, so it cannot set the thickness.
  if (Math.max(boxW, boxH) / Math.min(boxW, boxH) < 2) return 0.9;
  if (spans.length < 8) return 1;
  const sorted = [...spans].sort((a, b) => a - b);
  const thickness = sorted[Math.floor(sorted.length * 0.45)] ?? 1;
  let diameter = 0;
  for (const span of spans) {
    if (span > thickness * 0.55) diameter += 1;
  }
  if (diameter < 4) return 1;
  const measured = thickness / diameter;
  return Math.min(1.3, Math.max(0.82, measured / 0.24));
}

/** A caseback photo has the disc and the lugs, not a bracelet hanging off the case. */
function bareCaseback(image: CanvasImageSource & { width: number; height: number }) {
  const read = sampleImage(image);
  const circle = caseCircle(read.data, read.width, read.height);
  if (circle.radius < 16) return false;
  const band = underCase(dropBackdrop(read.data, read.width, read.height), read.width, read.height, circle);
  if (!band) return true;
  return band.height < circle.radius * 0.85;
}

/** The dial's blue is not the steel. The bezel, the lugs, and the joint use the bracelet steel. */
function matchSteelCase(design: WatchDesign) {
  if (!design.bracelet) return;
  const shell = rgb(design.caseColor);
  const band = rgb(design.bandColor);
  if (!shell || !band) return;
  const spread = (color: number[]) => Math.max(color[0], color[1], color[2]) - Math.min(color[0], color[1], color[2]);
  const luma = (color: number[]) => (color[0] + color[1] + color[2]) / 3;
  const shellCool = shell[2] > shell[0] + 8;
  const bandCool = band[2] > band[0] + 8;
  const bandLuma = luma(band);
  if (!shellCool || bandCool || spread(band) > 22 || bandLuma < 130 || bandLuma > 210) return;
  design.caseColor = design.bandColor;
  design.metal = design.bandColor;
  design.crownColor = design.bandColor;
}

function colorDelta(hexA: string, hexB: string) {
  const a = rgb(hexA);
  const b = rgb(hexB);
  if (!a || !b) return 0;
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

function isCoolGreyMeshHex(hex: string) {
  const parts = rgb(hex);
  if (!parts) return false;
  const luma = (parts[0] + parts[1] + parts[2]) / 3;
  const spread = Math.max(parts[0], parts[1], parts[2]) - Math.min(parts[0], parts[1], parts[2]);
  if (luma < 72 || luma > 176 || spread > 44) return false;
  return !warmColorHex(hex);
}

/** Bright aperture through a round case: tall slot, wide slot, or full disc. */
function verticalSlotDial(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const cx = circle.cx;
  const cy = circle.cy;
  const slotHalfW = Math.max(4, circle.radius * 0.1);
  const slotHalfH = circle.radius * 0.44;
  let bright = 0;
  let total = 0;
  let minBrightY = height;
  let maxBrightY = 0;
  for (let y = Math.round(cy - slotHalfH); y <= Math.round(cy + slotHalfH); y += 1) {
    for (let x = Math.round(cx - slotHalfW); x <= Math.round(cx + slotHalfW); x += 1) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const dx = (x - cx) / Math.max(1, circle.radius);
      const dy = (y - cy) / Math.max(1, circle.ry);
      if (dx * dx + dy * dy > 0.86) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      total += 1;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma > 168 && spread < 58) {
        bright += 1;
        minBrightY = Math.min(minBrightY, y);
        maxBrightY = Math.max(maxBrightY, y);
      }
    }
  }
  if (total < 24 || bright / total < 0.26) return null;
  const spanY = maxBrightY - minBrightY;
  const spanX = slotHalfW * 2;
  if (spanY < spanX * 1.55) return null;
  return { score: bright / total, aspect: spanY / Math.max(1, spanX) };
}

function horizontalSlotDial(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const cx = circle.cx;
  const cy = circle.cy;
  const slotHalfH = Math.max(4, circle.radius * 0.1);
  const slotHalfW = circle.radius * 0.44;
  let bright = 0;
  let total = 0;
  let minBrightX = width;
  let maxBrightX = 0;
  for (let y = Math.round(cy - slotHalfH); y <= Math.round(cy + slotHalfH); y += 1) {
    for (let x = Math.round(cx - slotHalfW); x <= Math.round(cx + slotHalfW); x += 1) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const dx = (x - cx) / Math.max(1, circle.radius);
      const dy = (y - cy) / Math.max(1, circle.ry);
      if (dx * dx + dy * dy > 0.86) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      total += 1;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma > 168 && spread < 58) {
        bright += 1;
        minBrightX = Math.min(minBrightX, x);
        maxBrightX = Math.max(maxBrightX, x);
      }
    }
  }
  if (total < 24 || bright / total < 0.26) return null;
  const spanX = maxBrightX - minBrightX;
  const spanY = slotHalfH * 2;
  if (spanX < spanY * 1.55) return null;
  return { score: bright / total, aspect: spanX / Math.max(1, spanY) };
}

/** Gold or steel ring around a small aperture; not a full white dial disc. */
function solidMetalRingAroundFace(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  let ring = 0;
  let bright = 0;
  let metal = 0;
  for (let step = 0; step < 56; step += 1) {
    const angle = (step / 56) * Math.PI * 2;
    for (const frac of [0.56, 0.66, 0.76]) {
      const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * frac);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * frac);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      ring += 1;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma > 172 && spread < 58) bright += 1;
      if (spread > 10 && luma > 105 && luma < 228 && red > blue + 8) metal += 1;
    }
  }
  if (ring < 36) return false;
  return bright / ring < 0.32 && metal / ring > 0.22;
}

/** Full white dials are bright across the face; slot dials are bright only in a narrow strip. */
function faceIsNarrowAperture(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead, vertical: boolean) {
  const cx = circle.cx;
  const cy = circle.cy;
  const narrowHalf = circle.radius * (vertical ? 0.11 : 0.11);
  const wideR = circle.radius * 0.38;
  let narrowBright = 0;
  let narrowTotal = 0;
  let wideBright = 0;
  let wideTotal = 0;
  for (let y = Math.round(cy - circle.radius * 0.42); y <= Math.round(cy + circle.radius * 0.42); y += 2) {
    for (let x = Math.round(cx - circle.radius * 0.42); x <= Math.round(cx + circle.radius * 0.42); x += 2) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const dx = (x - cx) / Math.max(1, circle.radius);
      const dy = (y - cy) / Math.max(1, circle.ry);
      if (dx * dx + dy * dy > 0.78) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      const spread =
        Math.max(data[index], data[index + 1], data[index + 2]) - Math.min(data[index], data[index + 1], data[index + 2]);
      const isBright = luma > 168 && spread < 58;
      const inNarrow = vertical ? Math.abs(x - cx) <= narrowHalf : Math.abs(y - cy) <= narrowHalf;
      const inWide = (x - cx) * (x - cx) + (y - cy) * (y - cy) <= wideR * wideR;
      if (inNarrow) {
        narrowTotal += 1;
        if (isBright) narrowBright += 1;
      }
      if (inWide) {
        wideTotal += 1;
        if (isBright) wideBright += 1;
      }
    }
  }
  if (narrowTotal < 12 || wideTotal < 20) return false;
  const narrowFrac = narrowBright / narrowTotal;
  const wideFrac = wideBright / wideTotal;
  return narrowFrac > 0.34 && wideFrac < 0.52 && narrowFrac > wideFrac + 0.12;
}

function detectDialWindow(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead): DialWindow {
  if (subdialCount(data, width, height, circle) >= 2) return "full";
  if (hasSidePushers(data, width, height, circle)) return "full";
  const vertical = verticalSlotDial(data, width, height, circle);
  const horizontal = horizontalSlotDial(data, width, height, circle);
  const narrowVertical = vertical && vertical.score >= 0.38 && faceIsNarrowAperture(data, width, height, circle, true);
  const narrowHorizontal = horizontal && horizontal.score >= 0.38 && faceIsNarrowAperture(data, width, height, circle, false);
  const metalRing = solidMetalRingAroundFace(data, width, height, circle);
  if (narrowVertical && (metalRing || vertical.score >= 0.44)) {
    if (!narrowHorizontal || vertical!.score >= horizontal!.score) return "slot-vertical";
  }
  if (narrowHorizontal && (metalRing || horizontal!.score >= 0.44)) {
    return "slot-horizontal";
  }
  return "full";
}

function cropDialWindow(
  front: CanvasImageSource & { width: number; height: number },
  sampleWidth: number,
  sampleHeight: number,
  circle: CircleRead,
  window: Exclude<DialWindow, "full">,
  dialColor: string,
) {
  const slotHalfW = window === "slot-vertical" ? circle.radius * 0.13 : circle.radius * 0.4;
  const slotHalfH = window === "slot-vertical" ? circle.radius * 0.4 : circle.radius * 0.13;
  return (
    cropRect(front, sampleWidth, sampleHeight, {
      left: circle.cx - slotHalfW,
      right: circle.cx + slotHalfW,
      top: circle.cy - slotHalfH,
      bottom: circle.cy + slotHalfH,
    }) ?? cropCircle(front, sampleWidth, sampleHeight, circle, 0.9, dialColor)
  );
}

/** Only true slot-in-disk watches; never rewrite a normal round dial crop. */
function applyApertureDialFromPhoto(design: WatchDesign, front: CanvasImageSource & { width: number; height: number }) {
  if (design.dialSourceRejected || design.diveBezel || design.squareChrono) return;
  if (design.kind !== "round" && design.kind !== "chrono") return;
  const read = sampleImage(front);
  const circle =
    findCircularWatchHead(read.data, read.width, read.height) ??
    resolveFrontCircle(read.data, read.width, read.height);
  if (circle.kind === "square" || circle.kind === "oval" || circle.radius < 10) return;
  const window = detectDialWindow(read.data, read.width, read.height, circle);
  design.dialWindow = window;
  if (window === "full") return;
  const inner = { ...circle, radius: circle.radius * 0.62, ry: circle.ry * 0.62 };
  design.dialColor = faceColor(read.data, read.width, read.height, inner);
  design.dial = cropDialWindow(front, read.width, read.height, circle, window, design.dialColor);
  design.dialSourceRejected = false;
  if (design.bezelFrac < 0.86) design.bezelFrac = Math.max(design.bezelFrac, 0.88);
  design.lugStyle = "integrated";
}

/** Never leave a mesh packshot on an extruded photo outline (stadium slab). */
function finalizeMeshWatchRoundCase(design: WatchDesign, front: CanvasImageSource & { width: number; height: number }) {
  if (design.bracelet || design.leather) return;
  if (!(frontMeshBand(front) || fullWidthDarkBand(front))) return;
  design.kind = "round";
  design.outline = null;
  design.bezel = design.bezel === "fluted" ? "fluted" : "smooth";
  design.squareChrono = false;
  if (design.caseBandSplit) design.lugStyle = "hooded";
  else if (design.dialWindow !== "full") design.lugStyle = "tapered";
  if (!design.dial && design.dialWindow === "full") {
    const read = sampleImage(front);
    const circle =
      findCircularWatchHead(read.data, read.width, read.height) ??
      resolveFrontCircle(read.data, read.width, read.height);
    if (circle.radius > 8) {
      const inner = { ...circle, radius: circle.radius * 0.72, ry: circle.ry * 0.72 };
      design.dialColor = faceColor(read.data, read.width, read.height, inner);
      const opening = Math.min(0.9, Math.max(0.82, design.bezelFrac - 0.06));
      const dialCircle = { ...circle, radius: circle.radius * opening, ry: circle.ry * opening };
      design.dial = cropCircle(front, read.width, read.height, dialCircle, 1, design.dialColor);
      design.dialSourceRejected = false;
    }
  }
}

/** Mesh watches only: keep case and band colours separate when the photo shows two metals. */
function harmonizeMeshWatchColors(design: WatchDesign, front: CanvasImageSource & { width: number; height: number }) {
  const read = sampleImage(front);
  const circle =
    findCircularWatchHead(read.data, read.width, read.height) ??
    resolveFrontCircle(read.data, read.width, read.height);
  if (circle.radius < 8) return;
  const shell = meshHeadShellHex(read.data, read.width, read.height, circle);
  let mesh = meshBandHex(read.data, read.width, read.height, circle);
  if (!shell || !mesh) return;
  if (warmColorHex(shell) && !warmColorHex(mesh)) mesh = shell;
  if (colorDelta(shell, mesh) <= 28) return;
  design.caseBandSplit = true;
  design.caseColor = shell;
  design.metal = shell;
  design.bandColor = mesh;
  design.centerColor = mesh;
  design.claspColor = mesh;
  if (design.kind === "round" || design.kind === "chrono") design.lugStyle = "integrated";
  if (tintedBlueHex(shell)) {
    design.accent = null;
    design.accentWide = false;
    design.crownColor = shell;
  } else {
    const ring = roseRing(read.data, read.width, read.height, circle);
    if (ring?.hex) design.crownColor = ring.hex;
    else if (warmColorHex(shell)) design.crownColor = shell;
  }
}

/** After mesh head promotion, read clasp from the back photo. The 3D caseback stays modeled, not a photo decal. */
function replenishMeshBackAndClasp(
  design: WatchDesign,
  back: CanvasImageSource & { width: number; height: number },
  _side: (CanvasImageSource & { width: number; height: number }) | null,
  _strip: (CanvasImageSource & { width: number; height: number }) | null,
) {
  if (design.bracelet || design.leather) return;
  const read = sampleImage(back);
  const loop = analyzeLoopClasp(read.data, read.width, read.height, true, false);
  if (loop) {
    design.clasp = loop.clasp;
    design.claspPushers = loop.pushers;
    if (loop.claspColor) design.claspColor = loop.claspColor;
  }
}

/** Mesh head metal: cool PVD wins over rose-gold heuristics (BERING blue + grey Milanese). */
function meshHeadShellHex(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  return (
    coolTintCaseHex(data, width, height, circle) ??
    darkShellHex(data, width, height, circle) ??
    smoothCaseHex(data, width, height, circle) ??
    roseGoldCaseHex(data, width, height, circle) ??
    goldCaseHex(data, width, height, circle)
  );
}

/**
 * A round head with a mesh band is that watch. The band does not become links,
 * and the rose connectors do not become the case.
 */
function keepRoundMesh(design: WatchDesign, front: (CanvasImageSource & { width: number; height: number }) | null) {
  if (!front) return false;
  if (design.bracelet?.columns === 3 || twoToneLinkBand(front) || blackCenterLinkBand(front)) return false;
  if (!(frontMeshBand(front) || fullWidthDarkBand(front))) return false;
  const read = sampleImage(front);
  const measuredCase = caseCircle(read.data, read.width, read.height);
  if (design.squareChrono) return false;
  const meshPhoto = frontMeshBand(front) || fullWidthDarkBand(front);
  const subdials = subdialCount(read.data, read.width, read.height, measuredCase);
  if (hasSidePushers(read.data, read.width, read.height, measuredCase) && !meshPhoto) return false;
  if (subdials >= 2 && !meshPhoto) return false;
  const head =
    findCircularWatchHead(read.data, read.width, read.height) ??
    resolveFrontCircle(read.data, read.width, read.height);
  if (!head || head.radius <= 8 || head.kind === "square" || head.kind === "oval") return false;
  const circle = head;
  const shell =
    meshHeadShellHex(read.data, read.width, read.height, circle) ??
    (tintedBlueHex(design.caseColor) ? design.caseColor : null) ??
    (warmColorHex(design.caseColor) ? design.caseColor : null) ??
    (warmColorHex(design.metal) ? design.metal : null);
  if (!shell) return false;
  design.leather = null;
  design.innerLeather = null;
  design.kind = "round";
  design.outline = null;
  design.diveBezel = false;
  design.squareChrono = false;
  design.bracelet = null;
  design.bezel = "smooth";
  design.aspect = 1;
  if (subdials >= 2) design.lugStyle = "tapered";
  else if (design.caseBandSplit) design.lugStyle = "hooded";
  else design.lugStyle = "tapered";
  if (subdials >= 2) {
    design.kind = "chrono";
    design.date = hasDateWindow(read.data, read.width, read.height, circle);
  }
  design.clasp = "safety";
  design.claspPushers = false;
  design.caseColor = shell;
  design.metal = shell;
  if (tintedBlueHex(shell) || coolTintCaseHex(read.data, read.width, read.height, circle)) {
    design.accent = null;
    design.accentWide = false;
    design.crownColor = shell;
  } else {
    const ring = roseRing(read.data, read.width, read.height, circle);
    const lip = ring?.hex ?? (design.accent && warmColorHex(design.accent) ? design.accent : null) ?? goldLip(read.data, read.width, read.height, circle);
    if (lip && warmColorHex(lip)) {
      design.accent = lip;
      design.accentWide = false;
      design.crownColor = lip;
    } else if (warmColorHex(shell)) {
      design.crownColor = shell;
    } else {
      design.crownColor = shell;
    }
  }
  const border = measureBezelBorder(
    read.data,
    read.width,
    read.height,
    circle,
    "smooth",
    Boolean(design.accent),
    design.accentWide,
  );
  design.bezelFrac = Math.min(0.91, Math.max(0.87, border));
  let mesh = meshBandHex(read.data, read.width, read.height, circle);
  if (mesh && shell && warmColorHex(shell) && !warmColorHex(mesh)) {
    mesh = (design.accent && warmColorHex(design.accent) ? design.accent : null) ?? shell;
  }
  if (mesh) {
    design.bandColor = mesh;
    design.centerColor = mesh;
    design.claspColor = mesh;
    if (colorDelta(shell, mesh) > 28) design.caseBandSplit = true;
    else if (warmColorHex(shell) && warmColorHex(mesh)) design.caseBandSplit = false;
  }
  design.meshDressGold = Boolean(warmColorHex(shell) && !tintedBlueHex(shell) && !design.caseBandSplit);
  const inner = { ...circle, radius: circle.radius * 0.7, ry: circle.ry * 0.7 };
  design.dialColor = faceColor(read.data, read.width, read.height, inner);
  const painted = saturatedFace(read.data, read.width, read.height, circle) ?? blueFace(read.data, read.width, read.height);
  if (painted && painted.radius > circle.radius * 0.24 && painted.radius < circle.radius * 0.94) {
    design.bezelFrac = Math.min(0.92, Math.max(design.bezelFrac, (painted.radius / Math.max(1, circle.radius)) * 0.98));
    design.dialColor = faceColor(read.data, read.width, read.height, {
      ...painted,
      radius: painted.radius * 0.82,
      ry: painted.ry * 0.82,
    });
    design.dial = centerDialCanvas(cropCircle(front, read.width, read.height, painted, 0.98, design.dialColor));
  } else {
    const opening = Math.min(0.94, Math.max(0.84, design.bezelFrac - 0.04));
    const dialCircle = { ...circle, radius: circle.radius * opening, ry: circle.ry * opening };
    design.dial = centerDialCanvas(cropCircle(front, read.width, read.height, dialCircle, 1, design.dialColor));
  }
  if (design.dial) design.dial = centerDialCanvas(design.dial);
  design.dialSourceRejected = false;
  console.info("MESH_HEAD", JSON.stringify({ case: design.caseColor, lip: design.accent, band: design.bandColor }));
  return true;
}

/** Rose-gold mesh cases (e.g. BOSS 1502663): warm pink metal, not yellow gold or brown leather. */
function roseGoldCaseHex(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const samples: number[][] = [];
  for (let step = 0; step < 96; step += 1) {
    const angle = (step / 96) * Math.PI * 2;
    if (Math.abs(Math.sin(angle)) > 0.78) continue;
    for (const frac of [0.86, 0.94, 1.02, 1.12]) {
      const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * frac);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * frac);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma < 118 || luma > 238 || spread < 14) continue;
      if (red < green - 6 || green < blue + 2) continue;
      if (red < blue + 28) continue;
      samples.push([red, green, blue]);
    }
  }
  if (samples.length < 10) return null;
  return pickRange(samples, 0.35, 0.65);
}

function goldCaseHex(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const samples: number[][] = [];
  for (let step = 0; step < 96; step += 1) {
    const angle = (step / 96) * Math.PI * 2;
    if (Math.abs(Math.sin(angle)) > 0.72) continue;
    for (const frac of [0.9, 0.96, 1.02]) {
      const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * frac);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * frac);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma < 120 || luma > 236 || spread < 12) continue;
      if (red < blue + 18 || green < blue + 4) continue;
      samples.push([red, green, blue]);
    }
  }
  if (samples.length < 10) return null;
  return pickRange(samples, 0.3, 0.7);
}

function roseRing(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  let best: { frac: number; samples: number[][] } | null = null;
  for (const frac of [0.62, 0.68, 0.74, 0.8, 0.86]) {
    const samples: number[][] = [];
    for (let step = 0; step < 96; step += 1) {
      const angle = (step / 96) * Math.PI * 2;
      if (Math.abs(Math.sin(angle)) > 0.82) continue;
      const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * frac);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * frac);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma < 110 || luma > 235 || spread < 18) continue;
      if (red < blue + 20 || green < blue + 4) continue;
      samples.push([red, green, blue]);
    }
    if (!best || samples.length > best.samples.length) best = { frac, samples };
  }
  if (!best || best.samples.length < 8) return null;
  return { hex: pickRange(best.samples, 0.4, 0.7), frac: best.frac };
}

/** Cool PVD / ion-plated cases (e.g. BERING blue mesh). */
function coolTintCaseHex(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const samples: number[][] = [];
  for (let step = 0; step < 96; step += 1) {
    const angle = (step / 96) * Math.PI * 2;
    if (Math.abs(Math.sin(angle)) > 0.76) continue;
    for (const frac of [0.86, 0.94, 1.02, 1.12]) {
      const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * frac);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * frac);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma < 92 || luma > 235 || spread > 42) continue;
      if (blue < red + 4 || blue < green - 8) continue;
      samples.push([red, green, blue]);
    }
  }
  if (samples.length < 10) return null;
  return pickRange(samples, 0.42, 0.78);
}

function darkShellHex(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const samples: number[][] = [];
  for (let step = 0; step < 96; step += 1) {
    const angle = (step / 96) * Math.PI * 2;
    if (Math.abs(Math.sin(angle)) > 0.72) continue;
    for (const frac of [0.88, 0.94, 1, 1.08, 1.16]) {
      const x = Math.round(circle.cx + Math.cos(angle) * circle.radius * frac);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * frac);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma > 72 || spread > 28) continue;
      samples.push([red, green, blue]);
    }
  }
  if (samples.length < 12) return null;
  return pickRange(samples, 0.35, 0.7);
}

function isMeshHolePixel(red: number, green: number, blue: number) {
  const luma = (red + green + blue) / 3;
  if (luma < 32) return true;
  if (blue > red + 12 && blue >= green - 6 && luma < 132) return true;
  if (green > red + 18 && green > blue + 8 && luma > 42 && luma < 210) return true;
  return false;
}

function isMeshWirePixel(red: number, green: number, blue: number) {
  const luma = (red + green + blue) / 3;
  if (luma < 52 || luma > 248) return false;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  if (spread < 6) return false;
  return red >= blue - 12 && red > green - 28;
}

function meshBandHex(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const peeled = dropBackdrop(data, width, height);
  const band = underCase(peeled, width, height, circle);
  if (!band) return null;
  const wire: number[][] = [];
  const samples: number[][] = [];
  for (let i = 0; i < band.data.length; i += 16) {
    if (band.data[i + 3] < 128) continue;
    const red = band.data[i];
    const green = band.data[i + 1];
    const blue = band.data[i + 2];
    if (isMeshHolePixel(red, green, blue)) continue;
    const luma = (red + green + blue) / 3;
    if (luma > 90 && red <= blue + 16) continue;
    if (isMeshWirePixel(red, green, blue)) wire.push([red, green, blue]);
    samples.push([red, green, blue]);
  }
  const pool = wire.length >= 12 ? wire : samples;
  if (pool.length < 12) return null;
  return pickRange(pool, 0.4, 0.75);
}

function meshWeaveFromStrip(strip: CanvasImageSource & { width: number; height: number }) {
  const tight = sampleContent(strip);
  if (!hasCleanBackdrop(tight.data, tight.width, tight.height)) return null;
  const box = foregroundBox(tight.data, tight.width, tight.height);
  if (!box || box.h < 20 || box.w < 40) return null;
  const mid = Math.round(box.top + box.h * 0.42);
  const half = Math.max(8, Math.round(box.h * 0.08));
  const rect = {
    left: box.left + Math.round(box.w * 0.08),
    right: box.right - Math.round(box.w * 0.08),
    top: Math.max(box.top, mid - half),
    bottom: Math.min(box.bottom, mid + half),
  };
  const tile = cropRect(strip, tight.width, tight.height, rect);
  return tile && tile.width > 12 && tile.height > 6 ? tile : null;
}

function meshWeaveFromFront(front: CanvasImageSource & { width: number; height: number }) {
  const read = sampleImage(front);
  const circle =
    findCircularWatchHead(read.data, read.width, read.height) ??
    resolveFrontCircle(read.data, read.width, read.height);
  if (circle.radius < 10) return null;
  const peeled = dropBackdrop(read.data, read.width, read.height);
  const band = underCase(peeled, read.width, read.height, circle);
  if (!band) return null;
  const box = foregroundBox(band.data, band.width, band.height);
  if (!box || box.h < 16) return null;
  const rect = {
    left: box.left + Math.round(box.w * 0.06),
    right: box.right - Math.round(box.w * 0.06),
    top: box.top + Math.round(box.h * 0.12),
    bottom: box.top + Math.round(box.h * 0.38),
  };
  return cropRect(front, read.width, read.height, rect);
}

/** Milanese / mesh bracelets reuse a weave tile from the strip or the front band photo. */
function assignMeshWeaveTile(
  design: WatchDesign,
  front: (CanvasImageSource & { width: number; height: number }) | null,
  strip: (CanvasImageSource & { width: number; height: number }) | null,
) {
  if (design.bracelet || design.leather) return;
  if (strip) {
    const fromStrip = meshWeaveFromStrip(strip);
    if (fromStrip && meshWeaveTileUsable(fromStrip)) {
      design.strap = fromStrip;
      return;
    }
  }
}

function meshWeaveTileUsable(canvas: HTMLCanvasElement) {
  const width = canvas.width;
  const height = canvas.height;
  if (width < 12 || height < 6) return false;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const data = ctx.getImageData(0, 0, width, height).data;
  let detail = 0;
  let blank = 0;
  for (let index = 0; index < data.length; index += 16) {
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const luma = (red + green + blue) / 3;
    const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
    if (luma > 232 && chroma < 18) blank += 1;
    else if (chroma >= 14 || luma < 210) detail += 1;
  }
  return detail >= 10 && detail > blank;
}

/** Front silhouette when the head is not a circle, square, or oval. The strap is left out. */
function caseOutline(data: Uint8ClampedArray, width: number, height: number) {
  const copy = new Uint8ClampedArray(data);
  peelContactShadow({ width, height, data: copy }, 240);
  data = copy;
  const spans: { left: number; right: number; span: number }[] = [];
  let maxSpan = 0;
  for (let y = 0; y < height; y += 1) {
    let left = -1;
    let right = -1;
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      if (isLeatherPixel(data[index], data[index + 1], data[index + 2])) continue;
      if (left < 0) left = x;
      right = x;
    }
    const span = left < 0 ? 0 : right - left + 1;
    if (span > maxSpan) maxSpan = span;
    spans.push({ left, right, span });
  }
  if (maxSpan < 24) return null;
  let equator = 0;
  for (let y = 0; y < spans.length; y += 1) {
    if (spans[y].span === maxSpan) equator = y;
  }
  let top = equator;
  let bottom = equator;
  const strapRun = (y: number, toward: number) => {
    const prev = spans[Math.max(0, Math.min(spans.length - 1, y - toward * 4))];
    return Math.abs(y - equator) > maxSpan * 0.62 && spans[y].span > (prev?.span ?? 0) * 0.97;
  };
  for (let y = equator; y >= 0; y -= 1) {
    if (spans[y].span < maxSpan * 0.78 || strapRun(y, -1)) break;
    top = y;
  }
  for (let y = equator; y < spans.length; y += 1) {
    if (spans[y].span < maxSpan * 0.78 || strapRun(y, 1)) break;
    bottom = y;
  }
  const bodyH = bottom - top;
  if (bodyH < maxSpan * 0.55) return null;
  const midY = (top + bottom) / 2;
  const rx = maxSpan / 2;
  const ry = bodyH / 2;
  let circleErr = 0;
  let squareRows = 0;
  let counted = 0;
  for (let y = top; y <= bottom; y += 2) {
    const row = spans[y];
    if (!row || row.span < 4) continue;
    const t = Math.min(1, Math.abs(y - midY) / ry);
    const expect = rx * Math.sqrt(Math.max(0, 1 - t * t));
    circleErr += Math.abs(row.span / 2 - expect) / rx;
    if (row.span > maxSpan * 0.94) squareRows += 1;
    counted += 1;
  }
  if (counted < 8) return null;
  if (circleErr / counted < 0.12) return null;
  if (squareRows > counted * 0.55) return null;
  const step = Math.max(2, Math.round(bodyH / 28));
  const leftEdge: number[] = [];
  const rightEdge: number[] = [];
  const cx = spans[Math.round(midY)] && spans[Math.round(midY)].left >= 0 ? (spans[Math.round(midY)].left + spans[Math.round(midY)].right) / 2 : width / 2;
  for (let y = top; y <= bottom; y += step) {
    const row = spans[y];
    if (!row || row.left < 0) continue;
    const ny = (midY - y) / rx;
    leftEdge.push((row.left - cx) / rx, ny);
    rightEdge.push((row.right - cx) / rx, ny);
  }
  if (leftEdge.length < 8) return null;
  const smooth = (edge: number[]) => {
    const next = edge.slice();
    for (let i = 2; i < edge.length - 2; i += 2) {
      next[i] = (edge[i - 2] + edge[i] + edge[i + 2]) / 3;
    }
    return next;
  };
  const left = smooth(leftEdge);
  const right = smooth(rightEdge);
  const points: number[] = [];
  for (let i = 0; i < left.length; i += 2) points.push(left[i], left[i + 1]);
  for (let i = right.length - 2; i >= 0; i -= 2) points.push(right[i], right[i + 1]);
  return points;
}

/** A dark center between lighter rails keeps those two colours. One washed metal is not the bracelet. */
function lockBraceletColors(
  design: WatchDesign,
  front: (CanvasImageSource & { width: number; height: number }) | null,
  strip: (CanvasImageSource & { width: number; height: number }) | null,
) {
  if (design.leather || (front && fullWidthDarkBand(front))) return;
  const photo = strip ?? front;
  if (!photo) return;
  const read = sampleImage(photo);
  const peeled = dropBackdrop(read.data, read.width, read.height);
  const circle = caseCircle(peeled, read.width, read.height);
  const band = underCase(peeled, read.width, read.height, circle);
  if (!band || band.width < 16 || band.height < 12) return;
  const box = foregroundBox(band.data, band.width, band.height);
  if (!box || box.w < 16) return;
  const thirds = [[] as number[][], [] as number[][], [] as number[][]];
  for (let y = box.top; y <= box.bottom; y += 2) {
    for (let x = box.left; x <= box.right; x += 2) {
      const index = (y * band.width + x) * 4;
      if (band.data[index + 3] < 128) continue;
      const red = band.data[index];
      const green = band.data[index + 1];
      const blue = band.data[index + 2];
      const across = (x - box.left) / Math.max(1, box.w);
      const slot = across < 0.22 ? 0 : across > 0.78 ? 2 : 1;
      thirds[slot].push([red, green, blue]);
    }
  }
  const tone = (samples: number[][]) => (samples.length > 12 ? pickRange(samples, 0.35, 0.65) : null);
  const side = tone([...thirds[0], ...thirds[2]]);
  const center = tone(thirds[1]);
  if (!side || !center) return;
  const sideLuma = hexLuma(side);
  const centerLuma = hexLuma(center);
  if (centerLuma > 100 || sideLuma < centerLuma + 45) return;
  let railRows = 0;
  let rowCount = 0;
  for (let y = box.top; y <= box.bottom; y += 2) {
    const lanes = [[], [], []] as number[][];
    for (let x = box.left; x <= box.right; x += 2) {
      const index = (y * band.width + x) * 4;
      if (band.data[index + 3] < 128) continue;
      const luma = (band.data[index] + band.data[index + 1] + band.data[index + 2]) / 3;
      const across = (x - box.left) / Math.max(1, box.w);
      const slot = across < 0.22 ? 0 : across > 0.78 ? 2 : 1;
      lanes[slot].push(luma);
    }
    const mid = (values: number[]) => {
      if (!values.length) return null;
      const ordered = [...values].sort((a, b) => a - b);
      return ordered[Math.floor(ordered.length / 2)] ?? null;
    };
    const left = mid(lanes[0]);
    const middle = mid(lanes[1]);
    const right = mid(lanes[2]);
    if (left == null || middle == null || right == null) continue;
    rowCount += 1;
    if (middle < 110 && left > middle + 40 && right > middle + 40) railRows += 1;
  }
  if (rowCount < 6 || railRows < rowCount * 0.45) return;
  const span = box.w;
  let dark = 0;
  let seen = 0;
  const midY = Math.round((box.top + box.bottom) / 2);
  for (let x = box.left; x <= box.right; x += 1) {
    const index = (midY * band.width + x) * 4;
    if (band.data[index + 3] < 128) continue;
    seen += 1;
    const luma = (band.data[index] + band.data[index + 1] + band.data[index + 2]) / 3;
    if (luma < centerLuma + 18) dark += 1;
  }
  const frac = seen > 8 ? Math.min(0.72, Math.max(0.45, dark / seen)) : 0.62;
  design.bandColor = side;
  design.centerColor = center;
  design.claspColor = side;
  const caseLuma = hexLuma(design.caseColor);
  if (Math.abs(caseLuma - hexLuma(design.bandColor)) < 35 || caseLuma > sideLuma + 25) {
    design.caseColor = side;
    design.crownColor = side;
    design.metal = side;
  }
  if (!design.bracelet || design.bracelet.columns !== 5 || design.bracelet.rails) {
    design.bracelet = { columns: 3, centerFrac: frac, pitch: design.bracelet?.pitch && design.bracelet.pitch >= 0.28 ? design.bracelet.pitch : 0.36 };
  }
}

function paintWatch(
  design: WatchDesign,
  front: (CanvasImageSource & { width: number; height: number }) | null,
  side: (CanvasImageSource & { width: number; height: number }) | null,
  strip: (CanvasImageSource & { width: number; height: number }) | null,
  back: (CanvasImageSource & { width: number; height: number }) | null,
) {
  design.caseColor = design.metal;
  design.bandColor = design.metal;
  design.centerColor = design.metal;
  design.crownColor = design.metal;
  design.claspColor = design.metal;
  design.clasp = design.leather ? "tang" : "deployant";
  if (front) {
    const read = sampleImage(front);
    const circle = resolveFrontCircle(read.data, read.width, read.height);
    const meshPhoto = frontMeshBand(front) || fullWidthDarkBand(front);
    const coolShell = coolTintCaseHex(read.data, read.width, read.height, circle);
    const ringSamples = ringPixels(read.data, read.width, read.height, circle);
    const shellSamples = shellPixels(read.data, read.width, read.height, circle);
    const shell = brightSteel(shellSamples) ?? pickHex(shellSamples);
    const ring = pickTint(ringSamples) ?? brightSteel(ringSamples) ?? exactTone(ringSamples) ?? pickHex(ringSamples);
    const ringLuma = ring ? hexLuma(ring) : 255;
    const roseBezel =
      !meshPhoto &&
      !coolShell &&
      Boolean(ring && shell && warmColorHex(ring) && !warmColorHex(shell) && hexLuma(shell) > 150);
    const squareWarm =
      circle.kind === "square" ? squareWarmCaseHex(read.data, read.width, read.height, circle) : null;
    const caseMetal =
      meshPhoto && coolShell
        ? coolShell
        : squareWarm
          ? squareWarm
          : circle.kind === "square" && shell
            ? shell
            : shell && ringLuma < 90 && medianLuma(shellSamples) > 140
              ? shell
              : roseBezel
                ? shell
                : ring;
    if (caseMetal) {
      if (roseBezel && ring && (!design.accent || nearColor(design.accent, ring, 36))) {
        design.accent = ring;
        design.accentWide = true;
      }
      if (meshPhoto && coolShell) {
        design.accent = null;
        design.accentWide = false;
      }
      design.caseColor = caseMetal;
      design.bandColor = caseMetal;
      design.centerColor = caseMetal;
      if (roseBezel && ring) design.crownColor = ring;
    }
    const crownPixelsHere = crownPixels(read.data, read.width, read.height, circle);
    const crown = exactTone(crownPixelsHere) ?? pickHex(crownPixelsHere);
    if (crown) design.crownColor = crown;
    const band = bandPixels(read.data, read.width, read.height, circle);
    const crop = underCase(read.data, read.width, read.height, circle);
    const tones = crop ? cropTones(crop.data, crop.width, crop.height) : band;
    const outer = pickHex(tones.outer);
    const center = pickHex(tones.center);
    if (outer) design.bandColor = outer;
    if (center) design.centerColor = center;
    if (outer && center && medianLuma(tones.center) < 130 && medianLuma(tones.outer) > medianLuma(tones.center) + 40) {
      const ceramic = pickRange(tones.center, 0.08, 0.32);
      if (ceramic) design.centerColor = ceramic;
    }
    const tint = pickTint([...tones.outer, ...tones.center]);
    const hasCoolOuter = brightSteel(tones.outer) !== null && (!outer || !warmColorHex(outer));
    if (tint && !(center && medianLuma(tones.center) + 40 < medianLuma(tones.outer))) {
      if (hasCoolOuter && warmColorHex(tint)) {
        // Two-tone bracelet: preserve steel outer rails while keeping warm gold/rose-gold accent center rails.
        design.bandColor = brightSteel(tones.outer) ?? outer ?? design.caseColor;
        design.centerColor = tint;
      } else {
        design.bandColor = tint;
        design.centerColor = tint;
      }
    }
    const dialTone = rgb(design.dialColor);
    const bandTone = rgb(design.bandColor);
    if (design.bracelet && dialTone && bandTone) {
      const paintedDial = dialTone[1] > dialTone[0] + 18 && dialTone[1] > dialTone[2] + 8;
      const dialSpread = Math.max(dialTone[0], dialTone[1], dialTone[2]) - Math.min(dialTone[0], dialTone[1], dialTone[2]);
      const close = Math.abs(dialTone[0] - bandTone[0]) + Math.abs(dialTone[1] - bandTone[1]) + Math.abs(dialTone[2] - bandTone[2]) < 90;
      const steel = brightSteel(tones.outer);
      if (paintedDial && dialSpread > 24 && close && steel) design.bandColor = steel;
    }
    if (design.kind === "oval") {
      const facing: number[][] = [];
      for (let y = 0; y < read.height; y += 2) {
        for (let x = 0; x < read.width; x += 2) {
          const index = (y * read.width + x) * 4;
          if (isSheet(read.data, index)) continue;
          const red = read.data[index];
          const green = read.data[index + 1];
          const blue = read.data[index + 2];
          const luma = (red + green + blue) / 3;
          const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
          if (luma < 165 || luma > 220 || spread > 18) continue;
          facing.push([red, green, blue]);
        }
      }
      const tone = pickRange(facing, 0.35, 0.65);
      if (tone && !warmColorHex(tone)) {
        design.caseColor = tone;
        design.bandColor = tone;
        design.centerColor = tone;
        design.crownColor = tone;
        design.claspColor = tone;
      }
    }
    if (design.bracelet?.rails && crop) {
      const rose: number[][] = [];
      const steel: number[][] = [];
      for (let y = 0; y < crop.height; y += 2) {
        for (let x = 0; x < crop.width; x += 2) {
          const index = (y * crop.width + x) * 4;
          if (isSheet(crop.data, index)) continue;
          const red = crop.data[index];
          const green = crop.data[index + 1];
          const blue = crop.data[index + 2];
          const luma = (red + green + blue) / 3;
          if (luma < 70 || luma > 236) continue;
          if (red > blue + 18 && red > 110) rose.push([red, green, blue]);
          else if (Math.abs(red - blue) < 22 && luma > 120) steel.push([red, green, blue]);
        }
      }
      const roseTone = pickTint(rose) ?? pickHex(rose);
      const steelTone = brightSteel(steel) ?? pickHex(steel);
      if (roseTone) design.centerColor = roseTone;
      if (steelTone) design.bandColor = steelTone;
    }
  }
  if (side) {
    const read = sampleImage(side);
    if (photoSpread(read.data, read.width, read.height) >= 2) {
      const sideSamples = bodyPixels(read.data, read.width, read.height);
      const metal = pickSteel(sideSamples) ?? pickHex(sideSamples);
      const current = rgb(design.caseColor);
      const next = metal ? rgb(metal) : null;
      const currentLuma = current ? (current[0] + current[1] + current[2]) / 3 : 0;
      const nextLuma = next ? (next[0] + next[1] + next[2]) / 3 : 0;
      if (metal && (currentLuma < 100 || nextLuma >= currentLuma - 8)) {
        // The opened strap shows a pale lining. That colour stays on the strap, not on the case.
        const lining = Boolean(design.leather && next && isLiningPixel(next[0], next[1], next[2]));
        const roseOnSteel = warmColorHex(metal) && !warmColorHex(design.caseColor) && !warmColorHex(design.bandColor);
        const measuredSquareFront = design.kind === "square" && Boolean(front);
        if (!lining && !roseOnSteel && !measuredSquareFront) design.caseColor = metal;
      }
    } else {
      const circle = settleFace(read.data, read.width, read.height, caseCircle(read.data, read.width, read.height));
      const tint = circle.radius > 4 ? pickTint(ringPixels(read.data, read.width, read.height, circle)) : null;
      const current = rgb(design.caseColor);
      const next = tint ? rgb(tint) : null;
      if (current && next && next[2] > next[0] + 18 && current[2] > current[0] + 12) {
        const currentLuma = (current[0] + current[1] + current[2]) / 3;
        const nextLuma = (next[0] + next[1] + next[2]) / 3;
        if (nextLuma > currentLuma + 6 && nextLuma < 180) {
          design.caseColor = tint as string;
          design.crownColor = tint as string;
        }
      }
    }
  }
  const mesh = !design.bracelet && !design.leather;
  let detectedClaspColor: string | null = null;
  const applyClasp = (res: ClaspRead | null) => {
    if (!res) return false;
    design.clasp = res.clasp;
    design.claspPushers = res.pushers;
    if (res.claspColor) {
      design.claspColor = res.claspColor;
      detectedClaspColor = res.claspColor;
    }
    return true;
  };

  if (strip) {
    const read = sampleImage(strip);
    const cleanBackdrop = hasCleanBackdrop(read.data, read.width, read.height) && !hasWatchHeadInStrip(read.data, read.width, read.height);
    const bandData = dropBackdrop(withoutCase(read.data, read.width, read.height), read.width, read.height);
    const prevBand = design.bandColor;
    const prevCenter = design.centerColor;
    if (!design.leather && cleanBackdrop) {
      const band = stripPixels(bandData, read.width, read.height);
      const outer = exactTone(band.outer) ?? pickFace(band.outer) ?? brightSteel(band.outer);
      const ceramic = darkCeramic(band.center);
      const center = ceramic ?? exactTone(band.center) ?? pickFace(band.center);
      const clasp = exactTone(band.clasp) ?? pickFace(band.clasp) ?? brightSteel(band.clasp);
      if (!design.bracelet) {
        const meshTone = meshColor([...band.outer, ...band.center]);
        if (meshTone) {
          const prevParts = rgb(prevBand);
          const nextParts = rgb(meshTone);
          const prevSpread = prevParts ? Math.max(...prevParts) - Math.min(...prevParts) : 0;
          const nextSpread = nextParts ? Math.max(...nextParts) - Math.min(...nextParts) : 0;
          const keepRich = (warmColorHex(prevBand) || tintedBlueHex(prevBand)) && nextSpread + 8 < prevSpread;
          if (!keepRich && hexLuma(meshTone) < 192) {
            design.bandColor = meshTone;
            design.centerColor = meshTone;
            design.claspColor = meshTone;
          }
        }
      }
      if (outer && hexLuma(outer) < 192 && design.bracelet) {
        const prevWarmOrBlue = warmColorHex(prevBand) || tintedBlueHex(prevBand);
        const outerMatchesHue = (!warmColorHex(prevBand) || warmColorHex(outer)) && (!tintedBlueHex(prevBand) || tintedBlueHex(outer));
        const washedOut = hexLuma(outer) > hexLuma(prevBand) + 14 && hexLuma(prevBand) <= 178;
        if ((!prevWarmOrBlue || outerMatchesHue) && !washedOut) design.bandColor = outer;
      }
      if (center && (ceramic || hexLuma(center) < 192) && design.bracelet) {
        const prevDarkCeramic = hexLuma(prevCenter) < 100 && !warmColorHex(prevCenter);
        const keepWarm = warmColorHex(prevCenter) && (!warmColorHex(center) || hexLuma(center) > hexLuma(prevCenter) + 14);
        if ((!prevDarkCeramic || ceramic) && !keepWarm) design.centerColor = center;
      }
      if (design.bracelet && clasp && (!warmColorHex(design.bandColor) || warmColorHex(clasp))) design.claspColor = clasp;
      else if (design.bracelet) design.claspColor = design.bandColor;
      if (
        design.bracelet &&
        design.bracelet.columns === 5 &&
        !ceramic &&
        !warmColorHex(prevCenter) &&
        hexLuma(design.centerColor) + 50 < hexLuma(design.bandColor) &&
        hexLuma(design.bandColor) > 140
      ) {
        design.centerColor = design.bandColor;
      }
      if (design.bracelet && ceramic && outer && hexLuma(outer) > hexLuma(ceramic) + 40) {
        const current = design.bracelet;
        if (!current || current.columns !== 5) {
          const wide = current && current.columns === 3 && current.centerFrac >= 0.55;
          design.bracelet = {
            columns: 3,
            centerFrac: wide ? current.centerFrac : 0.68,
            pitch: current?.pitch ?? 0.36,
          };
        }
      }
    }
    const loopFromStrip = !design.leather
      ? analyzeLoopClasp(read.data, read.width, read.height, mesh, false)
      : null;
    const fromStrip = loopFromStrip ?? (cleanBackdrop ? analyzeStripClasp(bandData, read.width, read.height, mesh, Boolean(design.leather)) : null);
    const applied = applyClasp(fromStrip) || (back ? applyClasp(readBackClasp(back, mesh, Boolean(design.leather))) : false);
    const engraved = cleanBackdrop && strip && !design.leather ? engravedStripPlate(strip) ?? brushedClaspPlate(strip, true) : null;
    if (engraved && plateHasInk(engraved)) {
      design.claspFace = engraved;
    } else if (loopFromStrip?.plate && !design.leather) {
      const face = cropRect(strip, read.width, read.height, loopFromStrip.plate);
      if (face) design.claspFace = face;
    } else if (cleanBackdrop && fromStrip?.plate && !design.leather) {
      const face = cropRect(strip, read.width, read.height, fromStrip.plate);
      const cleaned = face ? braceClaspFace(face) : null;
      if (cleaned && plateHasInk(cleaned)) design.claspFace = cleaned;
    }
  const squareDarkMesh =
    design.kind === "square" &&
    !design.leather &&
    !design.bracelet &&
    Boolean(front && fullWidthDarkBand(front));
    if (!applied) applyDefaultClasp(design, mesh, squareDarkMesh);
    fitStrip(design);
  } else if (back) {
    const squareDarkMesh =
      design.kind === "square" &&
      !design.leather &&
      !design.bracelet &&
      Boolean(front && fullWidthDarkBand(front));
    if (!applyClasp(readBackClasp(back, mesh, Boolean(design.leather)))) applyDefaultClasp(design, mesh, squareDarkMesh);
  } else if (design.bracelet?.columns === 5 && !design.leather && !isFlutedSteelDress(design)) {
    design.clasp = "butterfly";
    design.claspPushers = true;
  }
  if (design.leather && ((back && openPinBuckle(back)) || (front && openPinBuckle(front)))) {
    design.clasp = "tang";
    design.claspPushers = false;
    if (!design.claspFace) {
      const tab = (back ? tangTabMark(back) : null) ?? (front ? tangTabMark(front) : null);
      if (tab) design.claspFace = tab;
    }
  }

  design.bandColor = holdSilver(design.bandColor);
  design.claspColor = holdSilver(design.claspColor);
  design.caseColor = holdSilver(design.caseColor);
  if (sameColor(design.centerColor, design.bandColor)) design.centerColor = design.bandColor;
  if (!strip && !detectedClaspColor) {
    design.claspColor = design.leather ? design.caseColor : design.bandColor;
  }
  if (mesh) {
    design.centerColor = design.bandColor;
    const band = rgb(design.bandColor);
    const shell = rgb(design.caseColor);
    if (band && shell) {
      const bandSpread = Math.max(band[0], band[1], band[2]) - Math.min(band[0], band[1], band[2]);
      const shellSpread = Math.max(shell[0], shell[1], shell[2]) - Math.min(shell[0], shell[1], shell[2]);
      // A washed side highlight is not the case. A darker blue mesh is not the lighter case around the dial.
      const bandLuma = (band[0] + band[1] + band[2]) / 3;
      const shellLuma = (shell[0] + shell[1] + shell[2]) / 3;
      const bothBlue = shell[2] > shell[0] + 12 && band[2] > band[0] + 12;
      const lightShell = bothBlue && shellLuma + 6 > bandLuma;
      if (bandSpread > 28 && shellSpread + 16 < bandSpread && !lightShell && !design.caseBandSplit) {
        const polished = band.map((channel, index) => Math.min(180, Math.round(channel + (index === 2 ? 12 : 4))));
        const hex = `#${polished.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
        design.caseColor = hex;
        design.crownColor = hex;
      }
    }
    // Match PVD mesh clasp tone to bandColor unless the cropped plate itself carries strong non-white tint.
    if (!detectedClaspColor || hexLuma(design.claspColor) > 195 || !nearColor(design.claspColor, design.bandColor, 55)) {
      design.claspColor = design.bandColor;
    }
    if (warmColorHex(design.bandColor)) {
      const washed = rgb(design.bandColor);
      if (washed) {
        const spread = Math.max(washed[0], washed[1], washed[2]) - Math.min(washed[0], washed[1], washed[2]);
        const luma = (washed[0] + washed[1] + washed[2]) / 3;
        if (luma > 165 && spread < 120) {
          // Keep the champagne from the photo. Pulling blue down turns a pale mesh orange.
          const blue = Math.max(washed[2], Math.round(washed[1] * GOLD_MESH.blue));
          const richer = `#${[Math.min(240, washed[0]), Math.round(washed[1] * 0.98), Math.min(240, blue)]
            .map((channel) => channel.toString(16).padStart(2, "0"))
            .join("")}`;
          design.caseColor = richer;
          design.bandColor = richer;
          design.centerColor = richer;
          design.crownColor = richer;
          design.claspColor = richer;
        }
      }
    }
  } else if (!design.leather && warmColorHex(design.bandColor)) {
    if (!warmColorHex(design.claspColor) || hexLuma(design.claspColor) > hexLuma(design.bandColor) + 34) {
      design.claspColor = design.bandColor;
    }
  }
  if (design.accent && nearColor(design.accent, design.caseColor, 32)) design.accent = null;
  if (front && (frontMeshBand(front) || fullWidthDarkBand(front))) {
    const read = sampleImage(front);
    const circle = resolveFrontCircle(read.data, read.width, read.height);
    const cool = coolTintCaseHex(read.data, read.width, read.height, circle);
    if (cool || tintedBlueHex(design.caseColor) || design.caseBandSplit) {
      design.accent = null;
      design.accentWide = false;
      if (cool) {
        design.caseColor = cool;
        design.crownColor = cool;
      }
    }
  }
  design.metal = design.caseColor;
  const crownFlips = front && design.kind !== "chrono" && design.kind !== "oval" ? readCrownFlips(front) : -1;
  if (design.kind === "chrono") {
    design.crownStyle = "guarded";
    design.crownFace = null;
    for (const photo of [side, front, strip]) {
      if (!photo) continue;
      const cap = crownCap(photo);
      if (!cap) continue;
      design.crownFace = cap;
      break;
    }
  } else if (design.cabochon || (design.accentWide && warmColorHex(design.crownColor) && !warmColorHex(design.caseColor))) {
    design.cabochon = true;
    design.crownStyle = "cabochon";
  } else if (crownFlips >= 0 && crownFlips <= 2) {
    design.crownStyle = "plain";
  } else if (design.bezel === "fluted") {
    design.crownStyle = "fluted";
  } else {
    design.crownStyle = "plain";
  }
  // Steel sports divers with a date use a locking foldover clasp. Do not let a
  // noisy bracelet/back crop turn this construction into a hidden butterfly lock.
  if (isFlutedSteelDress(design)) {
    design.clasp = "deployant";
    design.claspPushers = true;
  }
  // Open, dark mesh-strap views carry the clasp design even when the main
  // front image triggers the full-width dark-band heuristic.
  if (
    design.kind === "square" &&
    !design.bracelet &&
    !design.leather &&
    front &&
    fullWidthDarkBand(front) &&
    design.clasp !== "deployant"
  ) {
    if (design.squareChrono) {
      design.clasp = "deployant";
    } else {
      design.clasp = "safety";
    }
    design.claspPushers = false;
  }
  applyInnerFaceFromPhoto(design, front);
  fitStrip(design);
}

function polishedFlatSteel(hex: string) {
  const parts = rgb(hex);
  if (!parts) return hex;
  const spread = Math.max(...parts) - Math.min(...parts);
  const luma = (parts[0] + parts[1] + parts[2]) / 3;
  if (spread > 16 || luma < 160) return hex;
  const lifted = parts.map((channel) => Math.min(255, Math.round(channel * 0.35 + 228 * 0.65)));
  return `#${lifted.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function warmColorHex(hex: string) {
  const parts = rgb(hex);
  if (!parts) return false;
  return parts[0] > parts[2] + 22 && parts[0] > 120;
}

function tintedBlueHex(hex: string) {
  const parts = rgb(hex);
  if (!parts) return false;
  return parts[2] > parts[0] + 18 && parts[2] > 70;
}

function readBackClasp(
  back: CanvasImageSource & { width: number; height: number },
  mesh: boolean,
  leather: boolean,
): ClaspRead | null {
  const read = sampleImage(back);
  const loop = analyzeLoopClasp(read.data, read.width, read.height, mesh, leather);
  if (loop) return loop;
  // Flat detached caseback photos (no closed hollow loop) must not be misread as linear strap clasp plates.
  const caseDisc = solidCase(read.data, read.width, read.height);
  if (caseDisc.radius > Math.min(read.width, read.height) * 0.22) return null;
  return analyzeStripClasp(read.data, read.width, read.height, mesh, leather);
}

function applyDefaultClasp(design: WatchDesign, mesh: boolean, squareDarkMesh = false) {
  design.clasp = design.leather
    ? "tang"
    : mesh
      ? squareDarkMesh || (design.kind === "square" && design.squareChrono)
        ? "deployant"
        : "safety"
      : design.bracelet?.columns === 5
        ? "butterfly"
        : "deployant";
  design.claspPushers = design.clasp === "butterfly";
}

function fitStrip(design: WatchDesign) {
  const band = design.bracelet;
  if (!band || band.columns !== 3) return;
  const center = rgb(design.centerColor);
  const outer = rgb(design.bandColor);
  if (!center || !outer) return;
  const centerLuma = (center[0] + center[1] + center[2]) / 3;
  const outerLuma = (outer[0] + outer[1] + outer[2]) / 3;
  const centerSpread = Math.max(center[0], center[1], center[2]) - Math.min(center[0], center[1], center[2]);
  const ceramic = centerLuma < 90 && outerLuma > centerLuma + 40 && centerSpread < 24;
  if (ceramic) {
    design.bracelet = {
      columns: 3,
      centerFrac: Math.max(band.centerFrac, 0.62),
      pitch: band.pitch && band.pitch >= 0.28 ? band.pitch : 0.36,
    };
    return;
  }
  const even = band.centerFrac >= 0.22 && band.centerFrac <= 0.62 ? band.centerFrac : 0.44;
  const pitch = band.pitch && band.pitch >= 0.12 && band.pitch <= 0.75 ? band.pitch : 0.22;
  design.bracelet = { columns: 3, centerFrac: even, pitch };
}

function holdSilver(hex: string) {
  const color = rgb(hex);
  if (!color) return hex;
  const spread = Math.max(color[0], color[1], color[2]) - Math.min(color[0], color[1], color[2]);
  const luma = (color[0] + color[1] + color[2]) / 3;
  if (spread > 22 || luma < 210) return hex;
  const scale = 176 / luma;
  const byte = (value: number) => Math.round(Math.min(255, value * scale)).toString(16).padStart(2, "0");
  return `#${byte(color[0])}${byte(color[1])}${byte(color[2])}`;
}

function hexLuma(hex: string) {
  const color = rgb(hex);
  if (!color) return 255;
  return (color[0] + color[1] + color[2]) / 3;
}

function medianLuma(samples: number[][]) {
  if (samples.length < 8) return 255;
  const lumas = samples.map((sample) => (sample[0] + sample[1] + sample[2]) / 3).sort((a, b) => a - b);
  return lumas[Math.floor(lumas.length / 2)];
}

function sameColor(a: string, b: string) {
  return nearColor(a, b, 14);
}

function nearColor(a: string, b: string, tolerance: number) {
  const left = rgb(a);
  const right = rgb(b);
  if (!left || !right) return true;
  return Math.abs(left[0] - right[0]) < tolerance && Math.abs(left[1] - right[1]) < tolerance && Math.abs(left[2] - right[2]) < tolerance;
}

function settleSteel(hex: string) {
  const parts = rgb(hex);
  if (!parts) return hex;
  const [red, green, blue] = parts;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  const luma = (red + green + blue) / 3;
  if (spread > 30 || luma < 208) return hex;
  const scale = 176 / luma;
  const byte = (channel: number) => Math.round(channel * scale).toString(16).padStart(2, "0");
  return `#${byte(red)}${byte(green)}${byte(blue)}`;
}

function punchBlue(hex: string) {
  const parts = rgb(hex);
  if (!parts) return hex;
  const [red, green, blue] = parts;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  if (spread < 40 || blue < red + 36 || blue + 8 < green) return hex;
  const next = [Math.round(red * 0.78), Math.round(green * 0.94), Math.round(Math.min(255, blue * 1.06))];
  const byte = (channel: number) => channel.toString(16).padStart(2, "0");
  return `#${byte(next[0])}${byte(next[1])}${byte(next[2])}`;
}

function rgb(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(value)) return null;
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function pickFace(samples: number[][]) {
  return pickRange(samples, 0.4, 0.7);
}

function meshColor(samples: number[][]) {
  const tinted = samples.filter((sample) => {
    const spread = Math.max(sample[0], sample[1], sample[2]) - Math.min(sample[0], sample[1], sample[2]);
    const luma = (sample[0] + sample[1] + sample[2]) / 3;
    return spread > 28 && luma >= 50 && luma <= 185;
  });
  if (tinted.length < 8) return exactTone(samples);
  const blue = tinted.filter((sample) => sample[2] > sample[0] + 12).length;
  // The wire is what the eye reads. The holes are the dark end of the same cloth.
  if (blue > tinted.length * 0.55) return pickRange(tinted, 0.62, 0.82);
  return pickRange(tinted, 0.28, 0.52);
}

function claspClear(
  plate: { left: number; right: number; top: number; bottom: number },
  circle: CircleRead,
) {
  const cx = (plate.left + plate.right) / 2;
  const cy = (plate.top + plate.bottom) / 2;
  const dx = cx - circle.cx;
  const dy = cy - circle.cy;
  const wide = plate.right - plate.left;
  const tall = plate.bottom - plate.top;
  return dx * dx + dy * dy > circle.radius * circle.radius * 1.2 && wide < circle.radius * 2.4 && tall < circle.radius * 2.2;
}

function pickTint(samples: number[][]) {
  const tinted = samples.filter((sample) => {
    const spread = Math.max(sample[0], sample[1], sample[2]) - Math.min(sample[0], sample[1], sample[2]);
    const luma = (sample[0] + sample[1] + sample[2]) / 3;
    return spread >= 24 && luma >= 45 && luma <= 212;
  });
  if (tinted.length < 8) return null;
  const warmSamples = tinted.filter((s) => s[0] > s[2] + 18).length;
  // Warm gold keeps the rich mid tone. Cool blue uses the polished case, above the mesh holes and under the white highlight.
  return warmSamples > tinted.length * 0.5 ? pickRange(tinted, 0.42, 0.72) : pickRange(tinted, 0.48, 0.72);
}

function exactTone(samples: number[][]) {
  return pickRange(samples, 0.38, 0.58);
}

function brightSteel(samples: number[][]) {
  const body = samples.filter((sample) => {
    const luma = (sample[0] + sample[1] + sample[2]) / 3;
    const spread = Math.max(sample[0], sample[1], sample[2]) - Math.min(sample[0], sample[1], sample[2]);
    return luma >= 150 && luma <= 232 && spread < 26;
  });
  if (body.length < 8) return null;
  return pickRange(body, 0.15, 0.42);
}

function dropBackdrop(data: Uint8ClampedArray, width: number, height: number) {
  const border: number[][] = [];
  const take = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    if (data[index + 3] < 128) return;
    border.push([data[index], data[index + 1], data[index + 2]]);
  };
  for (let x = 0; x < width; x += 4) {
    take(x, 0);
    take(x, height - 1);
  }
  for (let y = 0; y < height; y += 4) {
    take(0, y);
    take(width - 1, y);
  }
  if (border.length < 8) return data;
  border.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  const mid = border[Math.floor(border.length / 2)];
  const luma = (mid[0] + mid[1] + mid[2]) / 3;
  const spread = Math.max(mid[0], mid[1], mid[2]) - Math.min(mid[0], mid[1], mid[2]);
  const copy = new Uint8ClampedArray(data);
  const close = (index: number) => {
    if (copy[index + 3] < 128) return false;
    const dr = copy[index] - mid[0];
    const dg = copy[index + 1] - mid[1];
    const db = copy[index + 2] - mid[2];
    return dr * dr + dg * dg + db * db < 24 * 24;
  };
  const peel = (matches: (index: number) => boolean) => {
    const visited = new Uint8Array(width * height);
    const queue: number[] = [];
    for (let x = 0; x < width; x++) queue.push(x, (height - 1) * width + x);
    for (let y = 0; y < height; y++) queue.push(y * width, y * width + width - 1);
    while (queue.length) {
      const at = queue.pop() as number;
      if (visited[at]) continue;
      visited[at] = 1;
      const index = at * 4;
      const x = at % width;
      const y = (at - x) / width;
      const step = () => {
        if (x > 0) queue.push(at - 1);
        if (x + 1 < width) queue.push(at + 1);
        if (y > 0) queue.push(at - width);
        if (y + 1 < height) queue.push(at + width);
      };
      if (copy[index + 3] < 128) {
        step();
        continue;
      }
      if (!matches(index)) continue;
      copy[index + 3] = 0;
      step();
    }
  };
  if (luma >= 175 && spread <= 40) peel(close);
  if (luma <= 32 && spread <= 14) peel(close);
  // Studio gray is lighter than the sheet test. A one-pixel fringe can sit between it and the frame.
  const studio = (index: number) => {
    if (copy[index + 3] < 128) return false;
    const red = copy[index];
    const green = copy[index + 1];
    const blue = copy[index + 2];
    const tone = (red + green + blue) / 3;
    const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
    return tone >= 226 && spread <= 16 && red < blue + 18;
  };
  for (let y = 0; y < height; y++) {
    for (let inset = 0; inset < 8 && inset < width; inset++) {
      const left = (y * width + inset) * 4;
      const right = (y * width + (width - 1 - inset)) * 4;
      if (studio(left)) copy[left + 3] = 0;
      if (studio(right)) copy[right + 3] = 0;
    }
  }
  for (let x = 0; x < width; x++) {
    for (let inset = 0; inset < 8 && inset < height; inset++) {
      const top = (inset * width + x) * 4;
      const bottom = ((height - 1 - inset) * width + x) * 4;
      if (studio(top)) copy[top + 3] = 0;
      if (studio(bottom)) copy[bottom + 3] = 0;
    }
  }
  peel(studio);
  // Adaptive smooth corner studio-backdrop removal (handles dark/mid-grey/cream solid studio backdrops).
  let cornersTransparent = 0;
  const patches: { r: number; g: number; b: number; std: number }[] = [];
  const pSize = Math.max(3, Math.min(6, Math.floor(Math.min(width, height) * 0.04)));
  for (const [cx0, cy0] of [
    [2, 2],
    [width - 2 - pSize, 2],
    [2, height - 2 - pSize],
    [width - 2 - pSize, height - 2 - pSize],
  ]) {
    const pts: [number, number, number][] = [];
    let alphaZero = 0;
    let total = 0;
    for (let py = cy0; py < cy0 + pSize; py++) {
      for (let px = cx0; px < cx0 + pSize; px++) {
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        total += 1;
        const idx = (py * width + px) * 4;
        if (copy[idx + 3] < 128) {
          alphaZero += 1;
          continue;
        }
        pts.push([copy[idx], copy[idx + 1], copy[idx + 2]]);
      }
    }
    if (total > 0 && alphaZero > total * 0.5) {
      cornersTransparent += 1;
      continue;
    }
    if (pts.length >= 4) {
      const mr = pts.reduce((s, c) => s + c[0], 0) / pts.length;
      const mg = pts.reduce((s, c) => s + c[1], 0) / pts.length;
      const mb = pts.reduce((s, c) => s + c[2], 0) / pts.length;
      const varSum = pts.reduce((s, c) => s + Math.hypot(c[0] - mr, c[1] - mg, c[2] - mb), 0) / pts.length;
      patches.push({ r: mr, g: mg, b: mb, std: varSum });
    }
  }
  const smoothPatches = patches.filter((p) => p.std < 14);
  if (cornersTransparent < 2 && smoothPatches.length >= 3) {
    const ref = smoothPatches[0];
    const agree = smoothPatches.filter((p) => Math.hypot(p.r - ref.r, p.g - ref.g, p.b - ref.b) < 28);
    if (agree.length >= 3) {
      const mr = agree.reduce((s, p) => s + p.r, 0) / agree.length;
      const mg = agree.reduce((s, p) => s + p.g, 0) / agree.length;
      const mb = agree.reduce((s, p) => s + p.b, 0) / agree.length;
      const backup = new Uint8ClampedArray(copy);
      let removed = 0;
      const peelStudio = (index: number) => {
        if (copy[index + 3] < 128) return false;
        const d = Math.hypot(copy[index] - mr, copy[index + 1] - mg, copy[index + 2] - mb);
        if (d < 26) {
          removed += 1;
          return true;
        }
        return false;
      };
      peel(peelStudio);
      const frac = removed / Math.max(1, width * height);
      if (frac < 0.04 || frac > 0.86) copy.set(backup);
    }
  }
  return copy;
}

function uprightWatch<T extends CanvasImageSource & { width: number; height: number }>(image: T, stripOnly: boolean): T | HTMLCanvasElement {
  const read = sampleImage(image);
  const { width, height } = read;
  if (width < 24 || height < 24) return image;
  const peeled = dropBackdrop(read.data, width, height);
  let sumX = 0;
  let sumY = 0;
  let n = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (isSheet(peeled, (y * width + x) * 4)) continue;
      sumX += x;
      sumY += y;
      n += 1;
    }
  }
  if (n < 60 || n > width * height * 0.25 * 0.85) return image;
  const mx = sumX / n;
  const my = sumY / n;
  let mxx = 0;
  let myy = 0;
  let mxy = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (isSheet(peeled, (y * width + x) * 4)) continue;
      const dx = x - mx;
      const dy = y - my;
      mxx += dx * dx;
      myy += dy * dy;
      mxy += dx * dy;
    }
  }
  const trace = mxx + myy;
  const det = mxx * myy - mxy * mxy;
  const disc = Math.sqrt(Math.max(0, trace * trace * 0.25 - det));
  const l1 = trace * 0.5 + disc;
  const l2 = Math.max(1e-3, trace * 0.5 - disc);
  const ratio = Math.sqrt(l1 / l2);
  if (ratio < (stripOnly ? 1.55 : 1.6)) return image;
  // Angle of major axis relative to vertical +Y axis (0 = upright vertical, +-pi/2 = horizontal).
  const vx = l1 - myy;
  const vy = mxy;
  const angleFromVertical = Math.atan2(vx, vy);
  const absDeg = Math.abs((angleFromVertical * 180) / Math.PI);
  const distFromVert = absDeg > 90 ? 180 - absDeg : absDeg;
  // Only rotate clearly diagonal watches (20..68 deg from vertical); upright and horizontal stay untouched.
  if (distFromVert < 20 || distFromVert > 68) return image;
  let rotateBy = angleFromVertical;
  if (rotateBy > Math.PI / 2) rotateBy -= Math.PI;
  if (rotateBy < -Math.PI / 2) rotateBy += Math.PI;
  const cos = Math.abs(Math.cos(rotateBy));
  const sin = Math.abs(Math.sin(rotateBy));
  const outW = Math.max(image.width, Math.round(image.width * cos + image.height * sin));
  const outH = Math.max(image.height, Math.round(image.width * sin + image.height * cos));
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return image;
  ctx.clearRect(0, 0, outW, outH);
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(rotateBy);
  ctx.drawImage(image, -image.width / 2, -image.height / 2);
  return canvas;
}

type ClaspRect = { left: number; right: number; top: number; bottom: number };

type ClaspRead = {
  clasp: ClaspKind;
  pushers: boolean;
  claspColor: string | null;
  plate: ClaspRect | null;
};

function goldClaspFace(image: CanvasImageSource & { width: number; height: number }) {
  const longest = Math.max(image.width, image.height);
  const fit = Math.min(1, 420 / longest);
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const warmAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    const red = data[index];
    const blue = data[index + 2];
    const tone = (red + data[index + 1] + blue) / 3;
    return red > blue + 18 && red > 120 && tone > 130 && tone < 235;
  };
  const runs: { y: number; left: number; right: number; run: number }[] = [];
  for (let y = 2; y < height - 2; y += 1) {
    let run = 0;
    let start = 0;
    let best = 0;
    let left = 0;
    let right = 0;
    for (let x = 1; x < width - 1; x += 1) {
      if (warmAt(x, y)) {
        if (run === 0) start = x;
        run += 1;
        if (run > best) {
          best = run;
          left = start;
          right = x;
        }
      } else {
        run = 0;
      }
    }
    if (best > 24) runs.push({ y, left, right, run: best });
  }
  if (runs.length < 8) return null;
  const widths = runs.map((row) => row.run).sort((a, b) => a - b);
  const typical = widths[Math.floor(widths.length / 2)] ?? 0;
  const plate = runs.filter((row) => row.run > typical * 1.35);
  if (plate.length < 6) return null;
  const top = plate[0].y;
  const bottom = plate[plate.length - 1].y;
  const left = Math.min(...plate.map((row) => row.left));
  const right = Math.max(...plate.map((row) => row.right));
  if (right - left < 28 || bottom - top < 16) return null;
  const cropped = cropRect(image, width, height, { left, right, top, bottom });
  return cropped ? turnCanvas(cropped) : null;
}

function ceramicClaspFace(image: CanvasImageSource & { width: number; height: number }, scanAll = false) {
  const longest = Math.max(image.width, image.height);
  const fit = Math.min(1, 420 / longest);
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const pixel = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const tone = (red + green + blue) / 3;
    const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
    return { tone, spread };
  };
  const steel = (x: number, y: number) => {
    const sample = pixel(x, y);
    return sample.tone > 130 && sample.tone < 240 && sample.spread < 38;
  };
  const floor = scanAll ? 2 : Math.round(height * 0.52);
  const seen = new Uint8Array(width * height);
  const at = (x: number, y: number) => y * width + x;
  let best: { count: number; left: number; right: number; top: number; bottom: number } | null = null;
  for (let y = floor; y < height - 1; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      if (!steel(x, y) || seen[at(x, y)]) continue;
      const stack = [x, y];
      seen[at(x, y)] = 1;
      let count = 0;
      let left = x;
      let right = x;
      let top = y;
      let bottom = y;
      while (stack.length) {
        const cy = stack.pop() as number;
        const cx = stack.pop() as number;
        count += 1;
        if (cx < left) left = cx;
        if (cx > right) right = cx;
        if (cy < top) top = cy;
        if (cy > bottom) bottom = cy;
        for (const [nx, ny] of [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ] as [number, number][]) {
          if (nx < 2 || ny < floor || nx >= width - 2 || ny >= height - 1) continue;
          const key = at(nx, ny);
          if (seen[key] || !steel(nx, ny)) continue;
          seen[key] = 1;
          stack.push(nx, ny);
        }
      }
      const boxW = right - left;
      const boxH = bottom - top;
      if (count < 160 || boxW < 18 || boxH < 18 || boxW > width * 0.78) continue;
      if (count / ((boxW + 1) * (boxH + 1)) < 0.45) continue;
      const aspect = boxW / Math.max(1, boxH);
      if (aspect < 0.35 || aspect > 3.2) continue;
      if (!best || count > best.count) best = { count, left, right, top, bottom };
    }
  }
  if (!best) return null;
  let { left, right, top, bottom } = best;
  const columnSteel = (x: number) => {
    let hit = 0;
    let count = 0;
    for (let y = top; y <= bottom; y += 2) {
      count += 1;
      const sample = pixel(x, y);
      if (sample.tone > 120 && sample.tone < 240 && sample.spread < 40) hit += 1;
    }
    return count > 0 && hit / count > 0.55;
  };
  while (left > 2 && columnSteel(left - 2)) left -= 2;
  while (right < width - 3 && columnSteel(right + 2)) right += 2;
  const rowSteel = (y: number) => {
    let hit = 0;
    let count = 0;
    for (let x = left; x <= right; x += 2) {
      count += 1;
      const sample = pixel(x, y);
      if (sample.tone > 120 && sample.tone < 240 && sample.spread < 40) hit += 1;
    }
    return count > 0 && hit / count > 0.55;
  };
  while (top > floor && rowSteel(top - 2)) top -= 2;
  while (bottom < height - 2 && rowSteel(bottom + 2)) bottom += 2;
  const darkColumn = (x: number) => {
    let hit = 0;
    let count = 0;
    for (let y = top; y <= bottom; y += 2) {
      count += 1;
      if (pixel(x, y).tone < 72) hit += 1;
    }
    return count > 0 && hit / count > 0.4;
  };
  const flank = (right - left) * 0.9;
  let grown = 0;
  while (left > 2 && grown < flank && darkColumn(left - 2)) {
    left -= 2;
    grown += 2;
  }
  grown = 0;
  while (right < width - 3 && grown < flank && darkColumn(right + 2)) {
    right += 2;
    grown += 2;
  }
  if (right - left < 18 || bottom - top < 18) return null;
  // The photographed clasp is a steel center with black inserts on both sides. The word stays upright.
  const aspect = (right - left) / Math.max(1, bottom - top);
  if (aspect < 1.2) {
    const pad = (right - left) * 0.9;
    left = Math.max(2, Math.round(left - pad));
    right = Math.min(width - 3, Math.round(right + pad));
  }
  // Reject ceramic clasp crops that enclose exposed white studio background (e.g. hollow loop interior).
  let whiteHits = 0;
  let totalHits = 0;
  for (let y = top; y <= bottom; y += 2) {
    for (let x = left; x <= right; x += 2) {
      totalHits += 1;
      const sample = pixel(x, y);
      if (sample.tone > 238 && sample.spread < 22) whiteHits += 1;
    }
  }
  if (!totalHits || whiteHits / totalHits > 0.14) return null;
  const cropped = cropRect(image, width, height, { left, right, top, bottom });
  if (!cropped) return null;
  return liftEngraving(cropped);
}

function goldMeshPlate(image: CanvasImageSource & { width: number; height: number }) {
  const longest = Math.max(image.width, image.height);
  const fit = Math.min(1, 420 / longest);
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const smooth = new Uint8Array(width * height);
  const toneAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    return (data[index] + data[index + 1] + data[index + 2]) / 3;
  };
  for (let y = 2; y < height - 2; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      const index = (y * width + x) * 4;
      const red = data[index];
      const blue = data[index + 2];
      const tone = (red + data[index + 1] + blue) / 3;
      if (red < blue + 14 || red < 110 || tone < 120 || tone > 235) continue;
      let low = tone;
      let high = tone;
      for (const dy of [-2, 0, 2]) {
        for (const dx of [-2, 0, 2]) {
          const next = toneAt(x + dx, y + dy);
          if (next < low) low = next;
          if (next > high) high = next;
        }
      }
      if (high - low < 22) smooth[y * width + x] = 1;
    }
  }
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const disc = enclosedSilverDisc(data, width, height);
  let best: { left: number; right: number; top: number; bottom: number } | null = null;
  let bestScore = 0;
  for (let start = 0; start < smooth.length; start += 1) {
    if (!smooth[start] || seen[start]) continue;
    const cells: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const cell = stack.pop() as number;
      cells.push(cell);
      const x = cell % width;
      const y = (cell - x) / width;
      for (const next of [cell - 1, cell + 1, cell - width, cell + width]) {
        if (next < 0 || next >= smooth.length || seen[next] || !smooth[next]) continue;
        if (Math.abs((next % width) - x) > 1) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (cells.length < 400) continue;
    let left = width;
    let right = 0;
    let top = height;
    let bottom = 0;
    for (const cell of cells) {
      const x = cell % width;
      const y = (cell - x) / width;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
    const boxW = right - left;
    const boxH = bottom - top;
    const aspect = boxW / Math.max(1, boxH);
    if (boxW < 36 || boxH < 28 || aspect < 0.7 || aspect > 2.4) continue;
    if (boxW > width * 0.62 || boxH > height * 0.55) continue;
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    if (disc) {
      const dx = cx - disc.cx;
      const dy = cy - disc.cy;
      if (dx * dx + dy * dy < disc.radius * disc.radius * 0.85) continue;
    }
    // The folding clasp is the wide smooth plate. The engraving is faint, so area picks it, not the darker mesh.
    const wide = aspect >= 1.05 && aspect <= 2.1 ? 1.8 : 0.45;
    const score = cells.length * wide;
    if (score > bestScore) {
      bestScore = score;
      const padX = Math.round(boxW * 0.04);
      const padY = Math.round(boxH * 0.06);
      best = {
        left: Math.max(0, left - padX),
        right: Math.min(width - 1, right + padX),
        top: Math.max(0, top - padY),
        bottom: Math.min(height - 1, bottom + padY),
      };
    }
  }
  if (!best) return null;
  const plate = cropRect(image, width, height, best);
  return plate;
}

function levelClaspWord(source: HTMLCanvasElement) {
  const read = source.getContext("2d", { willReadFrequently: true });
  if (!read) return source;
  const { width, height } = source;
  const data = read.getImageData(0, 0, width, height).data;
  let count = 0;
  let sumX = 0;
  let sumY = 0;
  const marks: number[] = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const index = (y * width + x) * 4;
      if ((data[index] + data[index + 1] + data[index + 2]) / 3 > 80) continue;
      marks.push(x, y);
      sumX += x;
      sumY += y;
      count += 1;
    }
  }
  if (count < 24) return source;
  const midX = sumX / count;
  const midY = sumY / count;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (let i = 0; i < marks.length; i += 2) {
    const dx = marks[i] - midX;
    const dy = marks[i + 1] - midY;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  if (Math.abs(angle) < 0.04) return source;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return source;
  ctx.fillStyle = "#edd4b3";
  ctx.fillRect(0, 0, width, height);
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-angle);
  ctx.drawImage(source, -width / 2, -height / 2);
  return canvas;
}

function meshClaspFace(image: CanvasImageSource & { width: number; height: number }) {
  const longest = Math.max(image.width, image.height);
  const fit = Math.min(1, 420 / longest);
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const toneAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    return [data[index], data[index + 1], data[index + 2]] as const;
  };
  const lumaOf = (pixel: readonly number[]) => (pixel[0] + pixel[1] + pixel[2]) / 3;
  const solid = new Uint8Array(width * height);
  const at = (x: number, y: number) => y * width + x;
  let bluePlateCount = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = (y * width + x) * 4;
      if (isSheet(data, idx)) continue;
      const pixel = toneAt(x, y);
      const tone = lumaOf(pixel);
      const vary = Math.abs(tone - lumaOf(toneAt(x, y - 1))) + Math.abs(tone - lumaOf(toneAt(x - 1, y)));
      const spread = Math.max(pixel[0], pixel[1], pixel[2]) - Math.min(pixel[0], pixel[1], pixel[2]);
      const isBluePlate = pixel[2] > pixel[0] + 6 && tone > 45 && tone < 212 && vary < 18;
      const isNeutralPlate = spread < 24 && tone > 42 && tone < 230 && vary < 14;
      if (isBluePlate) bluePlateCount += 1;
      if (isBluePlate || isNeutralPlate) solid[at(x, y)] = 1;
    }
  }
  const useBlueOnly = bluePlateCount > 250;
  const floor = Math.round(height * 0.5);
  const seen = new Uint8Array(width * height);
  let best: { count: number; left: number; right: number; top: number; bottom: number } | null = null;
  for (let y = floor; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const start = at(x, y);
      if (!solid[start] || seen[start]) continue;
      if (useBlueOnly) {
        const px = toneAt(x, y);
        if (px[2] <= px[0] + 6) continue;
      }
      const stack = [x, y];
      seen[start] = 1;
      let count = 0;
      let left = x;
      let right = x;
      let top = y;
      let bottom = y;
      while (stack.length) {
        const cy = stack.pop() as number;
        const cx = stack.pop() as number;
        count += 1;
        if (cx < left) left = cx;
        if (cx > right) right = cx;
        if (cy < top) top = cy;
        if (cy > bottom) bottom = cy;
        const next: [number, number][] = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];
        for (const [nx, ny] of next) {
          if (nx < 1 || ny < floor || nx >= width - 1 || ny >= height - 1) continue;
          const key = at(nx, ny);
          if (!solid[key] || seen[key]) continue;
          if (useBlueOnly) {
            const np = toneAt(nx, ny);
            if (np[2] <= np[0] + 4) continue;
          }
          seen[key] = 1;
          stack.push(nx, ny);
        }
      }
      const boxW = right - left;
      const boxH = bottom - top;
      if (count < 350 || boxW < 24 || boxH < 24 || top < height * 0.55) continue;
      const aspect = boxW / boxH;
      if (aspect < 0.45 || aspect > 2.2) continue;
      if (!best || count > best.count) best = { count, left, right, top, bottom };
    }
  }
  if (!best) return null;
  let { left, right, top, bottom } = best;
  const matchesPlate = (x: number, y: number) => {
    const idx = at(x, y) * 4;
    if (isSheet(data, idx)) return false;
    const pixel = toneAt(x, y);
    const tone = lumaOf(pixel);
    const vary = Math.abs(tone - lumaOf(toneAt(x, Math.max(0, y - 1)))) + Math.abs(tone - lumaOf(toneAt(Math.max(0, x - 1), y)));
    if (vary > 18) return false;
    const spread = Math.max(pixel[0], pixel[1], pixel[2]) - Math.min(pixel[0], pixel[1], pixel[2]);
    if (useBlueOnly) return pixel[2] > pixel[0] + 4 && tone > 40 && tone < 218;
    return spread < 24 && tone > 42 && tone < 230;
  };
  const columnMatch = (x: number) => {
    let hit = 0;
    let count = 0;
    for (let y = top; y <= bottom; y += 2) {
      count += 1;
      if (matchesPlate(x, y)) hit += 1;
    }
    return count > 0 && hit / count > 0.8;
  };
  while (left > 2 && columnMatch(left - 2)) left -= 2;
  while (right < width - 3 && columnMatch(right + 2)) right += 2;
  const rowMatch = (y: number) => {
    let hit = 0;
    let count = 0;
    for (let x = left; x <= right; x += 2) {
      count += 1;
      if (matchesPlate(x, y)) hit += 1;
    }
    return count > 0 && hit / count > 0.8;
  };
  while (top > floor && rowMatch(top - 2)) top -= 2;
  while (bottom < height - 3 && rowMatch(bottom + 2)) bottom += 2;
  // Trim any remaining outer sheet/mesh perimeter rows & columns tightly inside the smooth brushed door.
  while (right - left > 24 && !columnMatch(left)) left += 1;
  while (right - left > 24 && !columnMatch(right)) right -= 1;
  while (bottom - top > 24 && !rowMatch(top)) top += 1;
  while (bottom - top > 24 && !rowMatch(bottom)) bottom -= 1;
  // The engraved word is darker than the brushed door, so a strict trim drops it. Pull those columns back in.
  const wordColumn = (x: number) => {
    let hit = 0;
    let count = 0;
    for (let y = top; y <= bottom; y += 2) {
      count += 1;
      if (matchesPlate(x, y)) hit += 1;
    }
    return count > 0 && hit / count > 0.32;
  };
  let grow = 0;
  while (grow < 36 && left > 4 && wordColumn(left - 1)) {
    left -= 1;
    grow += 1;
  }
  grow = 0;
  while (grow < 36 && right < width - 4 && wordColumn(right + 1)) {
    right += 1;
    grow += 1;
  }
  if (right - left < 22 || bottom - top < 22) return null;
  // Isolate the smooth brushed front door columns (excluding dark vertical fold crevices on the left/right hinge).
  const yStart = Math.round(top + (bottom - top) * 0.22);
  const yEnd = Math.round(bottom - (bottom - top) * 0.22);
  const colTones: { x: number; med: number }[] = [];
  for (let x = left + 2; x <= right - 2; x += 1) {
    const vals: number[] = [];
    for (let y = yStart; y <= yEnd; y += 2) {
      const idx = at(x, y) * 4;
      if (isSheet(data, idx)) continue;
      vals.push(lumaOf(toneAt(x, y)));
    }
    vals.sort((a, b) => a - b);
    colTones.push({ x, med: vals.length ? (vals[Math.floor(vals.length * 0.6)] ?? 0) : 0 });
  }
  const peakTone = Math.max(...colTones.map((c) => c.med), 0);
  const doorFloor = Math.max(82, peakTone * 0.74);
  let doorRun: { s: number; e: number } | null = null;
  let curStart = -1;
  for (let i = 0; i <= colTones.length; i += 1) {
    if (i < colTones.length && colTones[i].med >= doorFloor) {
      if (curStart < 0) curStart = i;
    } else if (curStart >= 0) {
      const len = i - curStart;
      if (!doorRun || len > doorRun.e - doorRun.s + 1) doorRun = { s: curStart, e: i - 1 };
      curStart = -1;
    }
  }
  const doorLeft = doorRun && doorRun.e - doorRun.s >= 16 ? colTones[doorRun.s].x : left + 2;
  const doorRight = doorRun && doorRun.e - doorRun.s >= 16 ? colTones[doorRun.e].x - 2 : right - 3;
  // Exclude dark curved bottom/top fold rims from the brushed door rows.
  const rowTones: { y: number; med: number }[] = [];
  for (let y = top + 2; y <= bottom - 2; y += 1) {
    const vals: number[] = [];
    for (let x = doorLeft; x <= doorRight; x += 2) {
      const idx = at(x, y) * 4;
      if (isSheet(data, idx)) continue;
      vals.push(lumaOf(toneAt(x, y)));
    }
    vals.sort((a, b) => a - b);
    rowTones.push({ y, med: vals.length ? (vals[Math.floor(vals.length * 0.28)] ?? 0) : 0 });
  }
  const rowPeak = Math.max(...rowTones.map((r) => r.med), 0);
  const rowFloor = Math.max(76, rowPeak * 0.68);
  let rowRun: { s: number; e: number } | null = null;
  curStart = -1;
  for (let i = 0; i <= rowTones.length; i += 1) {
    if (i < rowTones.length && rowTones[i].med >= rowFloor) {
      if (curStart < 0) curStart = i;
    } else if (curStart >= 0) {
      const len = i - curStart;
      if (!rowRun || len > rowRun.e - rowRun.s + 1) rowRun = { s: curStart, e: i - 1 };
      curStart = -1;
    }
  }
  const subLeft = Math.max(left + 2, doorLeft - 2);
  const subRight = doorRight;
  const subTop = rowRun && rowRun.e - rowRun.s >= 16 ? rowTones[rowRun.s].y + 2 : top + 3;
  const subBottom = rowRun && rowRun.e - rowRun.s >= 16 ? rowTones[rowRun.e].y - 1 : bottom - 3;
  const plateSamples: number[] = [];
  for (let y = subTop; y <= subBottom; y += 2) {
    for (let x = subLeft; x <= subRight; x += 2) {
      const idx = at(x, y) * 4;
      if (isSheet(data, idx)) continue;
      const t = lumaOf(toneAt(x, y));
      if (t > 38 && t < 225) plateSamples.push(t);
    }
  }
  plateSamples.sort((a, b) => a - b);
  const panelTone = plateSamples[Math.floor(plateSamples.length * 0.62)] ?? 120;
  // Locate the main letter column cluster (contiguous around the highest stroke-density column) so distant bevel shading stays out.
  const colProfiles: { x: number; hits: number; minY: number; maxY: number }[] = [];
  const scanTop = top;
  const scanBottom = bottom;
  for (let x = left; x <= right; x += 1) {
    const colVals: number[] = [];
    for (let y = scanTop; y <= scanBottom; y += 2) {
      const idx = at(x, y) * 4;
      if (!isSheet(data, idx)) colVals.push(lumaOf(toneAt(x, y)));
    }
    colVals.sort((a, b) => a - b);
    const colBase = colVals[Math.floor(colVals.length * 0.68)] ?? panelTone;
    let run = 0;
    let widest = 0;
    let colHits = 0;
    let cMinY = scanBottom;
    let cMaxY = scanTop;
    for (let y = scanTop; y <= scanBottom; y += 1) {
      const idx = at(x, y) * 4;
      if (isSheet(data, idx)) {
        run = 0;
        continue;
      }
      const t = lumaOf(toneAt(x, y));
      const drop = colBase - t;
      if (drop >= 14 && drop <= 96 && t > 24) {
        run += 1;
        colHits += 1;
        if (run > widest) widest = run;
        if (y < cMinY) cMinY = y;
        if (y > cMaxY) cMaxY = y;
      } else {
        run = 0;
      }
    }
    const valid = colHits >= 8 && widest <= 15;
    colProfiles.push({ x, hits: valid ? colHits : 0, minY: cMinY, maxY: cMaxY });
  }
  let peakIdx = -1;
  let peakHits = 0;
  for (let i = 0; i < colProfiles.length; i += 1) {
    if (colProfiles[i].hits > peakHits) {
      peakHits = colProfiles[i].hits;
      peakIdx = i;
    }
  }
  let lo = peakIdx;
  let hi = peakIdx;
  if (peakIdx >= 0) {
    let gap = 0;
    for (let i = peakIdx - 1; i >= 0; i -= 1) {
      if (colProfiles[i].hits > 0) {
        lo = i;
        gap = 0;
      } else if (++gap > 1) break;
    }
    gap = 0;
    for (let i = peakIdx + 1; i < colProfiles.length; i += 1) {
      if (colProfiles[i].hits > 0) {
        hi = i;
        gap = 0;
      } else if (++gap > 1) break;
    }
  }
  let inkMinX = subRight;
  let inkMaxX = subLeft;
  let inkMinY = subBottom;
  let inkMaxY = subTop;
  let inkHits = 0;
  if (peakIdx >= 0) {
    inkMinX = colProfiles[lo].x;
    inkMaxX = colProfiles[hi].x;
    for (let i = lo; i <= hi; i += 1) {
      if (colProfiles[i].hits <= 0) continue;
      inkHits += colProfiles[i].hits;
      if (colProfiles[i].minY < inkMinY) inkMinY = colProfiles[i].minY;
      if (colProfiles[i].maxY > inkMaxY) inkMaxY = colProfiles[i].maxY;
    }
  }
  // The engraved word sits in a darker column beside the bright door, so the crop is the whole plate.
  const cropBox = { left, right, top, bottom };
  const cropped = cropRect(image, width, height, cropBox);
  if (!cropped) return null;
  const clean = sanitizeClaspCrop(cropped);
  const oriented = clean.height > clean.width * 1.05 ? turnPortrait90(clean, Math.PI / 2) : clean;
  return fitClaspCanvas(liftEngraving(oriented));
}

function flattenClasp(plate: HTMLCanvasElement) {
  const ctx = plate.getContext("2d", { willReadFrequently: true });
  if (!ctx) return plate;
  const img = ctx.getImageData(0, 0, plate.width, plate.height);
  const bytes = img.data;
  const high: number[] = [];
  for (let x = 0; x < plate.width; x += 1) {
    const values: number[] = [];
    for (let y = 0; y < plate.height; y += 2) {
      const index = (y * plate.width + x) * 4;
      values.push((bytes[index] + bytes[index + 1] + bytes[index + 2]) / 3);
    }
    values.sort((a, b) => a - b);
    high[x] = values[Math.floor(values.length * 0.8)] ?? 0;
  }
  const left = high.slice(0, Math.max(1, Math.floor(plate.width * 0.45))).sort((a, b) => a - b);
  const plateLuma = left[Math.floor(left.length * 0.6)] ?? 140;
  let ink = [140, 175, 190];
  for (let i = 0; i < bytes.length; i += 24) {
    const luma = (bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3;
    if (Math.abs(luma - plateLuma) < 12) {
      ink = [bytes[i], bytes[i + 1], bytes[i + 2]];
      break;
    }
  }
  for (let x = 0; x < plate.width; x += 1) {
    if (high[x] >= plateLuma - 26) continue;
    for (let y = 0; y < plate.height; y += 1) {
      const index = (y * plate.width + x) * 4;
      bytes[index] = ink[0];
      bytes[index + 1] = ink[1];
      bytes[index + 2] = ink[2];
    }
  }
  ctx.putImageData(img, 0, 0);
  return plate;
}


function braceClaspFace(plate: HTMLCanvasElement) {
  const oriented = plate.height > plate.width * 1.15 ? turnCanvas(plate) : plate;
  const ctx = oriented.getContext("2d", { willReadFrequently: true });
  if (!ctx) return oriented;
  const img = ctx.getImageData(0, 0, oriented.width, oriented.height);
  const bytes = img.data;
  const letter: number[] = [];
  for (let y = 0; y < oriented.height; y += 1) {
    const levels: number[] = [];
    for (let x = 0; x < oriented.width; x += 2) {
      const index = (y * oriented.width + x) * 4;
      levels.push((bytes[index] + bytes[index + 1] + bytes[index + 2]) / 3);
    }
    levels.sort((a, b) => a - b);
    const tone = levels[Math.floor(levels.length * 0.7)] ?? 0;
    if (tone < 115) continue;
    let run = 0;
    let widest = 0;
    for (let x = 0; x < oriented.width; x += 1) {
      const index = (y * oriented.width + x) * 4;
      const luma = (bytes[index] + bytes[index + 1] + bytes[index + 2]) / 3;
      if (luma < tone - 20 && luma > 32) {
        run += 1;
        if (run > widest) widest = run;
      } else {
        run = 0;
      }
    }
    if (widest >= 6 && widest < oriented.width * 0.75) letter.push(y);
  }
  const top = letter.length >= 4 ? Math.max(0, letter[0] - 10) : 0;
  const bottom = letter.length >= 4 ? Math.min(oriented.height - 1, letter[letter.length - 1] + 10) : oriented.height - 1;
  const tight = document.createElement("canvas");
  tight.width = oriented.width;
  tight.height = Math.max(24, bottom - top + 1);
  const tightCtx = tight.getContext("2d");
  if (!tightCtx) return oriented;
  tightCtx.drawImage(oriented, 0, top, oriented.width, tight.height, 0, 0, oriented.width, tight.height);
  liftEngraving(tight);
  const trimmed = trimClaspEdges(tight);
  return sanitizeClaspCrop(trimmed);
}

function liftEngraving(plate: HTMLCanvasElement) {
  const ctx = plate.getContext("2d", { willReadFrequently: true });
  if (!ctx) return plate;
  const pixels = ctx.getImageData(0, 0, plate.width, plate.height);
  const bytes = pixels.data;
  const levels: number[] = [];
  for (let i = 0; i < bytes.length; i += 16) {
    levels.push((bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3);
  }
  levels.sort((a, b) => a - b);
  const plateLuma = levels[Math.floor(levels.length * 0.62)] ?? 140;
  for (let i = 0; i < bytes.length; i += 4) {
    const luma = (bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3;
    if (luma > plateLuma - 18 || luma < 24) continue;
    const deepen = 0.42;
    bytes[i] = Math.round(bytes[i] * (1 - deepen));
    bytes[i + 1] = Math.round(bytes[i + 1] * (1 - deepen));
    bytes[i + 2] = Math.round(bytes[i + 2] * (1 - deepen));
  }
  ctx.putImageData(pixels, 0, 0);
  return plate;
}

function trimClaspEdges(plate: HTMLCanvasElement) {
  const ctx = plate.getContext("2d", { willReadFrequently: true });
  if (!ctx) return plate;
  const img = ctx.getImageData(0, 0, plate.width, plate.height);
  const column = (x: number) => {
    const values: number[] = [];
    for (let y = 0; y < plate.height; y += 2) {
      const index = (y * plate.width + x) * 4;
      values.push((img.data[index] + img.data[index + 1] + img.data[index + 2]) / 3);
    }
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)] ?? 0;
  };
  const mid = column(Math.floor(plate.width / 2));
  let left = 0;
  while (left < plate.width * 0.28 && column(left) < mid - 16) left += 1;
  let right = plate.width - 1;
  while (right > plate.width * 0.72 && column(right) < mid - 16) right -= 1;
  if (right - left < 16) return plate;
  const cut = document.createElement("canvas");
  cut.width = right - left + 1;
  cut.height = plate.height;
  cut.getContext("2d")?.drawImage(plate, left, 0, cut.width, plate.height, 0, 0, cut.width, plate.height);
  return cut;
}

function engravedStripPlate(image: CanvasImageSource & { width: number; height: number }) {
  const longest = Math.max(image.width, image.height);
  const fit = Math.min(1, 480 / longest);
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const lumaAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    return (data[index] + data[index + 1] + data[index + 2]) / 3;
  };
  const wideRow = (y: number) => {
    let best = 0;
    let run = 0;
    let left = 0;
    let right = 0;
    let start = 0;
    for (let x = 0; x < width; x += 1) {
      const tone = lumaAt(x, y);
      if (tone > 140 && tone < 248) {
        if (run === 0) start = x;
        run += 1;
        if (run > best) {
          best = run;
          left = start;
          right = x;
        }
      } else {
        run = 0;
      }
    }
    return best > width * 0.72 ? { y, left, right } : null;
  };
  const rows: { y: number; left: number; right: number }[] = [];
  for (let y = 1; y < height - 1; y += 1) {
    const row = wideRow(y);
    if (row) rows.push(row);
  }
  const clusters: { y: number; left: number; right: number }[][] = [];
  for (const row of rows) {
    const last = clusters[clusters.length - 1];
    const prev = last?.[last.length - 1];
    if (prev && row.y - prev.y <= 16) last.push(row);
    else clusters.push([row]);
  }
  const plateRows = clusters.filter((cluster) => cluster.length >= 4).sort((a, b) => b.length - a.length)[0];
  if (!plateRows) return null;
  const bodyTop = plateRows[0].y;
  const bodyBottom = plateRows[plateRows.length - 1].y;
  const earlier = clusters.filter((cluster) => cluster[cluster.length - 1].y < bodyTop - 16);
  const later = clusters.filter((cluster) => cluster[0].y > bodyBottom + 16);
  const above = earlier.length ? earlier[earlier.length - 1][earlier[earlier.length - 1].length - 1].y : 0;
  const below = later.length ? later[0][0].y : height - 1;
  const top = Math.max(above + 2, bodyTop - Math.round((bodyBottom - bodyTop) * 0.28));
  const bottom = Math.min(below - 2, bodyBottom + Math.round((bodyBottom - bodyTop) * 0.32));
  let left = Math.min(...plateRows.map((row) => row.left));
  let right = Math.max(...plateRows.map((row) => row.right));
  if (right - left < 18 || bottom - top < 16) return null;
  const span = bottom - top;
  const plate = {
    left: Math.max(0, left + 2),
    right: Math.min(width - 1, right - 2),
    top: Math.max(0, top + Math.round(span * 0.18)),
    bottom: Math.min(height - 1, bottom - Math.round(span * 0.18)),
  };
  const cropped = cropRect(image, width, height, plate);
  return cropped ? trimClaspEdges(sanitizeClaspCrop(cropped)) : null;
}

function brushedClaspPlate(image: CanvasImageSource & { width: number; height: number }, whole = false) {
  const longest = Math.max(image.width, image.height);
  const fit = Math.min(1, 360 / longest);
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const lumaAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    return (data[index] + data[index + 1] + data[index + 2]) / 3;
  };
  const smooth = new Uint8Array(width * height);
  const floor = whole ? 2 : Math.round(height * 0.58);
  const toneCap = whole ? 232 : 195;
  for (let y = floor; y < height - 2; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      const tone = lumaAt(x, y);
      if (tone < 45 || tone > toneCap) continue;
      let low = tone;
      let high = tone;
      for (const dy of [-2, 2]) {
        const next = lumaAt(x, y + dy);
        if (next < low) low = next;
        if (next > high) high = next;
      }
      for (const dx of [-2, 2]) {
        const next = lumaAt(x + dx, y);
        if (next < low) low = next;
        if (next > high) high = next;
      }
      if (high - low < 28) smooth[y * width + x] = 1;
    }
  }
  const seen = new Uint8Array(width * height);
  let best: { count: number; left: number; right: number; top: number; bottom: number } | null = null;
  for (let y = floor; y < height - 2; y += 2) {
    for (let x = 2; x < width - 2; x += 2) {
      const start = y * width + x;
      if (!smooth[start] || seen[start]) continue;
      const stack = [x, y];
      seen[start] = 1;
      let count = 0;
      let left = x;
      let right = x;
      let top = y;
      let bottom = y;
      while (stack.length) {
        const cy = stack.pop() as number;
        const cx = stack.pop() as number;
        count += 1;
        if (cx < left) left = cx;
        if (cx > right) right = cx;
        if (cy < top) top = cy;
        if (cy > bottom) bottom = cy;
        for (const [nx, ny] of [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ] as const) {
          if (nx < 2 || ny < floor || nx >= width - 2 || ny >= height - 2) continue;
          const key = ny * width + nx;
          if (!smooth[key] || seen[key]) continue;
          seen[key] = 1;
          stack.push(nx, ny);
        }
      }
      const boxW = right - left;
      const boxH = bottom - top;
      if (count < 280 || boxW < 22 || boxH < 16) continue;
      const aspect = boxW / Math.max(1, boxH);
      if (aspect < 0.7 || aspect > 2.4) continue;
      if (boxW > width * 0.42 || boxH > height * 0.28) continue;
      const levels: number[] = [];
      for (let sy = top; sy <= bottom; sy += 2) {
        for (let sx = left; sx <= right; sx += 2) levels.push(lumaAt(sx, sy));
      }
      levels.sort((a, b) => a - b);
      const mid = levels[Math.floor(levels.length * 0.6)] ?? 0;
      const inkDrop = whole ? 8 : 16;
      const insetX = whole ? Math.round(boxW * 0.14) : 0;
      const insetY = whole ? Math.round(boxH * 0.12) : 0;
      let letterRows = 0;
      for (let sy = top + insetY; sy <= bottom - insetY; sy += 2) {
        let run = 0;
        let widest = 0;
        for (let sx = left + insetX; sx <= right - insetX; sx += 1) {
          const tone = lumaAt(sx, sy);
          if (tone < mid - inkDrop) {
            run += 1;
            if (run > widest) widest = run;
          } else {
            run = 0;
          }
        }
        if (widest >= 3) letterRows += 1;
      }
      if (letterRows < 6) continue;
      if (!best || letterRows > best.count) best = { count: letterRows, left, right, top, bottom };
    }
  }
  if (!best) return null;
  const cropped = cropRect(image, width, height, best);
  if (!cropped) return null;
  liftEngraving(cropped);
  const ink = cropped.getContext("2d", { willReadFrequently: true });
  if (!ink) return cropped;
  const pixels = ink.getImageData(0, 0, cropped.width, cropped.height);
  const bytes = pixels.data;
  const levels: number[] = [];
  for (let i = 0; i < bytes.length; i += 16) levels.push((bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3);
  levels.sort((a, b) => a - b);
  const mid = levels[Math.floor(levels.length * 0.55)] ?? 120;
  const mark = new Uint8Array(cropped.width * cropped.height);
  for (let y = 0; y < cropped.height; y += 1) {
    for (let x = 0; x < cropped.width; x += 1) {
      const i = (y * cropped.width + x) * 4;
      const luma = (bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3;
      if (luma < mid - 14) mark[y * cropped.width + x] = 1;
    }
  }
  for (let y = 1; y < cropped.height - 1; y += 1) {
    for (let x = 1; x < cropped.width - 1; x += 1) {
      if (!mark[y * cropped.width + x]) continue;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const i = ((y + dy) * cropped.width + (x + dx)) * 4;
          bytes[i] = Math.round(bytes[i] * 0.22);
          bytes[i + 1] = Math.round(bytes[i + 1] * 0.22);
          bytes[i + 2] = Math.round(bytes[i + 2] * 0.22);
        }
      }
    }
  }
  ink.putImageData(pixels, 0, 0);
  return cropped;
}

function steelClaspFace(image: CanvasImageSource & { width: number; height: number }) {
  const longest = Math.max(image.width, image.height);
  const fit = Math.min(1, 420 / longest);
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const scratchCtx = scratch.getContext("2d", { willReadFrequently: true });
  if (!scratchCtx) return null;
  scratchCtx.drawImage(image, 0, 0, width, height);
  const data = scratchCtx.getImageData(0, 0, width, height).data;
  const lumaAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    return (data[index] + data[index + 1] + data[index + 2]) / 3;
  };
  const winW = Math.max(22, Math.round(width * 0.085));
  const winH = Math.max(28, Math.round(height * 0.145));
  let best: { rows: number; x: number; y: number } | null = null;
  for (let y0 = Math.round(height * 0.6); y0 <= height - winH - 2; y0 += 2) {
    for (let x0 = Math.round(width * 0.25); x0 <= Math.round(width * 0.75) - winW; x0 += 2) {
      let bright = 0;
      let count = 0;
      const levels: number[] = [];
      for (let y = y0; y < y0 + winH; y += 2) {
        for (let x = x0; x < x0 + winW; x += 2) {
          const luma = lumaAt(x, y);
          count += 1;
          levels.push(luma);
          if (luma > 180) bright += 1;
        }
      }
      if (bright < count * 0.8) continue;
      levels.sort((a, b) => a - b);
      const plate = levels[Math.floor(levels.length * 0.65)] ?? 0;
      if (plate < 155 || plate > 246) continue;
      let seamCol = false;
      for (let x = x0; x < x0 + winW; x += 2) {
        let dark = 0;
        let rows = 0;
        for (let y = y0; y < y0 + winH; y += 2) {
          rows += 1;
          if (lumaAt(x, y) < plate - 48) dark += 1;
        }
        if (rows > 4 && dark / rows > 0.65) {
          seamCol = true;
          break;
        }
      }
      if (seamCol) continue;
      let seamRow = false;
      for (let y = y0; y < y0 + winH; y += 2) {
        let dark = 0;
        let cols = 0;
        for (let x = x0; x < x0 + winW; x += 2) {
          cols += 1;
          if (lumaAt(x, y) < plate - 60) dark += 1;
        }
        if (cols > 4 && dark / cols > 0.55) {
          seamRow = true;
          break;
        }
      }
      if (seamRow) continue;
      let letterRows = 0;
      for (let y = y0; y < y0 + winH; y += 2) {
        let run = 0;
        let widest = 0;
        for (let x = x0 + 3; x < x0 + winW - 3; x += 1) {
          const luma = lumaAt(x, y);
          if (luma > plate - 125 && luma < plate - 16) {
            run += 1;
            if (run > widest) widest = run;
          } else {
            run = 0;
          }
        }
        if (widest >= 2 && widest <= winW * 0.45) letterRows += 1;
      }
      if (letterRows < 6) continue;
      if (!best || letterRows > best.rows) best = { rows: letterRows, x: x0, y: y0 };
    }
  }
  if (!best) return null;
  const cropLeft = Math.min(width - 1, best.x + 3);
  const cropRight = Math.min(width - 1, Math.max(cropLeft + 10, best.x + winW - 2));
  const inkRows: number[] = [];
  for (let y = Math.max(Math.round(height * 0.56), best.y - 8); y <= Math.min(height - 2, best.y + winH + 14); y += 1) {
    const rowVals: number[] = [];
    for (let x = cropLeft; x <= cropRight; x += 1) rowVals.push(lumaAt(x, y));
    rowVals.sort((a, b) => a - b);
    const rowPlate = rowVals[Math.floor(rowVals.length * 0.72)] ?? 0;
    if (rowPlate < 190) continue;
    let run = 0;
    let widest = 0;
    for (let x = cropLeft + 2; x <= cropRight - 2; x += 1) {
      const luma = lumaAt(x, y);
      if (luma > rowPlate - 125 && luma < rowPlate - 13) {
        run += 1;
        if (run > widest) widest = run;
      } else {
        run = 0;
      }
    }
    if (widest >= 2 && widest <= winW * 0.48) inkRows.push(y);
  }
  const cropTop = inkRows.length >= 4 ? Math.max(Math.round(height * 0.56), inkRows[0] - 5) : best.y;
  const cropBottom = inkRows.length >= 4 ? Math.min(height - 2, inkRows[inkRows.length - 1] + 6) : Math.min(height - 2, best.y + winH + 4);
  const found = cropRect(image, width, height, {
    left: cropLeft,
    right: cropRight,
    top: cropTop,
    bottom: cropBottom,
  });
  if (!found) return null;
  const fCtx = found.getContext("2d", { willReadFrequently: true });
  if (fCtx) {
    const pixels = fCtx.getImageData(0, 0, found.width, found.height);
    const bytes = pixels.data;
    for (let y = 0; y < found.height; y += 1) {
      const rowVals: number[] = [];
      for (let x = 0; x < found.width; x += 1) {
        const idx = (y * found.width + x) * 4;
        rowVals.push((bytes[idx] + bytes[idx + 1] + bytes[idx + 2]) / 3);
      }
      rowVals.sort((a, b) => a - b);
      const rowPlate = rowVals[Math.floor(rowVals.length * 0.72)] ?? 224;
      for (let x = 0; x < found.width; x += 1) {
        const idx = (y * found.width + x) * 4;
        const luma = (bytes[idx] + bytes[idx + 1] + bytes[idx + 2]) / 3;
        if (luma < rowPlate - 12 && luma > 24) {
          bytes[idx] = Math.round(bytes[idx] * 0.52);
          bytes[idx + 1] = Math.round(bytes[idx + 1] * 0.52);
          bytes[idx + 2] = Math.round(bytes[idx + 2] * 0.52);
        } else if (luma >= rowPlate - 7) {
          bytes[idx] = Math.round(bytes[idx] * 0.55 + 224 * 0.45);
          bytes[idx + 1] = Math.round(bytes[idx + 1] * 0.55 + 227 * 0.45);
          bytes[idx + 2] = Math.round(bytes[idx + 2] * 0.55 + 231 * 0.45);
        }
      }
    }
    fCtx.putImageData(pixels, 0, 0);
  }
  const oriented = found.height > found.width * 1.1 ? turnPortrait90(sanitizeClaspCrop(found), Math.PI / 2) : sanitizeClaspCrop(found);
  return fitClaspCanvas(oriented);
}

function goldWordPlate(image: CanvasImageSource & { width: number; height: number }) {
  const longest = Math.max(image.width, image.height);
  const fit = Math.min(1, 640 / longest);
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const lumaAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    return (data[index] + data[index + 1] + data[index + 2]) / 3;
  };
  const redAt = (x: number, y: number) => data[(y * width + x) * 4];
  const warmAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    return data[index] > data[index + 2] + 8 && data[index] > 120;
  };
  const nearGap = (x: number, y: number) => {
    const here = lumaAt(x, y);
    for (const dx of [-6, -4, 4, 6]) {
      const next = Math.min(width - 1, Math.max(0, x + dx));
      const other = lumaAt(next, y);
      if (here + 40 < other || other + 40 < here) return true;
    }
    return false;
  };
  const y0 = Math.round(height * 0.64);
  const y1 = Math.round(height * 0.9);
  const x0 = Math.round(width * 0.3);
  const x1 = Math.round(width * 0.7);
  const col = new Array<number>(width).fill(0);
  for (let y = y0; y < y1; y += 1) {
    const row: number[] = [];
    for (let x = x0; x < x1; x += 2) {
      if (warmAt(x, y)) row.push(lumaAt(x, y));
    }
    if (row.length < 8) continue;
    row.sort((a, b) => a - b);
    const mid = row[Math.floor(row.length / 2)] ?? 180;
    for (let x = x0 + 6; x < x1 - 6; x += 1) {
      if (!warmAt(x, y) || redAt(x, y) < 140 || nearGap(x, y)) continue;
      const delta = mid - lumaAt(x, y);
      if (delta >= 7 && delta <= 30) col[x] += 1;
    }
  }
  const span = Math.max(12, Math.round(width * 0.06));
  let best = 0;
  let bx = -1;
  for (let x = x0; x < x1 - span; x += 1) {
    let sum = 0;
    for (let i = 0; i < span; i += 1) sum += col[x + i];
    if (sum > best) {
      best = sum;
      bx = x;
    }
  }
  if (bx < 0 || best < 40) return null;
  const left = Math.max(0, bx - 6);
  const right = Math.min(width - 1, bx + span + 6);
  const cw = right - left + 1;
  const ch = y1 - y0;
  const mask = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y += 1) {
    const row: number[] = [];
    for (let x = 2; x < cw - 2; x += 1) {
      const sx = left + x;
      const sy = y0 + y;
      if (warmAt(sx, sy)) row.push(lumaAt(sx, sy));
    }
    if (row.length < 6) continue;
    row.sort((a, b) => a - b);
    const mid = row[Math.floor(row.length / 2)] ?? 180;
    for (let x = 2; x < cw - 2; x += 1) {
      const sx = left + x;
      const sy = y0 + y;
      if (redAt(sx, sy) < 145) continue;
      const delta = mid - lumaAt(sx, sy);
      if (delta >= 7 && delta <= 28) mask[y * cw + x] = 1;
    }
  }
  const clean = new Uint8Array(cw * ch);
  for (let y = 1; y < ch - 1; y += 1) {
    for (let x = 1; x < cw - 1; x += 1) {
      if (!mask[y * cw + x]) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) if (mask[(y + dy) * cw + (x + dx)]) neighbors += 1;
      }
      if (neighbors >= 4) clean[y * cw + x] = 1;
    }
  }
  const rowCount = new Array<number>(ch).fill(0);
  for (let y = 0; y < ch; y += 1) {
    for (let x = 0; x < cw; x += 1) if (clean[y * cw + x]) rowCount[y] += 1;
  }
  let runStart = -1;
  let bestTop = -1;
  let bestBottom = -1;
  for (let y = 0; y <= ch; y += 1) {
    if (y < ch && rowCount[y] >= 4) {
      if (runStart < 0) runStart = y;
    } else if (runStart >= 0) {
      if (y - 1 - runStart > bestBottom - bestTop) {
        bestTop = runStart;
        bestBottom = y - 1;
      }
      runStart = -1;
    }
  }
  if (bestTop < 0 || bestBottom - bestTop < 16) return null;
  const colCount = new Array<number>(cw).fill(0);
  for (let y = bestTop; y <= bestBottom; y += 1) {
    for (let x = 0; x < cw; x += 1) if (clean[y * cw + x]) colCount[x] += 1;
  }
  let wordLeft = cw;
  let wordRight = 0;
  for (let x = 0; x < cw; x += 1) {
    if (colCount[x] < 3) continue;
    if (x < wordLeft) wordLeft = x;
    if (x > wordRight) wordRight = x;
  }
  if (wordRight - wordLeft < 4) return null;
  const sw = wordRight - wordLeft + 1;
  const sh = bestBottom - bestTop + 1;
  if (sw < 4 || sh < 12) return null;
  const cropped = cropRect(image, width, height, {
    left: Math.max(0, left + wordLeft - 8),
    right: Math.min(width - 1, left + wordRight + 8),
    top: Math.max(0, y0 + bestTop - 8),
    bottom: Math.min(height - 1, y0 + bestBottom + 8),
  });
  if (!cropped) return null;
  const oriented = cropped.height > cropped.width * 1.15 ? turnPortrait90(sanitizeClaspCrop(cropped), Math.PI / 2) : sanitizeClaspCrop(cropped);
  return fitClaspCanvas(liftEngraving(oriented));
}

function engravedClaspFace(image: CanvasImageSource & { width: number; height: number }) {
  const longest = Math.max(image.width, image.height);
  const fit = Math.min(1, 420 / longest);
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const scratchCtx = scratch.getContext("2d", { willReadFrequently: true });
  if (!scratchCtx) return null;
  scratchCtx.drawImage(image, 0, 0, width, height);
  const data = scratchCtx.getImageData(0, 0, width, height).data;
  const ww = Math.max(28, Math.round(width * 0.135));
  const hh = Math.max(24, Math.round(height * 0.12));
  const xMin = Math.round(width * 0.08);
  const yMin = Math.round(height * 0.05);
  let best: { score: number; x: number; y: number } | null = null;
  for (let y0 = yMin; y0 <= height - hh - yMin; y0 += 4) {
    for (let x0 = xMin; x0 <= width - ww - xMin; x0 += 4) {
      let center = 0;
      let edge = 0;
      let warm = 0;
      let count = 0;
      for (let y = y0; y < y0 + hh; y += 2) {
        for (let x = x0; x < x0 + ww; x += 2) {
          const index = (y * width + x) * 4;
          const red = data[index];
          const blue = data[index + 2];
          const luma = (red + data[index + 1] + blue) / 3;
          count += 1;
          if (red > blue + 14 && red > 125 && luma > 140) warm += 1;
          const mark = red > blue + 10 && luma >= 115 && luma <= 176;
          const fx = (x - x0) / ww;
          const fy = (y - y0) / hh;
          if (fx > 0.25 && fx < 0.75 && fy > 0.18 && fy < 0.82) {
            if (mark) center += 1;
          } else if (mark) edge += 1;
        }
      }
      if (warm < count * 0.65) continue;
      const score = center - edge * 0.4;
      if (!best || score > best.score) best = { score, x: x0, y: y0 };
    }
  }
  if (!best || best.score < 6) return null;
  const found = cropRect(image, width, height, { left: best.x, right: best.x + ww, top: best.y, bottom: best.y + hh });
  if (!found) return null;
  const plate = trimClaspEdges(found);
  const turned = document.createElement("canvas");
  turned.width = plate.height;
  turned.height = plate.width;
  const turn = turned.getContext("2d");
  if (!turn) return null;
  turn.translate(turned.width / 2, turned.height / 2);
  turn.rotate(Math.PI / 2);
  turn.drawImage(plate, -plate.width / 2, -plate.height / 2);
  const canvas = document.createElement("canvas");
  canvas.width = 420;
  canvas.height = 200;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const plateInk = plate.getContext("2d")?.getImageData(Math.floor(plate.width / 2), 6, 1, 1).data;
  const ink = plateInk ?? [206, 185, 134, 255];
  ctx.fillStyle = `rgb(${ink[0]}, ${ink[1]}, ${ink[2]})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min((canvas.width * 0.92) / turned.width, (canvas.height * 0.9) / turned.height);
  const dw = Math.round(turned.width * scale);
  const dh = Math.round(turned.height * scale);
  ctx.drawImage(turned, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const bytes = pixels.data;
  const levels: number[] = [];
  for (let i = 0; i < bytes.length; i += 16) {
    levels.push((bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3);
  }
  levels.sort((a, b) => a - b);
  const plateLuma = levels[Math.floor(levels.length * 0.7)] ?? 190;
  const plateColor = [ink[0], ink[1], ink[2]];
  let minX = canvas.width;
  let minY = canvas.height;
  let maxX = 0;
  let maxY = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    const luma = (bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3;
    if (luma < plateLuma - 36) {
      bytes[i] = plateColor[0];
      bytes[i + 1] = plateColor[1];
      bytes[i + 2] = plateColor[2];
      continue;
    }
    if (luma > plateLuma - 8) continue;
    const deepen = 0.5;
    bytes[i] = Math.round(bytes[i] * (1 - deepen) + 78 * deepen);
    bytes[i + 1] = Math.round(bytes[i + 1] * (1 - deepen) + 60 * deepen);
    bytes[i + 2] = Math.round(bytes[i + 2] * (1 - deepen) + 28 * deepen);
    const x = (i / 4) % canvas.width;
    const y = Math.floor(i / 4 / canvas.width);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const rowCount = new Array<number>(canvas.height).fill(0);
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const index = (y * canvas.width + x) * 4;
      const luma = (bytes[index] + bytes[index + 1] + bytes[index + 2]) / 3;
      if (luma < plateLuma - 20) rowCount[y] += 1;
    }
  }
  let bandStart = minY;
  let bandEnd = maxY;
  let bestSum = -1;
  let runStart = -1;
  let runSum = 0;
  for (let y = 0; y <= canvas.height; y += 1) {
    const hit = y < canvas.height && rowCount[y] > 18;
    if (hit) {
      if (runStart < 0) runStart = y;
      runSum += rowCount[y];
    } else if (runStart >= 0) {
      if (runSum > bestSum) {
        bestSum = runSum;
        bandStart = runStart;
        bandEnd = y - 1;
      }
      runStart = -1;
      runSum = 0;
    }
  }
  minY = bandStart;
  maxY = bandEnd;
  minX = canvas.width;
  maxX = 0;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const index = (y * canvas.width + x) * 4;
      const luma = (bytes[index] + bytes[index + 1] + bytes[index + 2]) / 3;
      if (luma >= plateLuma - 20) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  if (maxX > minX + 20 && maxY > minY + 10) {
    const padX = 10;
    const padY = 8;
    const sx = Math.max(0, minX - padX);
    const sy = Math.max(0, minY - padY);
    const sw = Math.min(canvas.width - sx, maxX - minX + padX * 2);
    const sh = Math.min(canvas.height - sy, maxY - minY + padY * 2);
    const word = document.createElement("canvas");
    word.width = sw;
    word.height = sh;
    word.getContext("2d")?.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    ctx.fillStyle = `rgb(${plateColor[0]}, ${plateColor[1]}, ${plateColor[2]})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const fit = Math.min((canvas.width * 0.78) / sw, (canvas.height * 0.62) / sh);
    const dw2 = Math.round(sw * fit);
    const dh2 = Math.round(sh * fit);
    ctx.drawImage(word, (canvas.width - dw2) / 2, (canvas.height - dh2) / 2, dw2, dh2);
  }
  return canvas;
}

function findClaspPlate(data: Uint8ClampedArray, width: number, height: number) {
  const band = dropBackdrop(withoutCase(data, width, height), width, height);
  const strip = analyzeStripClasp(band, width, height, false, false);
  if (strip?.plate) return strip.plate;
  const box = foregroundBox(band, width, height);
  if (!box) return null;
  const vertical = box.h >= box.w;
  const slices = 48;
  const center: number[] = [];
  const edge: number[] = [];
  for (let i = 0; i < slices; i++) {
    const along = (i + 0.5) / slices;
    const fixed = vertical ? Math.round(box.top + box.h * along) : Math.round(box.left + box.w * along);
    const mids: number[] = [];
    const sides: number[] = [];
    const start = vertical ? box.left : box.top;
    const end = vertical ? box.right : box.bottom;
    const span = Math.max(1, end - start);
    for (let p = start; p <= end; p += 2) {
      const x = vertical ? p : fixed;
      const y = vertical ? fixed : p;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(band, index)) continue;
      const luma = (band[index] + band[index + 1] + band[index + 2]) / 3;
      const across = (p - start) / span;
      if (across > 0.28 && across < 0.72) mids.push(luma);
      else sides.push(luma);
    }
    center.push(medianNum(mids));
    edge.push(medianNum(sides));
  }
  let dark = 0;
  for (const value of center) if (value >= 0 && value < 90) dark += 1;
  if (dark < 4) return quietPlate(band, width, height, box, vertical);
  let best: { start: number; len: number } | null = null;
  let run = 0;
  let runStart = 0;
  for (let i = 0; i <= slices; i++) {
    const plate = i < slices && center[i] > 125 && edge[i] > 110;
    if (plate) {
      if (run === 0) runStart = i;
      run += 1;
    } else if (run > 0) {
      if (run >= 2 && run / slices < 0.34 && (!best || run > best.len)) best = { start: runStart, len: run };
      run = 0;
    }
  }
  if (!best) return quietPlate(band, width, height, box, vertical);
  let a0 = Math.max(0, best.start / slices - 0.015);
  let a1 = Math.min(1, (best.start + best.len) / slices + 0.015);
  if (a1 - a0 > 0.2) {
    const mid = (a0 + a1) / 2;
    a0 = mid - 0.09;
    a1 = mid + 0.09;
  }
  const insetX = box.w * 0.22;
  const insetY = box.h * 0.22;
  if (vertical) {
    return { left: box.left + insetX, right: box.right - insetX, top: box.top + box.h * a0, bottom: box.top + box.h * a1 };
  }
  return { left: box.left + box.w * a0, right: box.left + box.w * a1, top: box.top + insetY, bottom: box.bottom - insetY };
}

function medianNum(values: number[]) {
  if (!values.length) return -1;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function quietPlate(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  box: { left: number; right: number; top: number; bottom: number; w: number; h: number },
  vertical: boolean,
) {
  const slices = 48;
  const seams: number[] = [];
  for (let i = 0; i < slices; i++) {
    const along = (i + 0.5) / slices;
    const fixed = vertical ? Math.round(box.top + box.h * along) : Math.round(box.left + box.w * along);
    const start = vertical ? box.left : box.top;
    const end = vertical ? box.right : box.bottom;
    let jumps = 0;
    let previous = -1;
    for (let p = start; p <= end; p += 2) {
      const x = vertical ? p : fixed;
      const y = vertical ? fixed : p;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      if (previous >= 0 && Math.abs(luma - previous) > 24) jumps += 1;
      previous = luma;
    }
    seams.push(jumps);
  }
  const busy = [...seams].sort((a, b) => a - b);
  const typical = busy[Math.floor(busy.length * 0.6)] ?? 0;
  if (typical < 3) return null;
  let best: { start: number; len: number } | null = null;
  let run = 0;
  let runStart = 0;
  for (let i = 0; i <= slices; i++) {
    const quiet = i < slices && seams[i] <= 1;
    if (quiet) {
      if (run === 0) runStart = i;
      run += 1;
    } else if (run > 0) {
      const mid = (runStart + run / 2) / slices;
      if (run >= 2 && run / slices < 0.32 && mid > 0.12 && mid < 0.88 && (!best || run > best.len)) {
        best = { start: runStart, len: run };
      }
      run = 0;
    }
  }
  if (!best) return null;
  let a0 = Math.max(0, best.start / slices - 0.01);
  let a1 = Math.min(1, (best.start + best.len) / slices + 0.01);
  if (a1 - a0 > 0.2) {
    const mid = (a0 + a1) / 2;
    a0 = mid - 0.08;
    a1 = mid + 0.08;
  }
  const insetX = box.w * 0.2;
  const insetY = box.h * 0.2;
  if (vertical) return { left: box.left + insetX, right: box.right - insetX, top: box.top + box.h * a0, bottom: box.top + box.h * a1 };
  return { left: box.left + box.w * a0, right: box.left + box.w * a1, top: box.top + insetY, bottom: box.bottom - insetY };
}

function turnCanvas(source: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return source;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

function turnPortrait90(source: HTMLCanvasElement, angle = Math.PI / 2) {
  const canvas = document.createElement("canvas");
  canvas.width = source.height;
  canvas.height = source.width;
  const ctx = canvas.getContext("2d");
  if (!ctx) return source;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(angle);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

function sanitizeClaspCrop(plate: HTMLCanvasElement) {
  const ctx = plate.getContext("2d", { willReadFrequently: true });
  if (!ctx) return plate;
  const img = ctx.getImageData(0, 0, plate.width, plate.height);
  const d = img.data;
  const isBad = (idx: number) => {
    if (d[idx + 3] < 210) return true;
    const r = d[idx];
    const g = d[idx + 1];
    const b = d[idx + 2];
    const luma = (r + g + b) / 3;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    return (luma > 246 && spread < 18) || luma < 24;
  };
  const colBad = (x: number) => {
    let bad = 0;
    for (let y = 0; y < plate.height; y += 1) if (isBad((y * plate.width + x) * 4)) bad += 1;
    return bad / Math.max(1, plate.height);
  };
  const rowBad = (y: number) => {
    let bad = 0;
    for (let x = 0; x < plate.width; x += 1) if (isBad((y * plate.width + x) * 4)) bad += 1;
    return bad / Math.max(1, plate.width);
  };
  let left = 0;
  let right = plate.width - 1;
  let top = 0;
  let bottom = plate.height - 1;
  const maxTrimX = Math.floor(plate.width * 0.25);
  const maxTrimY = Math.floor(plate.height * 0.25);
  while (left < maxTrimX && colBad(left) > 0.1) left += 1;
  while (right > plate.width - 1 - maxTrimX && colBad(right) > 0.1) right -= 1;
  while (top < maxTrimY && rowBad(top) > 0.1) top += 1;
  while (bottom > plate.height - 1 - maxTrimY && rowBad(bottom) > 0.1) bottom -= 1;
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let y = Math.floor(plate.height * 0.2); y <= Math.ceil(plate.height * 0.8); y += 2) {
    for (let x = Math.floor(plate.width * 0.2); x <= Math.ceil(plate.width * 0.8); x += 2) {
      if (x < 0 || y < 0 || x >= plate.width || y >= plate.height) continue;
      const idx = (y * plate.width + x) * 4;
      if (isBad(idx)) continue;
      const l = (d[idx] + d[idx + 1] + d[idx + 2]) / 3;
      if (l < 38 || l > 240) continue;
      rs.push(d[idx]);
      gs.push(d[idx + 1]);
      bs.push(d[idx + 2]);
    }
  }
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const pr = rs[Math.floor(rs.length * 0.55)] ?? 195;
  const pg = gs[Math.floor(gs.length * 0.55)] ?? 198;
  const pb = bs[Math.floor(bs.length * 0.55)] ?? 202;
  for (let i = 0; i < d.length; i += 4) {
    if (!isBad(i)) continue;
    d[i] = pr;
    d[i + 1] = pg;
    d[i + 2] = pb;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  if (right - left + 1 < 16 || bottom - top + 1 < 12) return plate;
  if (left === 0 && right === plate.width - 1 && top === 0 && bottom === plate.height - 1) return plate;
  const cut = document.createElement("canvas");
  cut.width = right - left + 1;
  cut.height = bottom - top + 1;
  cut.getContext("2d")?.drawImage(plate, left, top, cut.width, cut.height, 0, 0, cut.width, cut.height);
  return cut;
}

/** Converts a clean clasp plate crop into a feathered transparent etched-metal decal so it integrates with 3D lighting. */
function etchClaspDecal(plate: HTMLCanvasElement, claspColor: string, _clasp: ClaspKind) {
  const ctx = plate.getContext("2d", { willReadFrequently: true });
  if (!ctx) return plate;
  const out = document.createElement("canvas");
  out.width = plate.width;
  out.height = plate.height;
  const oCtx = out.getContext("2d", { willReadFrequently: true });
  if (!oCtx) return plate;
  const img = ctx.getImageData(0, 0, plate.width, plate.height);
  const src = img.data;
  const dst = oCtx.createImageData(plate.width, plate.height);
  const outBytes = dst.data;
  const rowPlate = new Float64Array(plate.height);
  const rowSpread = new Float64Array(plate.height);
  for (let y = 0; y < plate.height; y += 1) {
    const vals: number[] = [];
    for (let x = 0; x < plate.width; x += 2) {
      const idx = (y * plate.width + x) * 4;
      if (src[idx + 3] < 200) continue;
      vals.push((src[idx] + src[idx + 1] + src[idx + 2]) / 3);
    }
    vals.sort((a, b) => a - b);
    rowPlate[y] = vals.length ? (vals[Math.floor(vals.length * 0.68)] ?? 180) : 180;
    rowSpread[y] = vals.length ? (vals[vals.length - 1] - vals[0]) : 0;
  }
  const activeRows = rowPlate.filter((_, y) => rowSpread[y] >= 6);
  const sortedRows = Array.from(activeRows.length ? activeRows : rowPlate).sort((a, b) => a - b);
  const medRow = sortedRows[Math.floor(sortedRows.length * 0.5)] ?? 180;
  const colPlate = new Float64Array(plate.width);
  const colSpread = new Float64Array(plate.width);
  for (let x = 0; x < plate.width; x += 1) {
    const vals: number[] = [];
    for (let y = 0; y < plate.height; y += 2) {
      if (rowSpread[y] < 6) continue;
      const idx = (y * plate.width + x) * 4;
      if (src[idx + 3] < 200) continue;
      vals.push((src[idx] + src[idx + 1] + src[idx + 2]) / 3);
    }
    vals.sort((a, b) => a - b);
    colPlate[x] = vals.length ? (vals[Math.floor(vals.length * 0.68)] ?? medRow) : medRow;
    colSpread[x] = vals.length ? (vals[vals.length - 1] - vals[0]) : 0;
  }
  const c = rgb(claspColor) ?? [180, 184, 190];
  const cLuma = (c[0] + c[1] + c[2]) / 3;
  const inkR = Math.max(8, Math.round(c[0] * 0.22 + 8));
  const inkG = Math.max(8, Math.round(c[1] * 0.22 + 9));
  const inkB = Math.max(10, Math.round(c[2] * 0.22 + 11));
  const hiR = Math.min(255, Math.round(c[0] * 1.25 + 28));
  const hiG = Math.min(255, Math.round(c[1] * 1.25 + 28));
  const hiB = Math.min(255, Math.round(c[2] * 1.25 + 28));
  const hiGate = cLuma < 140 ? 22 : 12;
  const hiCap = cLuma < 140 ? 95 : 170;
  const marginX = Math.max(2, plate.width * 0.08);
  const marginY = Math.max(2, plate.height * 0.08);
  for (let y = 0; y < plate.height; y += 1) {
    if (rowSpread[y] < 6) {
      for (let x = 0; x < plate.width; x += 1) outBytes[(y * plate.width + x) * 4 + 3] = 0;
      continue;
    }
    let refSum = 0;
    let refCount = 0;
    for (let dy = -2; dy <= 2; dy += 1) {
      const ny = Math.min(plate.height - 1, Math.max(0, y + dy));
      if (rowSpread[ny] < 6) continue;
      refSum += rowPlate[ny];
      refCount += 1;
    }
    const rowRef = refSum / Math.max(1, refCount);
    const fy = Math.min(1, y / marginY, (plate.height - 1 - y) / marginY);
    for (let x = 0; x < plate.width; x += 1) {
      const fx = Math.min(1, x / marginX, (plate.width - 1 - x) / marginX);
      const edge = Math.max(0, Math.min(1, Math.min(fx, fy)));
      const idx = (y * plate.width + x) * 4;
      if (src[idx + 3] < 200 || edge <= 0.01 || colSpread[x] < 6) {
        outBytes[idx + 3] = 0;
        continue;
      }
      let cSum = 0;
      let cCnt = 0;
      for (let dx = -3; dx <= 3; dx += 1) {
        const nx = Math.min(plate.width - 1, Math.max(0, x + dx));
        cSum += colPlate[nx];
        cCnt += 1;
      }
      const colBias = Math.max(-32, Math.min(32, cSum / Math.max(1, cCnt) - medRow));
      const localPlate = rowRef + colBias;
      const luma = (src[idx] + src[idx + 1] + src[idx + 2]) / 3;
      const dark = localPlate - luma;
      const bright = luma - localPlate;
      if (dark >= 7) {
        const a = Math.min(242, Math.round(((dark - 5) / 24) * 242 * edge));
        outBytes[idx] = inkR;
        outBytes[idx + 1] = inkG;
        outBytes[idx + 2] = inkB;
        outBytes[idx + 3] = a;
      } else if (bright >= hiGate) {
        const a = Math.min(hiCap, Math.round(((bright - (hiGate - 2)) / 34) * hiCap * edge));
        outBytes[idx] = hiR;
        outBytes[idx + 1] = hiG;
        outBytes[idx + 2] = hiB;
        outBytes[idx + 3] = a;
      } else {
        outBytes[idx + 3] = 0;
      }
    }
  }
  oCtx.putImageData(dst, 0, 0);
  return out;
}

function fitClaspCanvas(source: HTMLCanvasElement) {
  const padY = Math.round(source.height * 0.22);
  const outH = source.height + padY * 2;
  const outW = Math.max(source.width + 24, Math.round(outH * 2.05));
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return source;
  const sCtx = source.getContext("2d", { willReadFrequently: true });
  let bg = "#cfd3d9";
  if (sCtx) {
    const px = sCtx.getImageData(0, 0, source.width, source.height).data;
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    for (let i = 0; i < px.length; i += 16) {
      rs.push(px[i]);
      gs.push(px[i + 1]);
      bs.push(px[i + 2]);
    }
    rs.sort((a, b) => a - b);
    gs.sort((a, b) => a - b);
    bs.sort((a, b) => a - b);
    const k = Math.floor(rs.length * 0.55);
    bg = `rgb(${rs[k] ?? 206}, ${gs[k] ?? 208}, ${bs[k] ?? 212})`;
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(source, (outW - source.width) / 2, (outH - source.height) / 2);
  return canvas;
}

/**
 * Angled product shot: the caseback is a bright ellipse beside the bracelet.
 * A round crop of the highlight cuts the word off to one side. Stretch the plate
 * onto the disc and keep the bracelet outside it. Flat casebacks stay on the old crop.
 */
function perspectiveCaseback(data: Uint8ClampedArray, width: number, height: number): CircleRead | null {
  const plate = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (red > blue + 18 && luma > 110) continue;
      if (luma >= 190 && luma <= 252 && spread < 26) plate[y * width + x] = 1;
    }
  }
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  let best: number[] = [];
  let bestScore = 0;
  for (let start = 0; start < plate.length; start += 1) {
    if (!plate[start] || seen[start]) continue;
    const cells: number[] = [];
    let touch = false;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const cell = stack.pop() as number;
      cells.push(cell);
      const x = cell % width;
      const y = (cell - x) / width;
      if (x < 3 || y < 3 || x > width - 4 || y > height - 4) touch = true;
      for (const next of [cell - 1, cell + 1, cell - width, cell + width]) {
        if (next < 0 || next >= plate.length || seen[next] || !plate[next]) continue;
        if (Math.abs((next % width) - x) > 1) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (touch || cells.length < 400) continue;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    for (const cell of cells) {
      const x = cell % width;
      const y = (cell - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const boxW = maxX - minX;
    const boxH = maxY - minY;
    if (boxW < 24 || boxH < 24 || boxW > width * 0.72) continue;
    const aspect = Math.max(boxW, boxH) / Math.min(boxW, boxH);
    if (aspect < 1.22 || aspect > 2.05) continue;
    const score = cells.length / aspect;
    if (score > bestScore) {
      bestScore = score;
      best = cells;
    }
  }
  if (!best.length) return null;
  let sx = 0;
  let sy = 0;
  for (const cell of best) {
    sx += cell % width;
    sy += (cell - (cell % width)) / width;
  }
  let cx = sx / best.length;
  let cy = sy / best.length;
  const edge = (dx: number, dy: number) => {
    let last = 0;
    let dark = 0;
    const limit = Math.min(width, height) * 0.46;
    for (let distance = 4; distance < limit; distance += 1) {
      const x = Math.round(cx + dx * distance);
      const y = Math.round(cy + dy * distance);
      if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) break;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) break;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      if (red > blue + 16 && luma > 100 && distance > 10) break;
      if (luma < 170) {
        dark += 1;
        if (dark > 2) break;
      } else {
        dark = 0;
        last = distance;
      }
    }
    return last;
  };
  const right = edge(1, 0);
  const left = edge(-1, 0);
  const down = edge(0, 1);
  const up = edge(0, -1);
  let rx = (right + left) / 2;
  let ry = (down + up) / 2;
  cx += (right - left) / 2;
  cy += (down - up) / 2;
  if (rx < 16 || ry < 16) return null;
  let minInkX = width;
  let maxInkX = 0;
  let minInkY = height;
  let maxInkY = 0;
  let ink = 0;
  const y0 = Math.round(cy - ry * 0.22);
  const y1 = Math.round(cy + ry * 0.22);
  const x0 = Math.round(cx - rx * 0.9);
  const x1 = Math.round(cx + rx * 0.9);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma <= 110 || luma >= 205 || spread >= 42) continue;
      ink += 1;
      if (x < minInkX) minInkX = x;
      if (x > maxInkX) maxInkX = x;
      if (y < minInkY) minInkY = y;
      if (y > maxInkY) maxInkY = y;
    }
  }
  const wordW = maxInkX - minInkX;
  const wordH = Math.max(1, maxInkY - minInkY);
  if (ink < 40 || wordW < rx * 0.96 || wordW < wordH * 1.45) return null;
  return { kind: "round", cx, cy, radius: rx * 1.05, ry: ry * 1.05 };
}

function engravedCaseback(image: CanvasImageSource & { width: number; height: number }) {
  const read = sampleImage(image);
  const { data, width, height } = read;
  const isSteel = (x: number, y: number) => {
    if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) return false;
    const index = (y * width + x) * 4;
    if (isSheet(data, index)) return false;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const tone = (red + green + blue) / 3;
    const span = Math.max(red, green, blue) - Math.min(red, green, blue);
    return tone >= 140 && tone <= 247 && span < 36 && Math.abs(red - blue) < 26;
  };
  const ringScore = (x: number, y: number, ring: number) => {
    let steelCount = 0;
    let samples = 0;
    for (let step = 0; step < 24; step += 1) {
      const angle = (step / 24) * Math.PI * 2;
      const px = Math.round(x + Math.cos(angle) * ring);
      const py = Math.round(y + Math.sin(angle) * ring);
      if (px < 1 || py < 1 || px >= width - 1 || py >= height - 1) continue;
      samples += 1;
      if (isSteel(px, py)) steelCount += 1;
    }
    return samples > 8 ? steelCount / samples : 0;
  };
  const stride = Math.max(3, Math.round(Math.min(width, height) / 40));
  let bestScore = 0;
  let ox = width / 2;
  let oy = height / 2;
  for (let y = stride * 2; y < height - stride * 2; y += stride) {
    for (let x = stride * 2; x < width - stride * 2; x += stride) {
      const score = ringScore(x, y, Math.round(width * 0.08)) + ringScore(x, y, Math.round(width * 0.12));
      if (score > bestScore) {
        bestScore = score;
        ox = x;
        oy = y;
      }
    }
  }
  if (bestScore < 1.4) return null;
  let disc = 10;
  for (let ring = 12; ring < Math.min(width, height) * 0.42; ring += 2) {
    const score = ringScore(ox, oy, ring);
    if (score >= 0.62) disc = ring;
    else if (ring > disc + 8) break;
  }
  let ink = 0;
  for (let y = Math.floor(oy - disc * 0.7); y <= oy + disc * 0.7; y += 2) {
    for (let x = Math.floor(ox - disc * 0.7); x <= ox + disc * 0.7; x += 2) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      if ((x - ox) ** 2 + (y - oy) ** 2 > disc * disc * 0.49) continue;
      const index = (y * width + x) * 4;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      const spread = Math.max(data[index], data[index + 1], data[index + 2]) - Math.min(data[index], data[index + 1], data[index + 2]);
      if (luma > 50 && luma < 185 && spread < 48) ink += 1;
    }
  }
  if (ink < 14 || disc < 12) return null;
  const cropR = Math.min(Math.min(width, height) * 0.46, disc * 1.1);
  return cropCircle(image, width, height, { kind: "round", cx: ox, cy: oy, radius: cropR, ry: cropR }, 1, undefined, 1.03);
}

/** Round steel caseback plate from a back photo. Prefer the engraved disc, not a partial silver blob. */
function pickRoundCasebackPhoto(
  back: CanvasImageSource & { width: number; height: number },
  read: { data: Uint8ClampedArray; width: number; height: number },
  circle: CircleRead,
  warmCase: boolean,
) {
  const marked = engravedCaseback(back);
  if (marked && !isHollowCrop(marked)) return marked;
  if (circle.radius <= 8) return marked;
  if (warmCase) {
    const silver = enclosedSilverDisc(read.data, read.width, read.height);
    const innerDisc =
      silver && silver.radius > circle.radius * 0.28 && silver.radius < circle.radius * 0.96
        ? { ...silver, radius: silver.radius * 1.05, ry: silver.ry * 1.05 }
        : null;
    const full = cropCircle(
      back,
      read.width,
      read.height,
      innerDisc ?? circle,
      innerDisc ? 1 : CASE_SIDE.casebackInset,
      undefined,
      innerDisc ? 1.04 : 1,
    );
    if (full && !isHollowCrop(full)) return full;
  }
  const steel = metalDisc(read.data, read.width, read.height);
  if (steel && steel.radius > 8) {
    const onlyDisc = cropCircle(back, read.width, read.height, steel, CASE_SIDE.casebackDisc, undefined, 1.02);
    if (onlyDisc && !isHollowCrop(onlyDisc)) return onlyDisc;
  }
  return marked && !isHollowCrop(marked) ? marked : null;
}

function cropRect(
  image: CanvasImageSource & { width: number; height: number },
  sampleWidth: number,
  sampleHeight: number,
  rect: { left: number; right: number; top: number; bottom: number },
) {
  const scaleX = image.width / sampleWidth;
  const scaleY = image.height / sampleHeight;
  const sx = rect.left * scaleX;
  const sy = rect.top * scaleY;
  const sw = Math.max(1, (rect.right - rect.left) * scaleX);
  const sh = Math.max(1, (rect.bottom - rect.top) * scaleY);
  if (sw < 8 || sh < 8) return null;
  const canvas = document.createElement("canvas");
  canvas.width = 360;
  canvas.height = Math.max(48, Math.round(360 * (sh / sw)));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function pickSteel(samples: number[][]) {
  const steel = samples.filter((sample) => {
    const spread = Math.max(sample[0], sample[1], sample[2]) - Math.min(sample[0], sample[1], sample[2]);
    const luma = (sample[0] + sample[1] + sample[2]) / 3;
    return spread < 26 && luma >= 110 && luma <= 186;
  });
  if (steel.length < 8) return null;
  return pickRange(steel, 0.4, 0.72);
}

function pickHex(samples: number[][]) {
  const body = samples.filter((sample) => {
    const luma = (sample[0] + sample[1] + sample[2]) / 3;
    return sample[0] > sample[2] + 28 && sample[0] > 140 && luma >= 125 && luma <= 188;
  });
  if (body.length >= 8) return pickRange(body, 0.3, 0.65);
  return pickRange(samples, 0.4, 0.72);
}

function pickRange(samples: number[][], from: number, to: number) {
  if (samples.length < 8) return null;
  const ranked = samples
    .map((sample) => ({ sample, luma: (sample[0] + sample[1] + sample[2]) / 3 }))
    .sort((a, b) => a.luma - b.luma);
  const start = Math.floor(ranked.length * from);
  const end = Math.max(start + 1, Math.floor(ranked.length * to));
  let red = 0;
  let green = 0;
  let blue = 0;
  const chosen = ranked.slice(start, end);
  for (const item of chosen) {
    red += item.sample[0];
    green += item.sample[1];
    blue += item.sample[2];
  }
  const hex = (value: number) => Math.round(value / chosen.length).toString(16).padStart(2, "0");
  return `#${hex(red)}${hex(green)}${hex(blue)}`;
}

function keepPixel(data: Uint8ClampedArray, index: number) {
  if (isSheet(data, index)) return false;
  const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
  return luma > 28 && luma < 230;
}

function shellPixels(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const samples: number[][] = [];
  const reach = Math.min(circle.radius, circle.ry);
  for (let step = 0; step < 72; step++) {
    const angle = (step / 72) * Math.PI * 2;
    if (Math.abs(Math.sin(angle)) > 0.55) continue;
    for (const frac of [0.93, 0.97, 1.0, 1.04]) {
      const x = Math.round(circle.cx + Math.cos(angle) * reach * frac);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * frac);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma < 130 || luma > 230 || spread > 28) continue;
      samples.push([red, green, blue]);
    }
  }
  return samples;
}

function ringPixels(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const samples: number[][] = [];
  const reach = Math.min(circle.radius, circle.ry);
  for (let step = 0; step < 80; step++) {
    const angle = (step / 80) * Math.PI * 2;
    if (Math.abs(Math.sin(angle)) > 0.62) continue;
    for (const frac of [0.84, 0.9, 0.96]) {
      const x = Math.round(circle.cx + Math.cos(angle) * reach * frac);
      const y = Math.round(circle.cy + Math.sin(angle) * circle.ry * frac);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (!keepPixel(data, index)) continue;
      samples.push([data[index], data[index + 1], data[index + 2]]);
    }
  }
  return samples;
}

function readCrownFlips(image: CanvasImageSource & { width: number; height: number }) {
  const read = sampleImage(image);
  const data = dropBackdrop(read.data, read.width, read.height);
  const circle = settleFace(data, read.width, read.height, caseCircle(data, read.width, read.height));
  if (circle.radius < 8 || circle.kind === "square" || circle.kind === "oval") return -1;
  const { width, height } = read;
  const ground = cornerLuma(data, width, height);
  const y0 = Math.round(circle.cy - circle.radius * 0.13);
  const y1 = Math.round(circle.cy + circle.radius * 0.13);
  let tipX = -1;
  for (let y = y0; y <= y1; y += 1) {
    if (y < 0 || y >= height) continue;
    for (let x = width - 2; x >= Math.round(circle.cx + circle.radius * 0.82); x -= 1) {
      const index = (y * width + x) * 4;
      if (!crownPixel(data, index, ground)) continue;
      if (x > tipX) tipX = x;
      break;
    }
  }
  const reach = (tipX - circle.cx) / circle.radius;
  if (tipX < 0 || reach < 1.01 || reach > 1.5) return -1;
  let best = 0;
  for (const inset of [0.03, 0.06, 0.09]) {
    const x = Math.round(tipX - circle.radius * inset);
    let previous = 0;
    let flips = 0;
    let run = 0;
    let longest = 0;
    for (let y = y0; y <= y1; y += 1) {
      if (y < 0 || y >= height || x < 0 || x >= width) continue;
      const index = (y * width + x) * 4;
      if (!crownPixel(data, index, ground)) {
        longest = Math.max(longest, run);
        run = 0;
        previous = 0;
        continue;
      }
      run += 1;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      if (previous && Math.abs(luma - previous) > 16) flips += 1;
      previous = luma;
    }
    longest = Math.max(longest, run);
    const span = longest / circle.radius;
    if (span >= 0.04 && span <= 0.28) best = Math.max(best, flips);
  }
  return best;
}

function crownPixel(data: Uint8ClampedArray, index: number, ground: number) {
  if (isSheet(data, index)) return false;
  const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
  return Math.abs(luma - ground) > 26;
}

function cornerLuma(data: Uint8ClampedArray, width: number, height: number) {
  const spots = [
    [2, 2],
    [width - 3, 2],
    [2, height - 3],
    [width - 3, height - 3],
  ];
  const values: number[] = [];
  for (const [x, y] of spots) {
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const index = (y * width + x) * 4;
    if (data[index + 3] < 128) {
      values.push(255);
      continue;
    }
    values.push((data[index] + data[index + 1] + data[index + 2]) / 3);
  }
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] ?? 250;
}

function hasCleanBackdrop(data: Uint8ClampedArray, width: number, height: number) {
  const spots = [
    [2, 2],
    [width - 3, 2],
    [2, height - 3],
    [width - 3, height - 3],
  ];
  let transparent = 0;
  for (const [x, y] of spots) {
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const index = (y * width + x) * 4;
    if (data[index + 3] < 128) transparent += 1;
  }
  const corner = cornerLuma(data, width, height);
  return transparent >= 3 || corner >= 232 || corner <= 28;
}

function crownPixels(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const samples: number[][] = [];
  const cx = circle.cx + circle.radius * 1.06;
  const cy = circle.cy;
  const reach = Math.max(4, circle.radius * 0.12);
  for (let y = Math.floor(cy - reach); y <= cy + reach; y += 1) {
    for (let x = Math.floor(cx - reach); x <= cx + reach; x += 1) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const dx = x - circle.cx;
      const dy = y - circle.cy;
      if (dx * dx + dy * dy < circle.radius * circle.radius * 0.9) continue;
      const index = (y * width + x) * 4;
      if (!keepPixel(data, index)) continue;
      samples.push([data[index], data[index + 1], data[index + 2]]);
    }
  }
  return samples;
}

function cropTones(data: Uint8ClampedArray, width: number, height: number) {
  const outer: number[][] = [];
  const center: number[][] = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      if (luma <= 6 || luma >= 236) continue;
      const sample = [data[index], data[index + 1], data[index + 2]];
      const across = x / Math.max(1, width);
      if (across < 0.16 || across > 0.84) outer.push(sample);
      else if (across > 0.3 && across < 0.7) center.push(sample);
    }
  }
  return { outer, center };
}

function bandPixels(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  const outer: number[][] = [];
  const center: number[][] = [];
  const top = Math.round(circle.cy + circle.ry * 1.08);
  const bottom = Math.min(height - 1, Math.round(circle.cy + circle.ry * 1.7));
  const left = Math.round(circle.cx - circle.radius * 0.7);
  const right = Math.round(circle.cx + circle.radius * 0.7);
  for (let y = top; y <= bottom; y += 2) {
    for (let x = left; x <= right; x += 2) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
      if (luma <= 6 || luma >= 236) continue;
      const sample = [data[index], data[index + 1], data[index + 2]];
      const across = (x - left) / Math.max(1, right - left);
      if (across < 0.16 || across > 0.84) outer.push(sample);
      else if (across > 0.28 && across < 0.72) center.push(sample);
    }
  }
  return { outer, center };
}

function bodyPixels(data: Uint8ClampedArray, width: number, height: number) {
  const samples: number[][] = [];
  for (let y = 0; y < height; y += 3) {
    for (let x = 0; x < width; x += 3) {
      const index = (y * width + x) * 4;
      if (!keepPixel(data, index) || isLeatherPixel(data[index], data[index + 1], data[index + 2])) continue;
      samples.push([data[index], data[index + 1], data[index + 2]]);
    }
  }
  return samples;
}

function linkFace(data: Uint8ClampedArray, index: number) {
  if (isSheet(data, index)) return false;
  const luma = (data[index] + data[index + 1] + data[index + 2]) / 3;
  return luma >= 16 && luma <= 236;
}

function darkCeramic(samples: number[][]) {
  const dark = samples.filter((sample) => {
    const luma = (sample[0] + sample[1] + sample[2]) / 3;
    const spread = Math.max(sample[0], sample[1], sample[2]) - Math.min(sample[0], sample[1], sample[2]);
    return luma >= 12 && luma < 85 && spread < 42;
  });
  if (dark.length < 12 || dark.length < samples.length * 0.45) return null;
  return pickRange(dark, 0.3, 0.7);
}

function withoutCase(data: Uint8ClampedArray, width: number, height: number) {
  const circle = caseCircle(data, width, height);
  if (circle.kind !== "round" || circle.radius < Math.min(width, height) * 0.16) return data;
  const limit = circle.radius * 0.9;
  const limit2 = limit * limit;
  let outside = 0;
  for (let y = 0; y < height; y += 3) {
    for (let x = 0; x < width; x += 3) {
      const dx = x - circle.cx;
      const dy = y - circle.cy;
      if (dx * dx + dy * dy >= limit2 && !isSheet(data, (y * width + x) * 4)) outside += 1;
    }
  }
  if (outside < 30) return data;
  const copy = new Uint8ClampedArray(data);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - circle.cx;
      const dy = y - circle.cy;
      if (dx * dx + dy * dy < limit2) copy[(y * width + x) * 4 + 3] = 0;
    }
  }
  return copy;
}

function stripPixels(data: Uint8ClampedArray, width: number, height: number) {
  const box = foregroundBox(data, width, height);
  const outer: number[][] = [];
  const center: number[][] = [];
  const clasp: number[][] = [];
  if (!box) return { outer, center, clasp };
  const vertical = box.h >= box.w;
  for (let y = box.top; y <= box.bottom; y += 2) {
    for (let x = box.left; x <= box.right; x += 2) {
      const index = (y * width + x) * 4;
      if (!linkFace(data, index)) continue;
      const along = vertical ? (y - box.top) / box.h : (x - box.left) / box.w;
      const across = vertical ? (x - box.left) / box.w : (y - box.top) / box.h;
      const sample = [data[index], data[index + 1], data[index + 2]];
      if (along > 0.4 && along < 0.6 && across > 0.18 && across < 0.82) {
        clasp.push(sample);
        continue;
      }
      if (along < 0.08 || along > 0.92) continue;
      if (across > 0.36 && across < 0.64) center.push(sample);
      else if (across < 0.32 || across > 0.68) outer.push(sample);
    }
  }
  return { outer, center, clasp };
}

function foregroundBox(data: Uint8ClampedArray, width: number, height: number) {
  let left = width;
  let right = 0;
  let top = height;
  let bottom = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (isSheet(data, (y * width + x) * 4)) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right <= left || bottom <= top) return null;
  return { left, right, top, bottom, w: right - left, h: bottom - top };
}

/** A dial photo has a dark or coloured face inside a lighter case. A case back is metal across the middle. */
/** A smooth light face in the middle of the head. Mesh beside it is the band, not a reason to drop the dial. */
function solidDialDisk(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  if (circle.radius < 12) return false;
  let light = 0;
  let seen = 0;
  const step = 3;
  const y0 = Math.max(0, Math.round(circle.cy - circle.ry * 0.42));
  const y1 = Math.min(height - 1, Math.round(circle.cy + circle.ry * 0.42));
  const x0 = Math.max(0, Math.round(circle.cx - circle.radius * 0.42));
  const x1 = Math.min(width - 1, Math.round(circle.cx + circle.radius * 0.42));
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      const dx = (x - circle.cx) / circle.radius;
      const dy = (y - circle.cy) / Math.max(1, circle.ry);
      if (dx * dx + dy * dy > 0.16) continue;
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      seen += 1;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luma > 145 && spread < 70) light += 1;
    }
  }
  return seen > 24 && light / seen > 0.62;
}

function showsWatchFace(data: Uint8ClampedArray, width: number, height: number) {
  const box = foregroundBox(data, width, height);
  if (!box || box.w < 16 || box.h < 16) return false;
  const cx0 = box.left + box.w * 0.28;
  const cx1 = box.right - box.w * 0.28;
  const cy0 = box.top + box.h * 0.28;
  const cy1 = box.bottom - box.h * 0.28;
  let centerLuma = 0;
  let centerN = 0;
  let centerSheet = 0;
  let centerTotal = 0;
  let colored = 0;
  let bright = 0;
  let ringLuma = 0;
  let ringN = 0;
  for (let y = box.top; y <= box.bottom; y += 3) {
    for (let x = box.left; x <= box.right; x += 3) {
      const index = (y * width + x) * 4;
      const inside = x > cx0 && x < cx1 && y > cy0 && y < cy1;
      if (inside) centerTotal += 1;
      if (isSheet(data, index)) {
        if (inside) centerSheet += 1;
        continue;
      }
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const luma = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (inside) {
        centerLuma += luma;
        centerN += 1;
        if (spread > 32 && luma < 170) colored += 1;
        if (luma > 168) bright += 1;
      } else {
        ringLuma += luma;
        ringN += 1;
      }
    }
  }
  if (centerN < 16) return false;
  // A closed back-loop photo has an empty sheet hole in the middle of its loop, not a solid watch dial.
  if (centerSheet / Math.max(1, centerTotal) > 0.2) return false;
  const center = centerLuma / centerN;
  const ring = ringN > 8 ? ringLuma / ringN : center;
  if (bright / centerN > 0.45 && ring > 95) return false;
  if (center < ring - 32 && center < 95) return true;
  if (colored / centerN > 0.38 && center < 165) return true;
  if (center < 55 && bright / centerN > 0.08) return true;
  return false;
}

/**
 * Detect a common bad front upload: a bracelet or clasp occupies the circular
 * crop, so the old circle detector happily pasted its links over the dial.
 * Watch markers/hands make only a few local edges; link rows make a repeated
 * full-width seam pattern through the centre of the face.
 */
function hasRepeatedBandSeams(data: Uint8ClampedArray, width: number, height: number, circle: CircleRead) {
  if (circle.radius < 18) return false;
  const rowMeans: { y: number; mean: number }[] = [];
  const x0 = Math.max(0, Math.round(circle.cx - circle.radius * 0.52));
  const x1 = Math.min(width - 1, Math.round(circle.cx + circle.radius * 0.52));
  const y0 = Math.max(0, Math.round(circle.cy - circle.ry * 0.76));
  const y1 = Math.min(height - 1, Math.round(circle.cy + circle.ry * 0.76));
  for (let y = y0; y <= y1; y += 2) {
    let sum = 0;
    let count = 0;
    for (let x = x0; x <= x1; x += 3) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128 || isSheet(data, i)) continue;
      sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
      count += 1;
    }
    if (count > 8) rowMeans.push({ y, mean: sum / count });
  }
  const seams: number[] = [];
  for (let i = 2; i < rowMeans.length - 2; i += 1) {
    const before = (rowMeans[i - 2].mean + rowMeans[i - 1].mean) / 2;
    const after = (rowMeans[i + 1].mean + rowMeans[i + 2].mean) / 2;
    if (Math.abs(after - before) >= 22) seams.push(rowMeans[i].y);
  }
  const grouped: number[] = [];
  for (const y of seams) {
    if (!grouped.length || y - grouped[grouped.length - 1] > circle.ry * 0.07) grouped.push(y);
  }
  if (grouped.length < 4) return false;
  const gaps = grouped.slice(1).map((y, i) => y - grouped[i]);
  const median = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0;
  if (median < circle.ry * 0.045 || median > circle.ry * 0.42) return false;
  const regular = gaps.filter((gap) => gap >= median * 0.55 && gap <= median * 1.65).length;
  return regular >= Math.max(2, Math.ceil(gaps.length * 0.55));
}

/** The case back is the wide middle of the photo. Bracelet tails above and below stay out of the print. */
function caseBackRect(data: Uint8ClampedArray, width: number, height: number): ClaspRect | null {
  const box = foregroundBox(data, width, height);
  if (!box) return null;
  let maxSpan = 0;
  const rows: { y: number; left: number; right: number; span: number }[] = [];
  for (let y = box.top; y <= box.bottom; y += 2) {
    let left = -1;
    let right = -1;
    for (let x = box.left; x <= box.right; x += 2) {
      if (isSheet(data, (y * width + x) * 4)) continue;
      if (left < 0) left = x;
      right = x;
    }
    const span = left < 0 ? 0 : right - left;
    if (span > maxSpan) maxSpan = span;
    rows.push({ y, left, right, span });
  }
  const wide = rows.filter((row) => row.span > maxSpan * 0.86 && row.left >= 0);
  if (!wide.length || maxSpan < 12) return null;
  let top = wide[0].y;
  let bottom = wide[wide.length - 1].y;
  let left = width;
  let right = 0;
  for (const row of wide) {
    if (row.left < left) left = row.left;
    if (row.right > right) right = row.right;
  }
  const span = right - left;
  const tall = bottom - top;
  if (tall > span * 1.35) {
    const mid = (top + bottom) / 2;
    const caseH = span * 1.05;
    top = mid - caseH / 2;
    bottom = mid + caseH / 2;
  }
  const padX = span * 0.04;
  const padY = (bottom - top) * 0.04;
  return { left: left + padX, right: right - padX, top: top + padY, bottom: bottom - padY };
}

function sampleRectMetal(data: Uint8ClampedArray, width: number, height: number, rect: ClaspRect) {
  const samples: number[][] = [];
  for (let y = Math.max(0, Math.round(rect.top)); y <= Math.min(height - 1, Math.round(rect.bottom)); y += 2) {
    for (let x = Math.max(0, Math.round(rect.left)); x <= Math.min(width - 1, Math.round(rect.right)); x += 2) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      if (isLeatherPixel(r, g, b)) continue;
      const luma = (r + g + b) / 3;
      if (luma < 45 || luma > 238) continue;
      samples.push([r, g, b]);
    }
  }
  return pickTint(samples) ?? brightSteel(samples) ?? exactTone(samples) ?? pickFace(samples);
}

function rowHollowSpan(data: Uint8ClampedArray, width: number, y: number, left: number, right: number) {
  let rowL = -1;
  let rowR = -1;
  for (let x = left; x <= right; x++) {
    if (isSheet(data, (y * width + x) * 4)) continue;
    if (rowL < 0) rowL = x;
    rowR = x;
  }
  if (rowL < 0 || rowR - rowL < 12) return { rowL, rowR, gap: 0, gapL: -1, gapR: -1 };
  let bestGap = 0;
  let gapL = -1;
  let gapR = -1;
  let runStart = -1;
  for (let x = rowL; x <= rowR; x++) {
    if (isSheet(data, (y * width + x) * 4)) {
      if (runStart < 0) runStart = x;
    } else if (runStart >= 0) {
      const len = x - runStart;
      if (len > bestGap) {
        bestGap = len;
        gapL = runStart;
        gapR = x - 1;
      }
      runStart = -1;
    }
  }
  return { rowL, rowR, gap: bestGap, gapL, gapR };
}

/** Detect an open watch loop with a large transparent/white wrist opening. */
function hasOpenBraceletLoop(data: Uint8ClampedArray, width: number, height: number) {
  const box = foregroundBox(data, width, height);
  if (!box || box.w < 48 || box.h < 40 || box.w / box.h < 1.05) return false;
  let hole = 0;
  let holeTotal = 0;
  let leftBand = 0;
  let rightBand = 0;
  let sideTotal = 0;
  const y0 = box.top + box.h * 0.28;
  const y1 = box.top + box.h * 0.84;
  for (let y = Math.round(y0); y <= y1; y += 2) {
    for (let x = Math.round(box.left + box.w * 0.3); x <= box.left + box.w * 0.7; x += 2) {
      holeTotal += 1;
      if (isSheet(data, (y * width + x) * 4)) hole += 1;
    }
    for (let x = Math.round(box.left + box.w * 0.06); x <= box.left + box.w * 0.23; x += 3) {
      sideTotal += 1;
      if (!isSheet(data, (y * width + x) * 4)) leftBand += 1;
    }
    for (let x = Math.round(box.left + box.w * 0.77); x <= box.left + box.w * 0.94; x += 3) {
      if (!isSheet(data, (y * width + x) * 4)) rightBand += 1;
    }
  }
  const occupancy = leftBand / Math.max(1, sideTotal);
  const rightOccupancy = rightBand / Math.max(1, sideTotal);
  return holeTotal > 0 && hole / holeTotal > 0.52 && occupancy > 0.16 && rightOccupancy > 0.16;
}

function analyzeLoopClasp(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  mesh: boolean,
  leather: boolean,
): ClaspRead | null {
  const box = foregroundBox(data, width, height);
  if (!box || box.w < 32 || box.h < 32) return null;
  const hollowRows: { y: number; gapL: number; gapR: number; rowL: number; rowR: number }[] = [];
  for (let y = box.top + Math.round(box.h * 0.25); y <= box.bottom - 4; y++) {
    const info = rowHollowSpan(data, width, y, box.left, box.right);
    if (info.gap >= box.w * 0.16 && info.gapL - info.rowL >= 3 && info.rowR - info.gapR >= 3) {
      hollowRows.push({ y, gapL: info.gapL, gapR: info.gapR, rowL: info.rowL, rowR: info.rowR });
    }
  }
  if (hollowRows.length < 4) return null;
  const lastHollow = hollowRows[hollowRows.length - 1];
  const bottomStart = lastHollow.y + 1;
  const bottomH = box.bottom - bottomStart;
  if (bottomH < 6 || bottomH > box.h * 0.36) return null;

  // Verify a solid bottom bridge spans across the middle under the hollow loop.
  let bridgeCount = 0;
  let bridgeL = box.right;
  let bridgeR = box.left;
  const midX0 = Math.round(box.left + box.w * 0.35);
  const midX1 = Math.round(box.left + box.w * 0.65);
  for (let y = bottomStart; y <= box.bottom; y++) {
    let centerPixels = 0;
    for (let x = box.left; x <= box.right; x++) {
      if (isSheet(data, (y * width + x) * 4)) continue;
      if (x < bridgeL) bridgeL = x;
      if (x > bridgeR) bridgeR = x;
      if (x >= midX0 && x <= midX1) centerPixels += 1;
    }
    if (centerPixels > (midX1 - midX0) * 0.55) bridgeCount += 1;
  }
  if (bridgeCount < 4 || bridgeR - bridgeL < box.w * 0.45) return null;

  const bandBox = {
    left: bridgeL,
    right: bridgeR,
    top: bottomStart,
    bottom: box.bottom,
    w: bridgeR - bridgeL,
    h: box.bottom - bottomStart,
  };
  const slices = 32;
  const seams: number[] = [];
  const edgeSeams: number[] = [];
  const spans: number[] = [];
  const metalRatios: number[] = [];
  const leatherRatios: number[] = [];
  for (let i = 0; i < slices; i++) {
    const t = (i + 0.5) / slices;
    const x = Math.round(bandBox.left + bandBox.w * t);
    let count = 0;
    let edgeCount = 0;
    let span = 0;
    let prev = -1;
    let metal = 0;
    let tan = 0;
    for (let y = bandBox.top; y <= bandBox.bottom; y++) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      const luma = (r + g + b) / 3;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      span += 1;
      const isStrapHide = isLeatherPixel(r, g, b) || isLiningPixel(r, g, b) || (leather && luma < 105 && spread < 26);
      if (isStrapHide) tan += 1;
      else if ((!leather || spread < 24 || r > b + 18) && luma >= (leather ? 115 : 45) && luma <= 245) metal += 1;
      if (prev >= 0 && Math.abs(luma - prev) > 22) {
        count += 1;
        const fracY = (y - bandBox.top) / Math.max(1, bandBox.h);
        if (fracY < 0.24 || fracY > 0.76) edgeCount += 1;
      }
      prev = luma;
    }
    seams.push(count);
    edgeSeams.push(edgeCount);
    spans.push(span);
    metalRatios.push(span ? metal / span : 0);
    leatherRatios.push(span ? tan / span : 0);
  }

  // Inspect inner hollow zone just above the bottom clasp for deployant arms / butterfly wings / pushers.
  const innerTop = Math.max(hollowRows[0].y, bottomStart - Math.max(6, Math.round(box.h * 0.14)));
  const innerL = lastHollow.gapL + 2;
  const innerR = lastHollow.gapR - 2;
  const innerW = Math.max(1, innerR - innerL);
  let innerMetal = 0;
  let innerLeft = 0;
  let innerRight = 0;
  let innerCenter = 0;
  for (let y = innerTop; y < bottomStart; y++) {
    for (let x = innerL; x <= innerR; x++) {
      const index = (y * width + x) * 4;
      if (isSheet(data, index)) continue;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      const luma = (r + g + b) / 3;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      if (isLeatherPixel(r, g, b) || isLiningPixel(r, g, b) || (leather && luma < 105 && spread < 26)) continue;
      innerMetal += 1;
      const frac = (x - innerL) / innerW;
      if (frac < 0.44) innerLeft += 1;
      else if (frac > 0.56) innerRight += 1;
      else innerCenter += 1;
    }
  }
  const innerArea = Math.max(1, innerW * Math.max(1, bottomStart - innerTop));
  const hasInnerHardware = innerMetal >= 10 && innerMetal / innerArea > 0.04;
  const innerSymmetric =
    hasInnerHardware &&
    innerCenter >= 4 &&
    innerLeft >= 4 &&
    innerRight >= 4 &&
    Math.min(innerLeft, innerRight) / Math.max(innerLeft, innerRight) > 0.45;

  // Detect solid smooth cover plate interrupting the center [0.28..0.72] of the bottom band.
  const midStart = Math.floor(slices * 0.26);
  const midEnd = Math.ceil(slices * 0.74);
  const outerSpans = spans.filter((_, i) => i < midStart || i > midEnd).filter((s) => s > 0);
  const bandThick = Math.max(4, medianNum(outerSpans));
  let bestPlate: { start: number; len: number } | null = null;
  let run = 0;
  let runStart = 0;
  for (let i = midStart; i <= midEnd; i++) {
    const smoothMetal =
      i < midEnd &&
      spans[i] >= bandThick * 0.55 &&
      metalRatios[i] > (leather ? 0.68 : 0.36) &&
      (mesh ? edgeSeams[i] <= 1 && seams[i] <= 2 : seams[i] <= 2 || edgeSeams[i] <= 1 || leather);
    if (smoothMetal) {
      if (run === 0) runStart = i;
      run += 1;
    } else if (run > 0) {
      if (run >= 3 && (!bestPlate || run > bestPlate.len)) bestPlate = { start: runStart, len: run };
      run = 0;
    }
  }

  const plateRatio = bestPlate ? bestPlate.len / slices : 0;
  const trimX = mesh || leather ? Math.max(4, Math.round(bandBox.w * 0.02)) : 2;
  const plateRect: ClaspRect | null = bestPlate
    ? {
        left: bandBox.left + (bestPlate.start / slices) * bandBox.w + trimX,
        right: bandBox.left + ((bestPlate.start + bestPlate.len) / slices) * bandBox.w - trimX,
        top: bandBox.top + Math.max(1, bandBox.h * 0.14),
        bottom: bandBox.bottom - Math.max(1, bandBox.h * 0.1),
      }
    : null;

  const hardwareRect: ClaspRect = plateRect ?? {
    left: innerL,
    right: innerR,
    top: innerTop,
    bottom: bandBox.bottom,
  };
  const claspColor = sampleRectMetal(data, width, height, hardwareRect);

  if (leather) {
    const centerMetal = medianNum(metalRatios.slice(midStart, midEnd));
    if (plateRatio >= 0.1 || centerMetal > 0.25 || hasInnerHardware) {
      if (innerSymmetric && plateRatio < 0.12) {
        return { clasp: "butterfly", pushers: true, claspColor, plate: null };
      }
      return { clasp: "deployant", pushers: true, claspColor, plate: plateRect };
    }
    return { clasp: "tang", pushers: false, claspColor, plate: null };
  }

  if (mesh) {
    if (plateRatio >= 0.12 && bestPlate) {
      const leftSpan = medianNum(spans.slice(bestPlate.start, bestPlate.start + Math.max(1, Math.floor(bestPlate.len / 2))));
      const rightSpan = medianNum(spans.slice(bestPlate.start + Math.floor(bestPlate.len / 2), bestPlate.start + bestPlate.len));
      const stepped = Math.abs(leftSpan - rightSpan) >= 2 || plateRatio >= 0.16;
      // Avoid glare-heavy or multi-band mesh/glare crops that would turn a colored PVD clasp white.
      const glareCrop = plateRect ? isHollowCropRect(data, width, height, plateRect) : false;
      return { clasp: stepped ? "safety" : "hook", pushers: false, claspColor, plate: glareCrop ? null : plateRect };
    }
    return { clasp: "safety", pushers: false, claspColor, plate: null };
  }

  if (plateRatio >= 0.14 && plateRect && bestPlate) {
    const hasStep = plateCover(data, width, height, bandBox, false, bestPlate.start / slices, (bestPlate.start + bestPlate.len) / slices);
    if (!hasStep && hasInnerHardware) {
      // Smooth contoured bracelet links concealing inner butterfly hardware (e.g. Tissot oval 3-link).
      return { clasp: "butterfly", pushers: innerSymmetric && plateRatio < 0.22, claspColor, plate: null };
    }
    // Solid cover plate interrupts bracelet links -> single/foldover deployant (e.g. BOSS, BERING ceramic).
    return { clasp: "deployant", pushers: hasInnerHardware || innerCenter >= 3, claspColor, plate: plateRect };
  }
  if (hasInnerHardware) {
    // Continuous outer links + centered inner butterfly wings/latch (e.g. Tissot oval 3-link).
    return { clasp: "butterfly", pushers: true, claspColor, plate: null };
  }
  // A closed hollow loop with a continuous bottom bridge (e.g. bright ceramic/steel loop) is still a back-loop photo, never casebackOnly.
  return { clasp: "deployant", pushers: false, claspColor, plate: null };
}

function analyzeStripClasp(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  mesh: boolean,
  leather: boolean,
): ClaspRead | null {
  const box = foregroundBox(data, width, height);
  if (!box) return null;
  const vertical = box.h >= box.w;
  const slices = 32;
  const seams: number[] = [];
  const edgeSeams: number[] = [];
  const spans: number[] = [];
  const metalRatios: number[] = [];
  for (let i = 0; i < slices; i++) {
    const found = sliceSeams(data, width, height, box, vertical, (i + 0.5) / slices);
    seams.push(found.count);
    edgeSeams.push(found.edgeCount);
    spans.push(found.span);
    metalRatios.push(found.metalRatio);
  }
  const outerSpans = spans.filter((_, i) => i < 7 || i >= slices - 7).filter((s) => s > 0);
  const outerSeams = seams.filter((_, i) => i < 7 || i >= slices - 7);
  const bandSpan = Math.max(8, medianNum(outerSpans));
  const linkSeams = Math.max(0, medianNum(outerSeams));
  const zones: { start: number; len: number }[] = [];
  let run = 0;
  let runStart = 0;
  for (let i = 0; i <= slices; i++) {
    const quiet =
      i < slices &&
      spans[i] >= bandSpan * 0.65 &&
      (seams[i] <= 2 || spans[i] > bandSpan * 1.03 || (linkSeams >= 5 && seams[i] <= Math.floor(linkSeams * 0.65)));
    if (quiet) {
      if (run === 0) runStart = i;
      run += 1;
    } else if (run > 0) {
      const mid = (runStart + run / 2) / slices;
      if (run >= 2 && run / slices < 0.42 && mid > 0.2 && mid < 0.8) {
        zones.push({ start: runStart, len: run });
      }
      run = 0;
    }
  }
  if (!zones.length) return null;
  zones.sort((a, b) => {
    const scoreOf = (z: { start: number; len: number }) => {
      const mid = (z.start + z.len / 2) / slices;
      const zSpans = spans.slice(z.start, z.start + z.len);
      const pushersHere = Math.max(...zSpans) > bandSpan * 1.035;
      const centerBonus = Math.max(0, 1 - Math.abs(mid - 0.5) * 4) * 8;
      return (pushersHere ? 24 : 0) + centerBonus + z.len;
    };
    return scoreOf(b) - scoreOf(a);
  });
  const plate = zones[0];
  const second = zones[1];
  const a0 = plate.start / slices;
  const a1 = (plate.start + plate.len) / slices;
  const insetX = Math.max(box.w * 0.1, (box.w - bandSpan * 0.92) / 2);
  const insetY = Math.max(box.h * 0.1, (box.h - bandSpan * 0.92) / 2);
  const plateRect: ClaspRect = vertical
    ? { left: box.left + insetX, right: box.right - insetX, top: box.top + box.h * a0, bottom: box.top + box.h * a1 }
    : { left: box.left + box.w * a0, right: box.left + box.w * a1, top: box.top + insetY, bottom: box.bottom - insetY };
  const claspColor = sampleRectMetal(data, width, height, plateRect);

  const plateSpans = spans.slice(plate.start, plate.start + plate.len);
  const peakSpan = Math.max(...plateSpans);
  const pushers = peakSpan > bandSpan * 1.035;

  // Check for horizontal center seam splitting the plate (characteristic of closed butterfly clasps like Tissot 1853).
  let splitSeam = false;
  if (plate.len >= 3) {
    const midSlice = plate.start + Math.floor(plate.len / 2);
    const edgeL = Math.max(0, midSlice - 1);
    const edgeR = Math.min(slices - 1, midSlice + 1);
    if (seams[midSlice] > seams[edgeL] || seams[midSlice] > seams[edgeR]) splitSeam = true;
    const midFixed = vertical ? Math.round(box.top + box.h * ((midSlice + 0.5) / slices)) : Math.round(box.left + box.w * ((midSlice + 0.5) / slices));
    const p0 = vertical ? Math.round(box.left + box.w * 0.25) : Math.round(box.top + box.h * 0.25);
    const p1 = vertical ? Math.round(box.right - box.w * 0.25) : Math.round(box.bottom - box.h * 0.25);
    let darkLine = 0;
    let lineSamples = 0;
    for (let p = p0; p <= p1; p += 2) {
      const x = vertical ? p : midFixed;
      const y = vertical ? midFixed : p;
      const prevY = vertical ? Math.max(0, y - 2) : y;
      const prevX = vertical ? x : Math.max(0, x - 2);
      const nextY = vertical ? Math.min(height - 1, y + 2) : y;
      const nextX = vertical ? x : Math.min(width - 1, x + 2);
      const cIdx = (y * width + x) * 4;
      const aIdx = (prevY * width + prevX) * 4;
      const bIdx = (nextY * width + nextX) * 4;
      if (isSheet(data, cIdx)) continue;
      const cLuma = (data[cIdx] + data[cIdx + 1] + data[cIdx + 2]) / 3;
      const around = ((data[aIdx] + data[aIdx + 1] + data[aIdx + 2]) + (data[bIdx] + data[bIdx + 1] + data[bIdx + 2])) / 6;
      lineSamples += 1;
      if (around - cLuma > 18) darkLine += 1;
    }
    if (lineSamples >= 6 && darkLine / lineSamples > 0.45) splitSeam = true;
  }

  if (leather) {
    const plateMetal = medianNum(metalRatios.slice(plate.start, plate.start + plate.len));
    if (plateMetal > 0.35) {
      if (splitSeam || (second && plate.len / slices < 0.22 && second.len / slices < 0.22)) {
        return { clasp: "butterfly", pushers, claspColor, plate: plateRect };
      }
      return { clasp: "deployant", pushers, claspColor, plate: plateRect };
    }
    return { clasp: "tang", pushers: false, claspColor, plate: null };
  }

  if (mesh) {
    const cover = plateCover(data, width, height, box, vertical, a0, a1);
    if (plate.len / slices < 0.14 && !cover) return { clasp: "hook", pushers: false, claspColor, plate: null };
    return { clasp: "safety", pushers: false, claspColor, plate: plateRect };
  }

  if (
    pushers ||
    splitSeam ||
    (second && plate.len / slices < 0.24 && second.len / slices < 0.24)
  ) {
    return { clasp: "butterfly", pushers: pushers || true, claspColor, plate: plateRect };
  }
  const cover = plateCover(data, width, height, box, vertical, a0, a1);
  if (!cover && !pushers) return null;
  return { clasp: "deployant", pushers, claspColor, plate: plateRect };
}

function sliceSeams(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  box: { left: number; right: number; top: number; bottom: number; w: number; h: number },
  vertical: boolean,
  t: number,
) {
  const fixed = vertical ? Math.round(box.top + box.h * t) : Math.round(box.left + box.w * t);
  const start = vertical ? box.left : box.top;
  const end = vertical ? box.right : box.bottom;
  const range = Math.max(1, end - start);
  let count = 0;
  let edgeCount = 0;
  let span = 0;
  let metal = 0;
  let previous = -1;
  let seen = false;
  for (let i = start; i <= end; i += 1) {
    const x = vertical ? i : fixed;
    const y = vertical ? fixed : i;
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const index = (y * width + x) * 4;
    if (isSheet(data, index)) {
      if (seen && previous >= 0) previous = -1;
      continue;
    }
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    const luma = (r + g + b) / 3;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (!seen) seen = true;
    span += 1;
    const hideOrLining = isLeatherPixel(r, g, b) || isLiningPixel(r, g, b) || (spread < 26 && luma < 95);
    if (!hideOrLining && luma >= 45 && luma <= 238) metal += 1;
    if (previous >= 0 && Math.abs(previous - luma) > 22) {
      count += 1;
      const across = (i - start) / range;
      if (across < 0.22 || across > 0.78) edgeCount += 1;
    }
    previous = luma;
  }
  return { count, edgeCount, span, metalRatio: span ? metal / span : 0 };
}

function plateCover(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  box: { left: number; right: number; top: number; bottom: number; w: number; h: number },
  vertical: boolean,
  start: number,
  end: number,
) {
  // Compare candidate clasp plate against adjacent links ALONG the band axis (not across bracelet columns).
  const inside: number[] = [];
  const beside: number[] = [];
  const sampleBand = (from: number, to: number, target: number[]) => {
    const y0 = vertical ? box.top + box.h * from : box.top + box.h * 0.16;
    const y1 = vertical ? box.top + box.h * to : box.bottom - box.h * 0.16;
    const x0 = vertical ? box.left + box.w * 0.16 : box.left + box.w * from;
    const x1 = vertical ? box.right - box.w * 0.16 : box.left + box.w * to;
    for (let y = Math.round(y0); y <= y1; y += 2) {
      for (let x = Math.round(x0); x <= x1; x += 2) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const index = (y * width + x) * 4;
        if (isSheet(data, index)) continue;
        target.push((data[index] + data[index + 1] + data[index + 2]) / 3);
      }
    }
  };
  sampleBand(start + 0.02, end - 0.02, inside);
  if (start > 0.1) sampleBand(Math.max(0.04, start - 0.12), Math.max(0.06, start - 0.02), beside);
  if (end < 0.9) sampleBand(Math.min(0.94, end + 0.02), Math.min(0.96, end + 0.12), beside);
  if (inside.length < 6 || beside.length < 6) return false;
  inside.sort((a, b) => a - b);
  beside.sort((a, b) => a - b);
  const inMed = inside[Math.floor(inside.length / 2)];
  const outMed = beside[Math.floor(beside.length / 2)];
  const inLow = inside[Math.floor(inside.length * 0.05)];
  // Either an external cover step (luma diff vs neighboring links) or dark engraved branding (logo).
  return Math.abs(inMed - outMed) > 12 || inMed - inLow > 38;
}

function isHollowCrop(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || canvas.width < 8 || canvas.height < 8) return true;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const rx = canvas.width * 0.34;
  const ry = canvas.height * 0.34;
  let total = 0;
  let sheet = 0;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 2) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 2) {
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny > 1) continue;
      total += 1;
      const idx = (y * canvas.width + x) * 4;
      if (data[idx + 3] < 128 || (data[idx] >= 250 && data[idx + 1] >= 250 && data[idx + 2] >= 250)) sheet += 1;
    }
  }
  return total > 0 && sheet / total > 0.42;
}

function isHollowCropRect(data: Uint8ClampedArray, width: number, height: number, rect: ClaspRect) {
  let total = 0;
  let bright = 0;
  for (let y = Math.floor(rect.top); y <= Math.ceil(rect.bottom); y += 2) {
    for (let x = Math.floor(rect.left); x <= Math.ceil(rect.right); x += 2) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const idx = (y * width + x) * 4;
      total += 1;
      const luma = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      if (luma > 224) bright += 1;
    }
  }
  return total > 0 && bright / total > 0.35;
}
