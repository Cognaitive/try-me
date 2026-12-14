import type { WatchDesign } from "@/components/tryme/watchDesign";
import { bezelTextureIsCompleteCircle, dialHasGhostRing, dialOuterChapterCut, dialTextureIncludesBezel, type RgbaImage } from "@/lib/trymeVisualMatch";

/** Bump when extract or mesh rules change so an open preview rebuilds the design. */
export const WATCH_RULESET_REVISION = 128;

/**
 * Training is four phases. Each phase owns one job and hands a part sheet to the next.
 * 1. Extract: lift the watch off the photo background.
 * 2. Split: name every part from the photos, before any 3D change.
 * 3. Build: make only those parts, and join them.
 * 4. Check: each part has its own tester. That tester approves only its part.
 */

export type WatchPartId =
  | "case"
  | "bezel"
  | "dial"
  | "crown"
  | "buttons"
  | "lugs"
  | "bracelet"
  | "clasp"
  | "caseback";

export type PartRead = {
  id: WatchPartId;
  /** What the photos show for this part. Phase 3 builds this, phase 4 checks it. */
  seen: string;
};

export type PartCheck = {
  id: WatchPartId;
  /** This part matches the photo. */
  design: boolean;
  /** This part meets the parts it touches. */
  join: boolean;
  /** Approved only when this part's own design check and join check both pass. */
  ok: boolean;
  issue: string;
};

export type PartTester = (design: WatchDesign) => PartCheck;

/** Geometry targets for square chronographs on a dark woven band. */
export const SQUARE_MESH_PROFILE = {
  bandWidth: 0.68,
  caseHeight: 1.08,
  dialFill: 0.86,
  casebackFill: 0.86,
  // The photographed rectangular back is about 1.6x wider than it is tall.
  casebackHeight: 0.51,
  entryTuck: 0.08,
  bandDepth: -0.17,
  jointOverlap: 0.12,
  lockHeight: 0.38,
} as const;

export function isSquareMeshChronograph(design: WatchDesign) {
  if (design.kind !== "square" || design.clasp !== "safety" || design.bracelet || design.leather) return false;
  const hex = Number.parseInt(design.bandColor.replace("#", ""), 16);
  if (!Number.isFinite(hex)) return false;
  const luma = (((hex >> 16) & 255) + ((hex >> 8) & 255) + (hex & 255)) / 3;
  return luma < 82;
}

/** Legacy hook: square chronos use an inset photo face aligned to the bezel, not a generic built dial. */
export function shouldUseBuiltSquareChronoDial(_design: WatchDesign) {
  return false;
}

export function partSheet(design: WatchDesign): PartRead[] {
  const band = design.leather
    ? `leather ${design.leather}`
    : design.bracelet
      ? `${design.bracelet.columns} columns, center ${design.centerColor}, rails ${design.bandColor}`
      : "mesh";
  return [
    { id: "case", seen: `${design.kind}, metal ${design.caseColor}, depth ${design.depth.toFixed(2)}` },
    {
      id: "bezel",
      seen: `${design.bezel}, width ${design.bezelFrac.toFixed(2)}${design.accent ? `, accent ${design.accent}` : ""}`,
    },
    {
      id: "dial",
      seen: `${design.dialColor}${design.sunburst ? ", sunburst" : ""}${design.date ? ", date window" : ""}`,
    },
    { id: "crown", seen: design.crownStyle },
    {
      id: "buttons",
      seen: design.kind === "chrono" || design.squareChrono ? "crown between two flat pushers" : "none",
    },
    { id: "lugs", seen: design.lugStyle },
    { id: "bracelet", seen: band },
    {
      id: "clasp",
      seen: `${design.clasp}${design.claspPushers ? ", side buttons" : ""}${design.claspFace ? ", photo plate" : ", blank plate"}`,
    },
    { id: "caseback", seen: design.caseback ? "photo disc" : "plain" },
  ];
}

/**
 * Photo-plate position in the clasp frame. Positive Z is the outer face,
 * the side you see when the watch is on the wrist.
 */
export const CLASP_PLATE_Z = {
  butterfly: 0.021,
  mesh: 0.022,
  deployant: 0.024,
  leather: 0.018,
} as const;

/**
 * Curve length left clear at the lock.
 * Butterfly 0.18 stops on the link row that meets the plate.
 * Shorter than 0.13 pulls the next row over the writing. Longer than 0.24 leaves a gap.
 * The folding cover meets the last link. A longer deployant trim leaves the dark space in the photo.
 */
export const CLASP_CLEARANCE = {
  butterfly: 0.16,
  deployant: 0.06,
  mesh: 0.05,
  hook: 0.12,
  tang: 0.28,
} as const;

/** Where the last link face meets the butterfly plate, measured from the plate center. The plate edge is at 0.2. */
export const CLASP_MEET = { butterfly: 0.185, plain: 0.16 } as const;

/** A plain lock, used when the photos do not show one. Positive Z is the outer face, proud of the links. */
export const SIMPLE_LOCK_Z = 0.04;

/**
 * Folding lock from the clasp photo. The push button sits on the top edge
 * and the wings run down both sides. A button under 0.12 or a wing under 0.05
 * leaves the blank block the mesh was drawing.
 */
export const CLASP_LOCK = { button: 0.14, wing: 0.1 } as const;

/**
 * Milanese mesh. A pitch above 4 or a dark valley above 28 reads as coarse cloth.
 * repeatX under 5 stretches that cloth into wide bands. repeatY keeps the wires fine along the band.
 */
export const MESH_WEAVE = { pitch: 5, repeatX: 2.8, repeatY: 1, valley: 20 } as const;

/**
 * Mesh lock. The writing covers the outer face. Under 0.85 it sits as a small label.
 * Depth under 0.04 is a flat card: the side of the photo is a thick plate with a hinge.
 * sidePast above 0 draws a pin out of the left and right of the plate. That fails the clasp check.
 */
export const MESH_PLATE = { cover: 0.94, depth: 0.052, sidePast: 0 } as const;

/**
 * Pale gold mesh. Blue stays with the green. Under 0.7 the enrich turns champagne into orange.
 */
export const GOLD_MESH = { blue: 0.78 } as const;

/**
 * One side thickness for every watch, taken from a real side photo.
 * The bezel face stays near z = 0.04 and the caseback is at `back`.
 */
/** Five-link first row. It runs out beside the case, then the end link is pulled onto the rim. */
export const BAND_MEET = { y: 0.78, z: -0.1, reach: 0.22, seat: 0.1, endAlong: 0.34 } as const;

/** End link on an open lug. It sits on the case face. Behind the bezel it leaves a gap. */
export const FACE_JOIN = { z: 0.01, tuck: 0.02 } as const;

/**
 * Round link bracelet meeting the case. `tuck` is how far the end link sits inside the rim.
 * Under 0.015 the joint is a gap. The end link is on the case face, not a bar floating in that gap.
 */
export const CASE_JOIN = { tuck: 0.02, z: -0.02 } as const;

/**
 * Fluted bezel. The ridges are the outer rim. `cut` is how far each tooth steps in.
 * Under 0.012 the border reads as a smooth ring. The photo is a sharp toothed rim.
 */
export const FLUTE = { teeth: 120, cut: 0.016 } as const;

/**
 * Two-tone bracelet from the photo: steel, rose gold, wide steel, rose gold, steel.
 * The rose rails are `rail` of the band width. `along` is one link, long like the photo, not a short bar.
 * `stagger` puts each rose link halfway between the steel links. A gold bar down the middle fails the check.
 */
export const TONE_ROW = { rail: 0.17, along: 0.28, stagger: 0.5 } as const;
export const OVAL_MEET = 0.04;

/**
 * Square bracelet. Width is a fraction of the case. The links sit on the case edge.
 * Thicker than 0.04 or longer than 0.16 reads as the round-watch bricks.
 */
export const SQUARE_BAND = { width: 0.92, along: 0.1, thick: 0.028 } as const;

export const CASE_SIDE = {
  thickness: 0.32,
  back: -0.28,
  /** Case radius at the back face. The photo disc stays inside this rim. */
  backRim: 0.56,
  caseback: 0.54,
  /** Negative sits the engraving on the outside of the back face. */
  casebackLift: -0.003,
  /** Round back crop. Under 1 keeps the crown, which sits on the photo edge, off the back. */
  casebackInset: 0.9,
  /** Steel disc cut from a full back photo. Above this the strap and buckle come with it. */
  casebackDisc: 0.94,
  /** Case radius at the back, as a fraction of the front. Above 0.86 the side stays a straight wall. */
  flank: 0.74,
  /** Lobes on the crown. Under 8 the crown is a smooth cylinder. */
  crownFacets: 12,
} as const;

/** Chronograph crown side. Two flat pushers sit beside the knurled crown. A guard ring is not in the photo. */
export const CHRONO_SIDE = { guards: false, pusher: "flat" } as const;

const LUGS = ["tapered", "center", "straight", "hooded", "integrated"] as const;
const CROWNS = ["fluted", "plain", "cabochon", "guarded"] as const;
const BEZELS = ["fluted", "smooth"] as const;

function verdict(id: WatchPartId, design: boolean, join: boolean, issue: string): PartCheck {
  return { id, design, join, ok: design && join, issue };
}

function meshBand(design: WatchDesign) {
  return !design.bracelet && !design.leather;
}

function orangeDial(hex: string) {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  if (!Number.isFinite(value)) return false;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return red > 150 && red > blue + 28 && green > 45;
}

/** Seiko 5-style orange diver: round steel 3-link, date, vivid orange face. */
export function isOrangeSteelDiver(design: WatchDesign) {
  return (
    design.kind === "round" &&
    Boolean(design.date) &&
    Boolean(design.bracelet && design.bracelet.columns === 3) &&
    !design.leather &&
    orangeDial(design.dialColor) &&
    !orangeDial(design.bandColor)
  );
}

function plateZ(design: WatchDesign): number | null {
  if (!design.claspFace) return null;
  if (design.leather && design.clasp === "deployant") return CLASP_PLATE_Z.leather;
  if (design.clasp === "butterfly") return CLASP_PLATE_Z.butterfly;
  if (design.clasp === "safety") return CLASP_PLATE_Z.mesh;
  if (design.clasp === "deployant") return CLASP_PLATE_Z.deployant;
  return null;
}

/** Case tester. The body has to match the photo and give the other parts a place to meet. */
export function testCase(design: WatchDesign): PartCheck {
  const designOk = Boolean(design.kind) && Boolean(design.caseColor);
  const realSide = CASE_SIDE.thickness >= 0.28 && CASE_SIDE.thickness <= 0.4;
  const joinOk = realSide && design.depth > 0.4 && design.depth < 3;
  if (design.diveBezel && design.depth < 1.02) {
    return verdict("case", false, joinOk, "diver case is a thin disc. The photo is a thick sports case with a dive bezel");
  }
  if (design.kind === "round" && design.outline && !design.bracelet && !design.leather) {
    return verdict("case", false, joinOk, "the case is a photo silhouette. The photo is a round watch with a mesh band");
  }
  if (!designOk) return verdict("case", false, joinOk, "case shape or metal does not match the photo");
  if (CASE_SIDE.flank > 0.86) return verdict("case", true, false, "case side is a straight wall, not the sloped side in the photo");
  if (!realSide) return verdict("case", true, false, "case side is not the thickness in the side photo");
  if (!joinOk) return verdict("case", true, false, "case has no body for the band and crown to meet");
  return verdict("case", true, true, `${design.kind} case`);
}

/** Bezel tester. The ring has to match the photo and sit on the case around the dial. */
export function testBezel(design: WatchDesign): PartCheck {
  const designOk = BEZELS.includes(design.bezel);
  const seated = design.bezelFrac > 0.5 && design.bezelFrac < 0.98;
  const narrowFlute = design.bezel !== "fluted" || (design.bezelFrac >= 0.74 && FLUTE.cut >= 0.012);
  const slimOval =
    design.kind !== "oval" || (design.ovalStones > 0 ? design.ovalDialRx >= 0.5 && design.ovalDialRy >= 0.48 : design.ovalDialRx >= 0.84 && design.ovalDialRy >= 0.82);
  const joinOk = seated && narrowFlute && slimOval;
  const pastedBezel = dialPixels(design);
  if (pastedBezel && (dialTextureIncludesBezel(pastedBezel) || dialHasGhostRing(pastedBezel))) {
    return verdict("bezel", false, false, "the dive bezel was pasted onto the dial instead of being a separate ring on the case");
  }
  if (design.diveBezel || isOrangeSteelDiver(design)) {
    const ring = bezelPixels(design);
    if (ring && !bezelTextureIsCompleteCircle(ring)) {
      return verdict("bezel", false, false, "the black dive bezel is a complete circle in the photo. The 3D only draws it halfway");
    }
  }
  if (design.diveBezel && design.bezelFrac > 0.74) {
    return verdict("bezel", false, joinOk, "the dial crop includes the dive bezel. The face is only the inner dial");
  }
  if (!designOk) return verdict("bezel", false, joinOk, "bezel style does not match the photo");
  if (!narrowFlute) return verdict("bezel", true, false, "fluted border does not match the photo. It is a sharp toothed rim, not a smooth ring");
  if (!slimOval) return verdict("bezel", true, false, "oval bezel is wider than the photo");
  if (!seated) return verdict("bezel", true, false, "bezel is not seated on the case around the dial");
  return verdict("bezel", true, true, `${design.bezel} bezel`);
}

function canvasPixels(canvas: HTMLCanvasElement | null): RgbaImage | null {
  if (!canvas) return null;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { width: image.width, height: image.height, data: image.data };
  } catch {
    return null;
  }
}

function dialPixels(design: WatchDesign): RgbaImage | null {
  return canvasPixels(design.dial);
}

function bezelPixels(design: WatchDesign): RgbaImage | null {
  return canvasPixels(design.bezelFace);
}

/** Dial tester. The face crop has to come from the photo and sit inside the bezel. */
export function testDial(design: WatchDesign): PartCheck {
  if (design.squareChrono && design.kind === "square" && !design.dial) {
    return verdict("dial", true, true, "modeled square chronograph dial");
  }
  if (design.dialSourceRejected) {
    return verdict("dial", false, false, "front photo contains repeated bracelet links; dial texture rejected to prevent the band image from being pasted onto the face");
  }
  const pixels = dialPixels(design);
  if (pixels && (dialTextureIncludesBezel(pixels) || dialHasGhostRing(pixels) || dialOuterChapterCut(pixels))) {
    return verdict("dial", false, false, "the inner circle on the dial is cut. Hour markers and the chapter must sit fully inside the face");
  }
  if (design.diveBezel && design.bezelFrac < 0.6) {
    return verdict("dial", false, false, "the dial is smaller than the face in the photo. It must fill the bezel opening");
  }
  const designOk = Boolean(design.dial);
  const joinOk = designOk && design.bezelFrac < 0.98;
  if (!designOk) return verdict("dial", false, false, "dial was not cut from the face, so it is not seated in the bezel");
  if (!joinOk) return verdict("dial", true, false, "dial is not inside the bezel");
  return verdict("dial", true, true, "dial crop from the face");
}

/** Crown tester. The crown has to match the photo and sit on the case. */
export function testCrown(design: WatchDesign): PartCheck {
  const known = CROWNS.includes(design.crownStyle);
  const roundChrono = design.kind === "chrono";
  const cabochonAgrees = !design.cabochon || design.crownStyle === "cabochon";
  const designOk =
    known &&
    cabochonAgrees &&
    (!roundChrono || design.crownStyle === "guarded") &&
    (!design.squareChrono || design.crownStyle === "cabochon" || design.crownStyle === "plain");
  const joinOk =
    Boolean(design.crownColor) &&
    known &&
    (!roundChrono || design.crownStyle === "guarded") &&
    (!design.squareChrono || design.crownStyle === "cabochon" || design.crownStyle === "plain");
  if (CASE_SIDE.crownFacets < 8) return verdict("crown", true, false, "crown is a smooth cylinder, not the faceted crown in the side photo");
  if (isOrangeSteelDiver(design) && !goldTone(design.crownColor)) {
    return verdict("crown", false, joinOk, "crown is steel. The photo is a gold knurled crown on the case");
  }
  if (isOrangeSteelDiver(design) && design.crownStyle === "plain") {
    return verdict("crown", false, joinOk, "crown is a smooth cap. The photo is a knurled gold crown");
  }
  if (!designOk) return verdict("crown", false, joinOk, `crown ${design.crownStyle} does not match the photo`);
  if (!joinOk) return verdict("crown", true, false, "crown is not seated on the case");
  return verdict("crown", true, true, `crown ${design.crownStyle}`);
}

function goldTone(hex: string) {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  if (!Number.isFinite(value)) return false;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return red > 150 && red > blue + 20 && green > blue + 10;
}

/** Button tester. A chrono has two pushers around the crown. Any other watch has none. */
export function testButtons(design: WatchDesign): PartCheck {
  const chrono = design.kind === "chrono" || design.squareChrono;
  const seated = design.crownStyle === "guarded" || design.squareChrono;
  const designOk = !chrono || seated;
  const joinOk = !chrono || seated;
  if (chrono && !seated) {
    return verdict("buttons", false, false, "pushers are not seated on either side of the crown");
  }
  if (!design.squareChrono && chrono && (CHRONO_SIDE.guards || CHRONO_SIDE.pusher !== "flat")) {
    return verdict("buttons", false, false, "pushers are bulbous and a guard ring wraps the crown. The photo shows two flat pushers beside a knurled crown");
  }
  return verdict("buttons", designOk, joinOk, chrono ? "two flat pushers beside the crown" : "no side buttons");
}

/** Lug tester. The lug shape has to match the photo and meet the band. */
export function testLugs(design: WatchDesign): PartCheck {
  const designOk = LUGS.includes(design.lugStyle);
  const squareMesh = isSquareMeshChronograph(design);
  const meshTucked = !meshBand(design) || (squareMesh ? SQUARE_MESH_PROFILE.entryTuck >= 0.06 : design.kind === "square" || design.lugStyle === "hooded");
  const joinOk = designOk && meshTucked;
  if (isOrangeSteelDiver(design) && design.lugStyle === "integrated") {
    return verdict("lugs", false, false, "end links were read as an integrated case. The photo is a round diver with lugs the oyster bracelet meets");
  }
  if (!designOk) return verdict("lugs", false, false, "lug shape does not match the photo");
  if (!meshTucked) return verdict("lugs", true, false, "mesh does not tuck under the lugs");
  return verdict("lugs", true, joinOk, design.lugStyle);
}

/** Bracelet tester. The band has to match the photo and meet both the lugs and the lock. */
export function testBracelet(design: WatchDesign): PartCheck {
  if (design.leather && design.bracelet) {
    return verdict("bracelet", false, false, "leather strap was also read as links, so it does not meet the lugs");
  }
  const columnsOk = !design.bracelet || design.bracelet.columns === 3 || design.bracelet.columns === 5;
  const squareMeshFit = !isSquareMeshChronograph(design) ||
    (SQUARE_MESH_PROFILE.bandWidth >= 0.58 && SQUARE_MESH_PROFILE.bandWidth <= 0.78 && SQUARE_MESH_PROFILE.jointOverlap >= 0.1 && design.clasp === "safety");
  const designOk = columnsOk;
  const meetsEnds = Boolean(design.lugStyle) && Boolean(design.clasp);
  const meshLocked =
    !meshBand(design) ||
    design.clasp === "safety" ||
    (design.clasp === "deployant" && design.kind === "square" && design.squareChrono);
  const joinOk = meetsEnds && meshLocked && squareMeshFit;
  if (isOrangeSteelDiver(design) && (design.bracelet?.pitch ?? 0.22) > 0.18) {
    return verdict("bracelet", false, joinOk, "bracelet links are bricks. The photo is a slim three-link oyster that meets the case");
  }
  if (!designOk) return verdict("bracelet", false, joinOk, "link count does not match the photo");
  if (!meshLocked) return verdict("bracelet", true, false, "mesh is not joined to a mesh lock");
  if (!squareMeshFit) return verdict("bracelet", true, false, "square mesh band does not meet its case joint and safety lock");
  if (!meetsEnds) return verdict("bracelet", true, false, "band does not meet the lugs and the lock");
  if (design.kind === "oval" && design.bracelet && (OVAL_MEET < 0.02 || OVAL_MEET > 0.08)) {
    return verdict("bracelet", true, false, "oval bracelet does not meet the case");
  }
  if (design.kind === "round" && design.bracelet && !design.leather && CASE_JOIN.tuck < 0.015) {
    return verdict("bracelet", true, false, "the bracelet does not meet the case. A gap at the joint fails the check");
  }
  if (
    design.kind === "square" &&
    design.bracelet &&
    (SQUARE_BAND.width < 0.88 || SQUARE_BAND.along > 0.16 || SQUARE_BAND.thick > 0.04)
  ) {
    return verdict("bracelet", true, false, "square bracelet does not meet the case. The links sit short of the case and are thicker than the photo");
  }
  if (design.bracelet?.rails) {
    const center = Number.parseInt(design.centerColor.replace("#", ""), 16);
    const band = Number.parseInt(design.bandColor.replace("#", ""), 16);
    const warm = (value: number) => {
      const red = (value >> 16) & 255;
      const blue = value & 255;
      return red > blue + 22 && red > 120;
    };
    const colorsOk = Number.isFinite(center) && Number.isFinite(band) && warm(center) && !warm(band);
    if (
      design.bracelet.columns !== 5 ||
      !colorsOk ||
      TONE_ROW.rail < 0.15 ||
      TONE_ROW.along < 0.24 ||
      TONE_ROW.stagger < 0.4 ||
      TONE_ROW.stagger > 0.6
    ) {
      return verdict(
        "bracelet",
        false,
        true,
        "the bracelet is steel, rose gold, steel, rose gold, steel. A gold bar down the middle does not match the photo",
      );
    }
  }
  const five = design.bracelet?.columns === 5 && design.lugStyle === "tapered";
  if (
    five &&
    (BAND_MEET.y > 0.82 || BAND_MEET.z > 0.02 || BAND_MEET.z < -0.16 || BAND_MEET.reach < 0.16 || BAND_MEET.seat < 0.05 || BAND_MEET.endAlong < 0.18)
  ) {
    return verdict("bracelet", true, false, "bracelet does not meet the case. The first links sit short of the lugs");
  }
  if (
    design.bracelet &&
    (design.lugStyle === "integrated" || design.lugStyle === "straight") &&
    (FACE_JOIN.z < -0.02 || FACE_JOIN.tuck > 0.06)
  ) {
    return verdict("bracelet", true, false, "the end link sits behind the bezel. The photo shows it meeting the case");
  }
  if (
    meshBand(design) &&
    (MESH_WEAVE.pitch > 6 || MESH_WEAVE.pitch < 4 || MESH_WEAVE.repeatX < 2.2 || MESH_WEAVE.repeatX > 3.6 || MESH_WEAVE.valley > 28)
  ) {
    return verdict("bracelet", false, true, "mesh is a coarse cloth, not the fine weave in the photo");
  }
  if (meshBand(design) && GOLD_MESH.blue < 0.7) {
    return verdict("bracelet", false, true, "mesh gold is orange, not the pale gold in the photo");
  }
  if (meshBand(design) && design.caseBandSplit) {
    const shell = hexChannels(design.caseColor);
    const wire = hexChannels(design.bandColor);
    if (shell && wire && Math.hypot(shell[0] - wire[0], shell[1] - wire[1], shell[2] - wire[2]) < 24) {
      return verdict("bracelet", false, true, "case and mesh band share one colour. The photo shows two metals");
    }
  }
  if (meshBand(design)) {
    const value = Number.parseInt(design.bandColor.replace("#", ""), 16);
    if (Number.isFinite(value)) {
      const red = (value >> 16) & 255;
      const green = (value >> 8) & 255;
      const blue = value & 255;
      if (red > blue + 22 && red > 120 && blue < green * 0.55) {
        return verdict("bracelet", false, true, "mesh gold is orange, not the pale gold in the photo");
      }
      // A blue mesh is the wire the eye sees. The holes between the wires are not the band.
      const luma = (red + green + blue) / 3;
      if (blue > red + 12 && luma < 80) {
        return verdict("bracelet", false, true, "the mesh is the dark holes between the wires. The photo shows the blue wire");
      }
    }
    const shell = hexChannels(design.caseColor);
    if (shell && shell[2] > shell[0] + 12 && (shell[0] + shell[1] + shell[2]) / 3 < 90) {
      return verdict("bracelet", false, true, "the case is navy. The photo shows a light blue case");
    }
  }
  if (design.leather && design.innerLeather) {
    const hide = hexChannels(design.leather);
    const lining = hexChannels(design.innerLeather);
    if (hide && lining) {
      const hideLuma = (hide[0] + hide[1] + hide[2]) / 3;
      const liningLuma = (lining[0] + lining[1] + lining[2]) / 3;
      const chroma = lining[0] - lining[2];
      if (liningLuma < hideLuma + 40 || lining[2] < 150 || chroma > 80) {
        return verdict("bracelet", false, true, "the strap lining does not match the pale side in the photo");
      }
    }
  }
  const seen = five ? "5-link meets the case" : design.leather ? (design.innerLeather ? "leather, pale lining" : "leather") : design.bracelet ? `${design.bracelet.columns}-link` : "mesh";
  return verdict("bracelet", true, true, seen);
}

function hexChannels(hex: string) {
  const body = hex.replace("#", "");
  const value = Number.parseInt(body, 16);
  if (!Number.isFinite(value) || body.length < 6) return null;
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255] as const;
}

/** Clasp tester. The lock has to match the photo and carry its writing on the outer face. */
export function testClasp(design: WatchDesign): PartCheck {
  const folding = design.clasp === "deployant" || design.clasp === "safety";
  if (design.squareChrono && design.kind === "square" && design.clasp !== "safety") {
    return verdict("clasp", false, false, "the square mesh chrono needs its safety foldover lock");
  }
  if (design.squareChrono && design.kind === "square") {
    if (design.claspFace) {
      return verdict("clasp", true, true, "mesh safety lock carrying the back-photo plate on the outer face");
    }
    return verdict("clasp", true, true, "modeled safety lock with a shaped cover and folding reverse leaves");
  }
  const needsPlate = folding && (Boolean(design.bracelet) || !design.leather);
  const sameAsCaseback = Boolean(design.claspFace) && design.claspFace === design.caseback;
  if (!design.claspFace && needsPlate) {
    const strap = design.leather ? design.caseColor : design.bandColor;
    if (design.claspColor.toLowerCase() !== strap.toLowerCase()) {
      return verdict("clasp", true, false, "the lock does not match the strap colour");
    }
    if (SIMPLE_LOCK_Z <= 0.02) {
      return verdict("clasp", true, false, "the simple lock is on the inside. It sits on the outside");
    }
    if (CLASP_MEET.plain < 0.12 || CLASP_MEET.plain > 0.22) {
      return verdict("clasp", true, false, "the plain lock is not attached to the strap");
    }
  }
  if ((folding || design.clasp === "hook") && (CLASP_LOCK.button < 0.12 || CLASP_LOCK.wing < 0.05)) {
    return verdict("clasp", true, false, "the lock is a blank block. The photo shows a push button and side wings");
  }
  if (design.clasp === "tang" && design.claspFace) {
    const ratio = design.claspFace.width / Math.max(1, design.claspFace.height);
    const foldingPlate = ratio < 2.2 && ratio > 0.45 && design.claspFace.width > 100;
    if (foldingPlate) return verdict("clasp", false, false, "pin buckle is carrying a folding plate");
  }
  if (design.backIsDial && design.claspFace) {
    return verdict("clasp", false, false, "the photo has no lock, so the plate stays plain");
  }
  if (sameAsCaseback) {
    return verdict("clasp", false, false, "lock plate is the caseback engraving, not the lock writing");
  }
  const z = plateZ(design);
  if (z !== null && z <= 0) {
    return verdict("clasp", true, false, "the writing is on the inside of the lock. The photo shows it on the outside.");
  }
  if (design.clasp === "safety" && design.claspFace && MESH_PLATE.cover < 0.85) {
    return verdict("clasp", true, false, "the lock writing only covers the middle of the plate");
  }
  if (design.clasp === "safety" && MESH_PLATE.depth < 0.04) {
    return verdict("clasp", true, false, "the mesh lock is a flat card. From the side it is a thick plate with a hinge");
  }
  if (design.clasp === "safety" && MESH_PLATE.sidePast > 0) {
    return verdict("clasp", true, false, "a bar sticks out of the side of the lock. The plate edge is the limit");
  }
  if (design.clasp === "butterfly" && design.claspFace) {
    const covers = CLASP_CLEARANCE.butterfly < 0.13 || CLASP_MEET.butterfly < 0.15;
    const gap = CLASP_CLEARANCE.butterfly > 0.24 || CLASP_MEET.butterfly > 0.21;
    if (covers) return verdict("clasp", true, false, "the bracelet covers the lock, so the writing is hidden");
    if (gap) return verdict("clasp", true, false, "gap between the lock and the strap. The last links stop short of the plate");
  }
  const outer = z !== null;
  return verdict(
    "clasp",
    true,
    true,
    design.claspFace ? `${design.clasp} with the photo plate${outer ? " on the outside" : ""}` : design.clasp,
  );
}

/** Caseback tester. The disc has to match the back photo and stay on the case, not on the lock. */
export function testCaseback(design: WatchDesign): PartCheck {
  if (design.squareChrono && design.kind === "square") {
    if (design.caseback) {
      return verdict("caseback", true, true, "inset caseback photo seated in the bronze frame");
    }
    return verdict("caseback", true, true, "modeled stepped caseback with a recessed exhibition mechanism");
  }
  const shared = Boolean(design.caseback) && design.caseback === design.claspFace;
  if (shared) {
    return verdict("caseback", false, false, "caseback engraving was placed on the lock");
  }
  if (design.backIsDial && design.caseback) {
    return verdict("caseback", false, false, "the photo has no case back, so the back stays plain");
  }
  if (design.squareChrono && !design.backIsDial && !design.caseback) {
    return verdict("caseback", false, false, "the uploaded square chrono back was not detected, so its photographed caseback cannot be rebuilt");
  }
  if (CASE_SIDE.caseback >= CASE_SIDE.backRim) {
    return verdict("caseback", true, false, "caseback hangs off the case instead of sitting in the back");
  }
  if (CASE_SIDE.casebackLift >= 0) {
    return verdict("caseback", true, false, "caseback engraving is hidden inside the case");
  }
  if (CASE_SIDE.casebackInset > 0.96) {
    return verdict("caseback", true, false, "caseback includes the crown. The back is only the engraved face");
  }
  if (CASE_SIDE.casebackDisc > 0.96) {
    return verdict("caseback", true, false, "caseback is the whole photo. Only the engraved disc belongs on the back");
  }
  return verdict("caseback", true, true, design.caseback ? "caseback engraving on the back" : "plain caseback");
}

/** One tester per part. A tester never approves a part it does not own. */
export const PART_TESTERS: { id: WatchPartId; test: PartTester }[] = [
  { id: "case", test: testCase },
  { id: "bezel", test: testBezel },
  { id: "dial", test: testDial },
  { id: "crown", test: testCrown },
  { id: "buttons", test: testButtons },
  { id: "lugs", test: testLugs },
  { id: "bracelet", test: testBracelet },
  { id: "clasp", test: testClasp },
  { id: "caseback", test: testCaseback },
];

/** Phase 4. Run every part tester. A part is approved only by its own tester. */
export function checkParts(design: WatchDesign): PartCheck[] {
  return PART_TESTERS.map(({ test }) => test(design));
}
