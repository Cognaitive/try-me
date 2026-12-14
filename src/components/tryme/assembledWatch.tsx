"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RoundedBox, useTexture } from "@react-three/drei";
import * as THREE from "three";
import {
  emptyDesign,
  isBeringCeramicBracelet,
  isFlutedSteelDress,
  isRoundLeatherChrono,
  isTwoToneDressBracelet,
  casebackHasEngraving,
  usesModeledTwoToneCaseback,
  greyDressCasebackWatch,
  isAlexandreChristieSquareChronograph,
  isWarmGoldMeshDress,
  isCalvinKleinCasualTwoTone,
  usesCalvinKleinGoldClasp,
  readWatchDesign,
  WATCH_JOIN,
  type BraceletBuild,
  type ClaspKind,
  type LugStyle,
  type WatchDesign,
} from "@/components/tryme/watchDesign";
import { createEngravingMaps, getBrushedMetalMaps, paintBeringGlobeCasebackPlate, type EngravingMaps } from "@/components/tryme/watchStudio";
import { BAND_MEET, CASE_JOIN, CASE_SIDE, CHRONO_SIDE, CLASP_CLEARANCE, CLASP_LOCK, CLASP_MEET, CLASP_PLATE_Z, FACE_JOIN, FLUTE, MESH_PLATE, MESH_WEAVE, OVAL_MEET, SIMPLE_LOCK_Z, SQUARE_BAND, SQUARE_MESH_PROFILE, TONE_ROW, WATCH_RULESET_REVISION } from "@/components/tryme/watchPhases";
const TARGET_SIZE = 3.85;
const CASE_W = 1.22;
const CASE_H = 1.46;
const CASE_D = CASE_SIDE.thickness;
const CASE_R = 0.745;
const METAL = "#8d887f";

export type WatchParts = {
  front: string | null;
  back: string | null;
  side: string | null;
  strip: string | null;
  replayGlb?: string | null;
};

export function AssembledWatch({
  parts,
  initialDesign = null,
}: {
  parts: WatchParts;
  /** When set (AR bake), the first paint already matches readWatchDesign. */
  initialDesign?: WatchDesign | null;
}) {
  const group = useRef<THREE.Group>(null);
  const design = useWatchDesign(parts, initialDesign);
  // Match this one warm case / black woven band / blue cabochon model before
  // applying its closer rear plate and clasp fit. Other square chronographs
  // retain their existing geometry and clearances.
  const alexandreChristieFit = isAlexandreChristieSquareChronograph(design);
  // Fluted steel dress watches (3- or 5-link): modeled caseback and deployant clasp.
  const flutedDressFit = isFlutedSteelDress(design);
  const leatherChrono = isRoundLeatherChrono(design);
  const chrono = design.kind === "chrono" || leatherChrono;
  const round = design.kind === "round" || chrono;
  const oval = design.kind === "oval";
  const join = chrono ? WATCH_JOIN.chrono : oval ? WATCH_JOIN.oval : round ? WATCH_JOIN.round : WATCH_JOIN.square;
  const president =
    Boolean(design.bracelet && design.bracelet.columns === 3) &&
    warmMetal(design.bandColor) &&
    !ceramicCenter(design.centerColor, design.bandColor);
  const jubilee =
    Boolean(design.bracelet && design.bracelet.columns === 5) &&
    !warmMetal(design.centerColor) &&
    !ceramicCenter(design.centerColor, design.bandColor);
  let lugStyle = president && (design.lugStyle === "hooded" || design.lugStyle === "tapered") ? "tapered" : design.lugStyle;
  if (design.leather && lugStyle === "hooded") lugStyle = "tapered";
  const meshOnly = !design.bracelet && !design.leather;
  const warmGoldMesh = meshOnly && isWarmGoldMeshDress(design);
  if (warmGoldMesh) lugStyle = "tapered";
  else if (meshOnly) lugStyle = design.caseBandSplit ? "hooded" : "tapered";
  // A detected silhouette is useful for ordinary cases. This chrono has a
  // fixed rounded-square shell, so don't let its outline mask replace its
  // modeled rear/caseback with a flat image plane.
  // The Ballade has a round case with separately modeled lugs. Its detected
  // photo outline can describe bracelet/case edges together, so do not let
  // that mask route it around the Ballade-specific caseback and clasp.
  const slotDial = design.dialWindow === "slot-vertical" || design.dialWindow === "slot-horizontal";
  const custom =
    !meshOnly &&
    !design.squareChrono &&
    !flutedDressFit &&
    Boolean(design.outline && design.outline.length >= 12);
  const square = !round && !oval;
  const squareH = design.squareChrono ? CASE_W * SQUARE_MESH_PROFILE.caseHeight : Math.max(1.2, Math.min(1.85, CASE_W * Math.max(1, design.aspect)));
  const ceramicBand = ceramicCenter(design.centerColor, design.bandColor) && design.bracelet?.columns === 3;
  const calvinKleinTwoTone =
    design.kind === "round" &&
    design.lugStyle === "integrated" &&
    Boolean(design.bracelet && design.bracelet.columns === 3) &&
    warmMetal(design.centerColor) &&
    !warmMetal(design.bandColor) &&
    !warmMetal(design.caseColor) &&
    isBlueDial(design.dialColor);
  const calvinKleinCasual =
    isCalvinKleinCasualTwoTone(design) || usesCalvinKleinGoldClasp(design);
  const calvinKleinGoldClasp = calvinKleinTwoTone || calvinKleinCasual;
  const claspAtBraceletGap = flutedDressFit || calvinKleinGoldClasp;
  const integratedBandHood = calvinKleinTwoTone;
  const photoBand = design.strapFrac > 0.5 && design.strapFrac < 0.9 ? CASE_R * 2 * design.strapFrac : 0;
  const bandWidth = oval
    ? (photoBand ? Math.min(0.5, Math.max(0.4, photoBand * 0.74)) : 0.48)
    : design.squareChrono && !design.bracelet && !design.leather
      ? CASE_W * SQUARE_MESH_PROFILE.bandWidth
      : photoBand || (square ? CASE_W * SQUARE_BAND.width : lugStyle === "integrated" ? join.bandWidth * (ceramicBand ? 1 : 1.2) : join.bandWidth);
  const outlineHalf = custom && design.outline ? outlineReach(design.outline) * (CASE_W / 2) : 0.74;
  const mouth = custom
    ? { rx: CASE_W / 2, ry: Math.max(0.42, outlineHalf) }
    : oval
      ? { rx: 0.45, ry: 0.45 * Math.max(design.aspect, 1.35) }
      : round
        ? { rx: 0.74, ry: 0.74 }
        : { rx: squareH / 2, ry: squareH / 2 };
  useLayoutEffect(() => {
    const fit = () => {
      const node = group.current;
      if (!node) return;
      node.position.set(0, 0, 0);
      node.scale.set(1, 1, 1);
      node.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(node);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxAxis = Math.max(size.x, size.y, size.z) || 1;
      // The square chrono was previously enlarged to 3.85 units, larger than
      // the camera frustum. That clipped the case and made only the band or a
      // partial case edge visible. Keep this watch fully framed without
      // changing scale for other uploads.
      const targetSize = design.squareChrono ? 2.65 : TARGET_SIZE;
      const scale = targetSize / maxAxis;
      node.scale.setScalar(scale);
      node.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
    };
    fit();
    const id = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(id);
  }, [parts, design.kind, design.depth, design.aspect, design.squareChrono]);

  return (
    <>
      <group ref={group}>
        <group
          rotation={
            design.squareChrono
              ? [0.2, -0.4, 0]
              : oval
                ? [0.16, -0.34, 0]
                : round
                  ? [0.14, 0, 0]
                  : [0.2, -0.4, 0]
          }
        >
        {custom ? (
          <SilhouetteCase design={design} />
        ) : round ? (
          <RoundCase
            design={design}
            lugStyle={lugStyle}
            compactLugs={president || jubilee}
            meshBand={!design.bracelet && !design.leather}
            warmGoldMesh={warmGoldMesh}
            bandWidth={chrono && design.leather ? join.bandWidth : bandWidth}
            shortLugs={false}
            calvinKlein={integratedBandHood}
            calvinKleinCasual={calvinKleinCasual}
            slotDial={slotDial}
            flutedDressFit={flutedDressFit}
          />
        ) : oval ? (
          <OvalCase design={design} bandWidth={bandWidth} />
        ) : (
          <SquareCase parts={parts} design={design} alexandreChristieFit={alexandreChristieFit} />
        )}
        {design.bracelet ? (
          <>
            <LinkBracelet
              dir={1}
              mouth={mouth}
              width={bandWidth}
              metal={design.bandColor}
              center={design.centerColor}
              build={design.bracelet}
              clasp={flutedDressFit ? "deployant" : design.clasp}
              // The dress deployant clasp is modeled. Do not reserve room for the
              // photographed clasp decal; let its terminal links meet the lock.
              hasClaspFace={Boolean(design.claspFace) && !flutedDressFit}
              lugStyle={lugStyle}
              hugCase={oval}
              flatCase={square}
              smoothBezel={design.bezel === "smooth"}
            />
            <LinkBracelet
              dir={-1}
              mouth={mouth}
              width={bandWidth}
              metal={design.bandColor}
              center={design.centerColor}
              build={design.bracelet}
              clasp={flutedDressFit ? "deployant" : design.clasp}
              hasClaspFace={Boolean(design.claspFace) && !flutedDressFit}
              lugStyle={lugStyle}
              hugCase={oval}
              flatCase={square}
              smoothBezel={design.bezel === "smooth"}
            />
            <StrapJoin
              metal={design.claspColor}
              width={square || lugStyle === "integrated" ? bandWidth : join.bandWidth}
              from={braceletCurve(1, mouth.ry, design.bracelet.columns, square, Boolean(design.bracelet.rails)).getPointAt(claspAtBraceletGap ? 1 : 0.98)}
              to={braceletCurve(-1, mouth.ry, design.bracelet.columns, square, Boolean(design.bracelet.rails)).getPointAt(claspAtBraceletGap ? 1 : 0.98)}
              cover={[...linkCover(1, mouth.ry, design.bracelet.columns, square, Boolean(design.bracelet.rails)), ...linkCover(-1, mouth.ry, design.bracelet.columns, square, Boolean(design.bracelet.rails))]}
              kind={joinKind(flutedDressFit ? "deployant" : design.clasp, true)}
              face={design.claspFace}
              pushers={design.claspPushers}
              leather={design.leather}
              integratedTwoTone={calvinKleinGoldClasp}
              ckCasualDeployant={false}
              gapCenteredClasp={claspAtBraceletGap}
              centerGold={design.centerColor}
              centerFold={oval}
              closureMetal={design.bandColor}
              modeledSquareChrono={design.squareChrono}
              modelSpecificLockFit={alexandreChristieFit}
              flutedDressFit={flutedDressFit}
              caseMetal={design.metal}
            />
          </>
        ) : (
          <ClosedLoop
            mouth={mouth}
            width={square && design.squareChrono && !design.bracelet && !design.leather ? bandWidth : square ? CASE_W * SQUARE_BAND.width : join.bandWidth}
            metal={design.bandColor}
            claspColor={design.claspColor}
            leather={design.leather}
            innerLeather={design.innerLeather}
            build={null}
            clasp={design.clasp}
            pushers={design.claspPushers}
            face={design.claspFace}
            strap={design.strap}
            chronoLeather={leatherChrono}
            meetCase={square}
            squareMeshMeet={square && design.squareChrono && !design.bracelet && !design.leather}
            modeledSquareChrono={design.squareChrono}
            modelSpecificLockFit={alexandreChristieFit}
            caseMetal={design.metal}
            warmGoldMesh={warmGoldMesh}
            meshDressLock={meshOnly && (design.caseBandSplit || tintedMetal(design.metal))}
          />
        )}
      </group>
      </group>
    </>
  );
}

function bumpBakeDesignGen() {
  if (typeof window === "undefined") return;
  const w = window as Window & { __TRYME_DESIGN_GEN?: number };
  w.__TRYME_DESIGN_GEN = (w.__TRYME_DESIGN_GEN ?? 0) + 1;
}

function useWatchDesign(parts: WatchParts, initial: WatchDesign | null = null) {
  const { front, back, side, strip } = parts;
  const [design, setDesign] = useState<WatchDesign>(initial ?? emptyDesign());
  useEffect(() => {
    let cancel = false;
    readWatchDesign(front, back, side, strip)
      .then((next) => {
        if (!cancel) {
          console.info(
            "STRAP",
            JSON.stringify({
              kind: next.kind,
              squareChrono: next.squareChrono,
              bezel: next.bezel,
              frac: next.bezelFrac,
              aspect: next.aspect,
              strapFrac: next.strapFrac,
              lug: next.lugStyle,
              leather: next.leather,
              cols: next.bracelet?.columns ?? 0,
              pitch: next.bracelet?.pitch ?? 0,
              rails: Boolean(next.bracelet?.rails),
              band: next.bandColor,
              center: next.centerColor,
              case: next.metal,
              accent: next.accent,
              clasp: next.clasp,
              outline: Boolean(next.outline && next.outline.length >= 12),
              dial: Boolean(next.dial),
              caseback: Boolean(next.caseback),
              claspFace: Boolean(next.claspFace),
            }),
          );
          setDesign(next);
          bumpBakeDesignGen();
        }
      })
      .catch(() => {
        if (!cancel) {
          setDesign(emptyDesign());
          bumpBakeDesignGen();
        }
      });
    return () => {
      cancel = true;
    };
  }, [front, back, side, strip, WATCH_RULESET_REVISION]);
  return design;
}

function joinKind(clasp: ClaspKind, linkBracelet = false): "mesh" | "links" | "buckle" | "butterfly" | "hook" {
  if (clasp === "tang") return "buckle";
  if (clasp === "safety" && linkBracelet) return "links";
  if (clasp === "safety") return "mesh";
  if (clasp === "butterfly") return "butterfly";
  if (clasp === "hook") return "hook";
  return "links";
}

function OvalCase({ design, bandWidth = WATCH_JOIN.oval.bandWidth }: { design: WatchDesign; bandWidth?: number }) {
  const rx = 0.45;
  const ry = rx * Math.max(design.aspect, 1.35);
  const depth = 0.13;
  const holeX = rx * Math.min(0.84, Math.max(0.54, design.ovalDialRx));
  const holeY = ry * Math.min(0.82, Math.max(0.48, design.ovalDialRy));
  const shell = useMemo(() => ovalShell(rx, ry, holeX, holeY, depth, bandWidth), [rx, ry, holeX, holeY, depth, bandWidth]);
  const casebackMap = useCanvasMap(design.caseback);
  const casebackRelief = useEngravingMaps(design.caseback);
  useEffect(
    () => () => {
      shell.lip.dispose();
      shell.body.dispose();
    },
    [shell],
  );
  const bezelMidX = (rx + holeX) * 0.5;
  const stones: [number, number][] =
    design.ovalStones === 6
      ? [
          [-bezelMidX * 0.94, holeY * 0.38],
          [-bezelMidX, 0],
          [-bezelMidX * 0.94, -holeY * 0.38],
          [bezelMidX * 0.94, holeY * 0.38],
          [bezelMidX * 0.94, 0],
          [bezelMidX * 0.94, -holeY * 0.38],
        ]
      : [];
  const dialR = 0.45;
  return (
    <group>
      <mesh geometry={shell.body}>
        <meshStandardMaterial color={design.metal} metalness={0.86} roughness={0.14} envMapIntensity={0.65} />
      </mesh>
      <mesh geometry={shell.lip}>
        <meshStandardMaterial color={design.metal} metalness={0.88} roughness={0.12} envMapIntensity={0.68} />
      </mesh>
      <group position={[0, 0, 0.056]} scale={[(holeX / dialR) * 1.01, (holeY / dialR) * 1.01, 1]}>
        <BuiltDial design={design} radius={dialR} />
      </group>
      <group position={[0, 0, -depth - 0.006]}>
        <mesh scale={[rx * 0.94, ry * 0.94, 1]}>
          <circleGeometry args={[1, 64]} />
          <meshStandardMaterial color={design.metal} metalness={0.62} roughness={0.36} side={THREE.DoubleSide} />
        </mesh>
        {casebackMap ? (
          <mesh position={[0, 0, -0.002]} rotation={[0, Math.PI, Math.PI]} scale={[rx * 0.9, ry * 0.9, 1]}>
            <circleGeometry args={[1, 80]} />
            <EngravedMetalMaterial map={casebackMap} relief={casebackRelief} side={THREE.DoubleSide} />
          </mesh>
        ) : null}
      </group>
      {stones.map(([x, y]) => (
        <group key={`${x}-${y}`} position={[x, y, 0.068]}>
          <mesh>
            <boxGeometry args={[0.044, 0.044, 0.01]} />
            <meshStandardMaterial color="#7d848e" roughness={0.26} metalness={0.78} />
          </mesh>
          <mesh position={[0, 0, 0.005]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.026, 0.026, 0.01]} />
            <meshStandardMaterial color="#ffffff" roughness={0.04} metalness={0.2} envMapIntensity={0.95} />
          </mesh>
        </group>
      ))}
      {/* Grooved domed oval crown protruding cleanly at 3 o'clock */}
      <group position={[rx - 0.005, 0, (0.02 - depth) * 0.35]} rotation={[0, 0, -Math.PI / 2]}>
        <mesh position={[0, 0.018, 0]}>
          <cylinderGeometry args={[0.032, 0.034, 0.026, 20]} />
          <Polished color={design.crownColor} />
        </mesh>
        <mesh position={[0, 0.04, 0]}>
          <cylinderGeometry args={[0.044, 0.04, 0.022, 24]} />
          <Polished color={design.crownColor} />
        </mesh>
        <mesh position={[0, 0.054, 0]}>
          <sphereGeometry args={[0.04, 20, 14]} />
          <Polished color={design.crownColor} />
        </mesh>
      </group>
    </group>
  );
}

const OVAL_BOW = 3;

function bowPoint(turn: number, rx: number, ry: number, bow: number) {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return {
    x: Math.sign(c) * Math.pow(Math.abs(c), 2 / bow) * rx,
    y: Math.sign(s) * Math.pow(Math.abs(s), 2 / bow) * ry,
  };
}

/** Half-width of the oval case at a distance from its center. The bracelet has to fit inside this. */
function ovalHalfWidth(y: number, rx: number, ry: number) {
  const f = Math.min(0.995, Math.abs(y) / Math.max(0.05, ry));
  return rx * Math.pow(Math.max(0, 1 - Math.pow(f, OVAL_BOW)), 1 / OVAL_BOW);
}

/** Where the oval is exactly as wide as the bracelet. The case ends here so the links meet a flat end. */
function ovalClip(rx: number, ry: number, band: number) {
  const need = band / 2 + 0.012;
  let y = ry * 0.98;
  while (y > ry * 0.5 && ovalHalfWidth(y, rx, ry) < need) y -= 0.003;
  return y;
}

function extrudeEllipse(rx: number, ry: number, holeX: number, holeY: number, depth: number, bow = 2, clipY = 0) {
  const shape = new THREE.Shape();
  const place = (turn: number) => {
    const point = bowPoint(turn, rx, ry, bow);
    if (clipY > 0 && Math.abs(point.y) > clipY) point.y = Math.sign(point.y) * clipY;
    return point;
  };
  if (bow <= 2.05 && clipY <= 0) {
    shape.absellipse(0, 0, rx, ry, 0, Math.PI * 2, false, 0);
  } else {
    const steps = 80;
    const first = place(0);
    shape.moveTo(first.x, first.y);
    for (let i = 1; i <= steps; i += 1) {
      const point = place((i / steps) * Math.PI * 2);
      shape.lineTo(point.x, point.y);
    }
    shape.closePath();
  }
  if (holeX > 0.01 && holeY > 0.01) {
    const hole = new THREE.Path();
    hole.absellipse(0, 0, holeX, holeY, 0, Math.PI * 2, true, 0);
    shape.holes.push(hole);
  }
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bow > 2.5 ? 0.012 : 0.004,
    bevelSize: bow > 2.5 ? 0.01 : 0.004,
    bevelSegments: bow > 2.5 ? 3 : 1,
    curveSegments: 56,
  });
}

function ovalShell(rx: number, ry: number, holeX: number, holeY: number, depth = 0.14, bandWidth: number = WATCH_JOIN.oval.bandWidth) {
  const clip = ovalClip(rx, ry, bandWidth);
  const lip = extrudeEllipse(rx, ry, holeX, holeY, 0.04, OVAL_BOW, clip);
  lip.translate(0, 0, 0.02);
  const body = extrudeEllipse(rx * 0.985, ry * 0.985, 0, 0, depth, OVAL_BOW, clip * 0.985);
  body.translate(0, 0, -depth + 0.02);
  lip.computeVertexNormals();
  body.computeVertexNormals();
  return { lip, body };
}

function RoundCase({
  design,
  lugStyle,
  compactLugs = false,
  meshBand = false,
  warmGoldMesh = false,
  bandWidth,
  shortLugs = false,
  calvinKlein = false,
  calvinKleinCasual = false,
  slotDial = false,
  flutedDressFit = false,
}: {
  design: WatchDesign;
  lugStyle?: LugStyle;
  compactLugs?: boolean;
  meshBand?: boolean;
  warmGoldMesh?: boolean;
  bandWidth?: number;
  shortLugs?: boolean;
  calvinKlein?: boolean;
  calvinKleinCasual?: boolean;
  slotDial?: boolean;
  flutedDressFit?: boolean;
}) {
  const flutedSteelBand =
    design.bezel === "fluted" &&
    (design.bracelet?.columns === 3 || design.bracelet?.columns === 5) &&
    !warmMetal(design.bandColor) &&
    !ceramicCenter(design.centerColor, design.bandColor) &&
    (lugStyle ?? design.lugStyle) === "tapered";
  const modeledTwoToneBack = usesModeledTwoToneCaseback(design);
  const depth = design.depth;
  const polished = design.bezel === "smooth";
  const chrono = design.kind === "chrono" || isRoundLeatherChrono(design);
  const outerR = CASE_R;
  const innerR = Math.min(0.71, Math.max(0.49, outerR * design.bezelFrac));
  const showAccent = Boolean(design.accent) && !(meshBand && design.accentWide);
  const meshDressBorder = warmGoldMesh || (meshBand && polished && showAccent);
  const accentOuterR = showAccent
    ? Math.min(outerR - 0.025, innerR + (design.accentWide ? 0.058 : meshDressBorder ? 0.028 : 0.034))
    : innerR;
  const casebackMap = useCanvasMap(design.caseback);
  const casebackRelief = useEngravingMaps(design.caseback);
  const greyDressPlate =
    greyDressCasebackWatch(design) || flutedDressFit || Boolean(casebackMap && design.bracelet && !meshBand);
  const hollowDressBack = greyDressPlate;
  const wideDressBack = flutedSteelBand || hollowDressBack;
  const dressCasebackZ = wideDressBack ? -0.22 + CASE_SIDE.casebackLift : CASE_SIDE.back + CASE_SIDE.casebackLift;
  const caseGeo = useMemo(
    () => latheProfile(caseProfile(polished, chrono, outerR, wideDressBack, hollowDressBack)),
    [polished, chrono, outerR, wideDressBack, hollowDressBack],
  );
  const crystalGeo = useMemo(() => latheProfile(crystalProfile(depth, innerR)), [depth, innerR]);
  const bezelGeo = useMemo(
    () =>
      polished
        ? slopedSmoothBezel(accentOuterR, outerR, chrono, meshBand && !meshDressBorder, meshDressBorder)
        : slopedFlutedBezel(innerR, outerR + 0.008),
    [polished, chrono, innerR, accentOuterR, outerR, meshBand, meshDressBorder],
  );
  const accentGeo = useMemo(
    () => (showAccent && design.accent ? slopedAccentRing(innerR, accentOuterR, design.accentWide) : null),
    [showAccent, design.accent, innerR, accentOuterR, design.accentWide],
  );
  const leatherWarmBack = Boolean(design.leather) && warmMetal(design.metal);

  useEffect(() => {
    return () => {
      caseGeo.dispose();
      crystalGeo.dispose();
      bezelGeo.dispose();
      accentGeo?.dispose();
    };
  }, [caseGeo, crystalGeo, bezelGeo, accentGeo]);

  const lip = 0.012;
  return (
    <group>
      <mesh geometry={caseGeo} rotation={[Math.PI / 2, 0, 0]}>
        <meshStandardMaterial
          color={design.metal}
          metalness={polished ? (mirrorSteel(design.metal) ? 0.94 : tintedMetal(design.metal) ? 0.68 : 0.74) : 0.68}
          roughness={polished ? (mirrorSteel(design.metal) ? 0.06 : tintedMetal(design.metal) ? 0.14 : 0.2) : 0.28}
          envMapIntensity={polished ? (mirrorSteel(design.metal) ? 0.72 : tintedMetal(design.metal) ? 0.45 : 0.3) : 0.28}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={bezelGeo} position={[0, 0, lip]}>
        {polished ? (
          <Polished color={design.metal} />
        ) : (
          <meshStandardMaterial color={design.metal} metalness={0.72} roughness={0.14} envMapIntensity={0.42} />
        )}
      </mesh>
      {design.bezelFace ? (
        <BezelInsertRing
          canvas={design.bezelFace}
          innerR={innerR}
          outerR={outerR * 0.968}
          chrono={chrono}
          z={lip}
        />
      ) : null}
      {accentGeo && showAccent && design.accent ? (
        <mesh geometry={accentGeo} position={[0, 0, lip + (design.accentWide ? 0.012 : 0.016)]}>
          <Polished color={design.accent} />
        </mesh>
      ) : null}
      {warmGoldMesh && !chrono ? (
        <group position={[0, 0, lip + 0.011]}>
          <mesh>
            <ringGeometry args={[innerR - 0.003, outerR + 0.002, 96]} />
            <meshStandardMaterial color={design.metal} metalness={0.78} roughness={0.16} envMapIntensity={0.38} />
          </mesh>
          <mesh position={[0, 0, 0.003]}>
            <ringGeometry args={[innerR - 0.001, innerR + 0.014, 96]} />
            <meshStandardMaterial color={design.accent ?? design.metal} metalness={0.8} roughness={0.14} envMapIntensity={0.42} />
          </mesh>
        </group>
      ) : null}
      {slotDial ? (
        <mesh position={[0, 0, lip + 0.016]} renderOrder={1}>
          <circleGeometry args={[Math.max(0.46, innerR - 0.006), 72]} />
          <meshStandardMaterial color={design.metal} metalness={0.72} roughness={0.18} envMapIntensity={0.38} />
        </mesh>
      ) : meshBand ? (
        <mesh position={[0, 0, lip + 0.016]} renderOrder={1}>
          <circleGeometry args={[Math.max(0.46, innerR - 0.006), 72]} />
          <meshStandardMaterial
            color={design.accent ?? design.metal}
            metalness={0.76}
            roughness={0.2}
            envMapIntensity={0.35}
          />
        </mesh>
      ) : (
        <mesh position={[0, 0, lip + 0.016]} renderOrder={1}>
          <circleGeometry args={[Math.max(0.46, innerR - 0.006), 72]} />
          <meshBasicMaterial color={design.dialColor} />
        </mesh>
      )}
      <group position={[0, 0, lip + 0.02]}>
        <BuiltDial design={design} radius={Math.max(0.44, innerR - (chrono ? 0.02 : 0.012))} />
      </group>
      {/* Subtle inner rehaut wall connecting dial edge to crystal seat */}
      <mesh position={[0, 0, lip + 0.034]}>
        <ringGeometry args={[innerR - 0.004, innerR + 0.005, 80]} />
        <meshStandardMaterial
          color={design.accent && (meshBand || !design.accentWide) ? design.accent : design.metal}
          roughness={0.32}
          metalness={0.45}
        />
      </mesh>
      <mesh geometry={crystalGeo} position={[0, 0, lip + 0.044]} rotation={[Math.PI / 2, 0, 0]} renderOrder={3}>
        <meshPhysicalMaterial
          color="#f5f9ff"
          transparent
          opacity={0.085}
          roughness={0.04}
          metalness={0.08}
          ior={1.77}
          reflectivity={0.95}
          clearcoat={1}
          clearcoatRoughness={0.04}
          depthWrite={false}
          envMapIntensity={1.15}
        />
      </mesh>
      {calvinKlein ? <CalvinKleinCaseHood z={0} metal={design.metal} bandWidth={bandWidth ?? WATCH_JOIN[design.kind].bandWidth} /> : null}
      {calvinKlein || calvinKleinCasual ? <CalvinKleinBezelScrews z={0.021} /> : null}
      {calvinKlein ? (
        <CalvinKleinCaseback z={CASE_SIDE.back + CASE_SIDE.casebackLift} />
      ) : leatherWarmBack ? (
        <CalvinKleinLeatherCaseback z={CASE_SIDE.back + CASE_SIDE.casebackLift} />
      ) : isBeringCeramicBracelet(design) && casebackMap ? (
        <PhotoInsetCaseback map={casebackMap} metal={design.metal} outerR={outerR} relief={casebackRelief} />
      ) : isBeringCeramicBracelet(design) ? (
        <BeringGlobeCaseback z={CASE_SIDE.back + CASE_SIDE.casebackLift} shellColor={design.metal} />
      ) : greyDressPlate ? (
        <FlutedDressCaseback
          z={dressCasebackZ}
          color={design.metal}
          photoMap={casebackMap}
          photoRelief={casebackRelief}
          brandCenter={modeledTwoToneBack}
          waterRatingBar={modeledTwoToneBack ? 5 : 10}
        />
      ) : casebackMap && !meshBand ? (
        chrono && design.leather ? (
          <PhotoInsetCaseback map={casebackMap} metal={design.metal} outerR={outerR} relief={casebackRelief} />
        ) : (
          <group position={[0, 0, dressCasebackZ]}>
            <mesh>
              <circleGeometry args={[CASE_SIDE.backRim, 72]} />
              <meshStandardMaterial
                color={tintedMetal(design.metal) ? "#d8dde3" : design.metal}
                metalness={0.78}
                roughness={0.2}
                envMapIntensity={0.28}
              />
            </mesh>
            <mesh position={[0, 0, 0.004]} rotation={[0, Math.PI, 0]}>
              <circleGeometry args={[CASE_SIDE.caseback * 0.94, 96]} />
              <EngravedMetalMaterial map={casebackMap} relief={casebackRelief} />
            </mesh>
          </group>
        )
      ) : meshBand && beringMeshDressBack(design) ? (
        <BeringGlobeCaseback
          z={CASE_SIDE.back + CASE_SIDE.casebackLift}
          shellColor={design.metal}
          tintedShell={Boolean(design.caseBandSplit || tintedMetal(design.metal))}
        />
      ) : warmGoldMesh ? (
        <WarmGoldMeshCaseback z={CASE_SIDE.back + CASE_SIDE.casebackLift} shellColor={design.metal} />
      ) : meshBand ? (
        <MeshDressCaseback
          z={CASE_SIDE.back + CASE_SIDE.casebackLift}
          shellColor={design.metal}
          twoTone={Boolean(design.caseBandSplit || tintedMetal(design.metal))}
        />
      ) : design.kind === "round" && design.bracelet && !meshBand && !design.leather ? (
        <FlutedDressCaseback z={dressCasebackZ} color={design.metal} brandCenter={modeledTwoToneBack} waterRatingBar={5} />
      ) : (
        <mesh position={[0, 0, dressCasebackZ]} renderOrder={2}>
          <circleGeometry args={[outerR * (wideDressBack ? 0.942 : CASE_SIDE.flank), 72]} />
          <meshStandardMaterial color={design.metal} metalness={0.78} roughness={0.22} envMapIntensity={0.28} side={THREE.DoubleSide} />
        </mesh>
      )}
      <RoundLugs
        style={lugStyle ?? design.lugStyle}
        metal={design.metal}
        bandWidth={bandWidth ?? WATCH_JOIN[chrono ? "chrono" : design.kind].bandWidth}
        compact={compactLugs}
        reach={meshBand && (lugStyle ?? design.lugStyle) === "hooded"}
        short={shortLugs || meshBand}
        meshDress={meshBand}
        ceramicBand={lugStyle === "integrated" && ceramicCenter(design.centerColor, design.bandColor) && design.bracelet?.columns === 3}
        flutedSteel={flutedSteelBand}
      />
      {chrono ? (
        <ChronoSide color={design.crownColor} face={design.crownFace} guarded={design.crownStyle === "guarded"} />
      ) : (
        <>
          {design.crownStyle === "guarded" ? <CrownGuards x={outerR - 0.02} color={design.metal} /> : null}
          <RoundCrown
            x={outerR - 0.02}
            color={design.crownColor}
            accent={null}
            cabochon={design.cabochon || design.crownStyle === "cabochon"}
            plain={design.crownStyle === "plain"}
          />
        </>
      )}
    </group>
  );
}

function calvinKleinHoodGeo(halfBand: number, dir: 1 | -1) {
  const shape = new THREE.Shape();
  const wideX = 0.635;
  const edgeX = halfBand + 0.04;
  shape.moveTo(-wideX, dir * 0.39);
  shape.quadraticCurveTo(-wideX * 0.9, dir * 0.66, -edgeX, dir * 0.835);
  shape.lineTo(edgeX, dir * 0.835);
  shape.quadraticCurveTo(wideX * 0.9, dir * 0.66, wideX, dir * 0.39);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.108, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 2 });
  geo.translate(0, 0, -0.09);
  geo.computeVertexNormals();
  return geo;
}

function CalvinKleinCaseHood({ z, metal, bandWidth }: { z: number; metal: string; bandWidth: number }) {
  const geos = useMemo(() => [calvinKleinHoodGeo(bandWidth / 2, 1), calvinKleinHoodGeo(bandWidth / 2, -1)], [bandWidth]);
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);
  return (
    <group position={[0, 0, z]}>
      {geos.map((geo, i) => (
        <mesh key={i} geometry={geo}>
          <meshStandardMaterial color={metal} metalness={0.82} roughness={0.22} envMapIntensity={0.42} />
        </mesh>
      ))}
    </group>
  );
}

function CalvinKleinBezelScrews({ z }: { z: number }) {
  const positions: [number, number][] = [
    [-0.49, 0.65], [0.49, 0.65], [-0.49, -0.65], [0.49, -0.65],
  ];
  return (
    <group>
      {positions.map(([x, y], index) => (
        <group key={index} position={[x, y, z]} rotation={[0, 0, (index % 2 ? 1 : -1) * 0.68]}>
          <mesh>
            <circleGeometry args={[0.025, 20]} />
            <meshStandardMaterial color="#cfd3d8" metalness={0.88} roughness={0.24} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0, 0.005]}>
            <boxGeometry args={[0.03, 0.004, 0.002]} />
            <meshStandardMaterial color="#585c62" metalness={0.5} roughness={0.45} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function useCanvasMap(canvas: HTMLCanvasElement | null) {
  const map = useMemo(() => {
    if (!canvas) return null;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
  }, [canvas]);
  useEffect(() => {
    return () => map?.dispose();
  }, [map]);
  return map;
}

function useEngravingMaps(canvas: HTMLCanvasElement | null, repeat?: [number, number]): EngravingMaps | null {
  const rx = repeat?.[0];
  const ry = repeat?.[1];
  const maps = useMemo(
    () => (canvas ? createEngravingMaps(canvas, rx && ry ? [rx, ry] : undefined) : null),
    [canvas, rx, ry],
  );
  useEffect(() => {
    return () => {
      maps?.bumpMap.dispose();
      maps?.roughnessMap.dispose();
    };
  }, [maps]);
  return maps;
}

function BezelInsertRing({
  canvas,
  innerR,
  outerR,
  chrono,
  z,
}: {
  canvas: HTMLCanvasElement;
  innerR: number;
  outerR: number;
  chrono: boolean;
  z: number;
}) {
  const map = useCanvasMap(canvas);
  const relief = useEngravingMaps(canvas);
  const geometry = useMemo(() => {
    const geo = new THREE.RingGeometry(innerR + 0.002, outerR, 96, 4);
    const pos = geo.attributes.position;
    const span = Math.max(0.01, outerR - innerR);
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      const t = Math.max(0, Math.min(1, (r - innerR) / span));
      const height = chrono
        ? t < 0.25
          ? 0.039
          : 0.039 - ((t - 0.25) / 0.75) * 0.024
        : t < 0.55
          ? 0.038 - (t / 0.55) * 0.004
          : 0.034 - ((t - 0.55) / 0.45) * 0.019;
      pos.setZ(i, height);
    }
    geo.computeVertexNormals();
    return geo;
  }, [innerR, outerR, chrono]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (!map) return null;
  return (
    <mesh geometry={geometry} position={[0, 0, z]}>
      <meshStandardMaterial
        map={map}
        bumpMap={relief?.bumpMap}
        bumpScale={0.008}
        roughnessMap={relief?.roughnessMap}
        roughness={0.28}
        metalness={0.18}
        envMapIntensity={0.75}
      />
    </mesh>
  );
}

function EngravedMetalMaterial({
  map,
  relief,
  side = THREE.FrontSide,
}: {
  map: THREE.Texture;
  relief: EngravingMaps | null;
  side?: THREE.Side;
}) {
  return (
    <meshStandardMaterial
      map={map}
      bumpMap={relief?.bumpMap}
      bumpScale={0.014}
      roughnessMap={relief?.roughnessMap}
      roughness={0.34}
      metalness={0.32}
      envMapIntensity={0.62}
      side={side}
    />
  );
}

function caseProfile(polished: boolean, _chrono = false, outerR = 0.745, broadBack = false, hollowCenter = false) {
  const back = broadBack ? -0.22 : CASE_SIDE.back;
  const flank = broadBack ? 0.942 : CASE_SIDE.flank;
  const lip = polished ? 0.94 : 0.92;
  if (broadBack) {
    const innerR = hollowCenter ? Math.max(0.14, CASE_SIDE.caseback * 0.78) : 0.01;
    return [
      new THREE.Vector2(innerR, back),
      new THREE.Vector2(outerR * flank, back),
      new THREE.Vector2(outerR * 0.975, -0.18),
      new THREE.Vector2(outerR * 0.995, -0.095),
      new THREE.Vector2(outerR, 0.004),
      new THREE.Vector2(outerR * lip, 0.042),
    ];
  }
  return [
    new THREE.Vector2(0.01, back),
    new THREE.Vector2(outerR * flank, back),
    new THREE.Vector2(outerR * ((0.93 + flank) / 2), -0.21),
    new THREE.Vector2(outerR * 0.93, -0.14),
    new THREE.Vector2(outerR * 0.985, -0.06),
    new THREE.Vector2(outerR, 0.004),
    new THREE.Vector2(outerR * lip, 0.042),
  ];
}

function crystalProfile(depth: number, radius = 0.625) {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const r = Math.max(0.004, t * radius);
    // Crisp flat sapphire crystal with slight edge chamfer
    const dome = (1 - t * t) * 0.01 * depth;
    points.push(new THREE.Vector2(r, dome));
  }
  return points;
}

function latheProfile(points: THREE.Vector2[]) {
  const geometry = new THREE.LatheGeometry(points, 72);
  geometry.computeVertexNormals();
  return geometry;
}

function slopedSmoothBezel(innerR: number, outerR: number, chrono: boolean, slim = false, dress = false) {
  const span = Math.max(0.02, outerR - innerR);
  const points = chrono
    ? [
        new THREE.Vector2(innerR, 0.018),
        new THREE.Vector2(innerR, 0.038),
        new THREE.Vector2(innerR + span * 0.25, 0.036),
        new THREE.Vector2(outerR, 0.01),
        new THREE.Vector2(outerR, -0.004),
      ]
    : dress
      ? [
          new THREE.Vector2(innerR, 0.006),
          new THREE.Vector2(innerR + span * 0.42, 0.016),
          new THREE.Vector2(innerR + span * 0.88, 0.014),
          new THREE.Vector2(outerR, 0.007),
          new THREE.Vector2(outerR, -0.004),
        ]
      : slim
        ? [
            new THREE.Vector2(innerR, 0.01),
            new THREE.Vector2(innerR + span * 0.1, 0.022),
            new THREE.Vector2(innerR + span * 0.62, 0.02),
            new THREE.Vector2(outerR, 0.009),
            new THREE.Vector2(outerR, -0.004),
          ]
        : [
          new THREE.Vector2(innerR, 0.016),
          new THREE.Vector2(innerR + span * 0.08, 0.036),
          new THREE.Vector2(innerR + span * 0.55, 0.032),
          new THREE.Vector2(outerR, 0.012),
          new THREE.Vector2(outerR, -0.004),
        ];
  const geo = new THREE.LatheGeometry(points.reverse(), 72);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function slopedAccentRing(innerR: number, outerR: number, wide: boolean) {
  const span = Math.max(0.012, outerR - innerR);
  const top = wide ? 0.042 : 0.026;
  const points = [
    new THREE.Vector2(innerR, 0.01),
    new THREE.Vector2(innerR, top),
    new THREE.Vector2(innerR + span * 0.65, top - 0.003),
    new THREE.Vector2(outerR, wide ? 0.022 : 0.016),
    new THREE.Vector2(outerR, 0.006),
  ];
  const geo = new THREE.LatheGeometry(points.reverse(), 72);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function slopedFlutedBezel(innerR: number, outerR: number) {
  const teeth = FLUTE.teeth;
  const steps = teeth * 2;
  const cut = FLUTE.cut;
  const positions: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  for (let i = 0; i < steps; i++) {
    const a0 = (i / steps) * Math.PI * 2;
    const a1 = ((i + 1) / steps) * Math.PI * 2;
    const p0 = i % 2 === 0;
    const p1 = (i + 1) % 2 === 0;
    const zIn0 = p0 ? 0.04 : 0.03;
    const zIn1 = p1 ? 0.04 : 0.03;
    const zOut0 = p0 ? 0.028 : 0.002;
    const zOut1 = p1 ? 0.028 : 0.002;
    const rOut0 = p0 ? outerR : outerR - cut;
    const rOut1 = p1 ? outerR : outerR - cut;
    const i0: [number, number, number] = [Math.cos(a0) * innerR, Math.sin(a0) * innerR, zIn0];
    const i1: [number, number, number] = [Math.cos(a1) * innerR, Math.sin(a1) * innerR, zIn1];
    const o0: [number, number, number] = [Math.cos(a0) * rOut0, Math.sin(a0) * rOut0, zOut0];
    const o1: [number, number, number] = [Math.cos(a1) * rOut1, Math.sin(a1) * rOut1, zOut1];
    pushTri(i0, o0, o1);
    pushTri(i0, o1, i1);
    const ib0: [number, number, number] = [i0[0], i0[1], 0.012];
    const ib1: [number, number, number] = [i1[0], i1[1], 0.012];
    pushTri(ib0, i0, i1);
    pushTri(ib0, i1, ib1);
    const ob0: [number, number, number] = [o0[0], o0[1], -0.006];
    const ob1: [number, number, number] = [o1[0], o1[1], -0.006];
    pushTri(o0, ob0, ob1);
    pushTri(o0, ob1, o1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function ceramicCenter(center: string, metal: string) {
  const dark = Number.parseInt(center.slice(1), 16);
  const light = Number.parseInt(metal.slice(1), 16);
  if (!Number.isFinite(dark) || !Number.isFinite(light)) return false;
  const luma = (value: number) => (((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255)) / 3;
  const red = (dark >> 16) & 255;
  const green = (dark >> 8) & 255;
  const blue = dark & 255;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return luma(dark) < 120 && luma(light) > luma(dark) + 40 && spread < 40;
}

function warmMetal(color: string) {
  const value = Number.parseInt(color.slice(1), 16);
  if (!Number.isFinite(value)) return false;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return red > blue + 24 && red > 140 && green > blue + 8;
}

function isBlueDial(color: string) {
  const value = Number.parseInt(color.replace("#", ""), 16);
  if (!Number.isFinite(value)) return false;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return blue > red * 1.15 && blue >= green;
}

function shiftHex(color: string, amount: number) {
  const value = Number.parseInt(color.slice(1), 16);
  if (!Number.isFinite(value)) return color;
  const channel = (shift: number) => {
    const next = ((value >> shift) & 255) + amount;
    return Math.max(0, Math.min(255, Math.round(next))).toString(16).padStart(2, "0");
  };
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

function mirrorSteel(color: string) {
  if (warmMetal(color) || tintedMetal(color)) return false;
  const value = Number.parseInt(color.slice(1), 16);
  if (!Number.isFinite(value)) return false;
  const luma = (((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255)) / 3;
  return luma > 205;
}

function tintedMetal(color: string) {
  if (warmMetal(color)) return true;
  const value = Number.parseInt(color.slice(1), 16);
  if (!Number.isFinite(value)) return false;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return blue > red + 32 && blue > green + 4 && blue > 80;
}

function Brushed({ color }: { color: string }) {
  const tinted = tintedMetal(color);
  const grain = useMemo(() => getBrushedMetalMaps(), []);
  return (
    <meshStandardMaterial
      color={color}
      bumpMap={grain?.bumpMap}
      bumpScale={0.004}
      roughnessMap={grain?.roughnessMap}
      metalness={tinted ? 0.52 : 0.72}
      roughness={tinted ? 0.42 : 0.48}
      envMapIntensity={tinted ? 0.14 : 0.34}
    />
  );
}

function Polished({ color }: { color: string }) {
  const warm = warmMetal(color);
  const blue = tintedMetal(color) && !warm;
  const chrome = mirrorSteel(color);
  const value = Number.parseInt(color.slice(1), 16);
  const luma = Number.isFinite(value) ? (((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255)) / 3 : 160;
  const pale = warm && luma > 200;
  return (
    <meshStandardMaterial
      color={color}
      metalness={chrome ? 0.94 : pale ? 0.46 : warm ? 0.56 : blue ? 0.32 : 0.72}
      roughness={chrome ? 0.06 : pale ? 0.4 : warm ? 0.3 : blue ? 0.26 : 0.22}
      envMapIntensity={chrome ? 0.72 : pale ? 0.1 : warm ? 0.16 : blue ? 0.12 : 0.22}
    />
  );
}

function weaveTexture(color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const value = Number.parseInt(color.slice(1), 16);
  const luma = Number.isFinite(value) ? (((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255)) / 3 : 160;
  const warm = warmMetal(color);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 128);
  ctx.lineCap = "butt";
  if (warm && luma > 150) {
    ctx.strokeStyle = "rgba(28,24,18,0.55)";
    ctx.lineWidth = 1.1;
    for (let x = 0; x <= 128; x += 2) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, 128);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    for (let y = 0; y <= 128; y += 5) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(128, y + 0.5);
      ctx.stroke();
    }
  } else {
    const pitch = MESH_WEAVE.pitch;
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = "#141414";
    for (let i = -32; i < 48; i += 1) {
      const x = i * pitch;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 64, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 64, 0);
      ctx.lineTo(x, 128);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.repeat.set(warm && luma > 150 ? 1.4 : MESH_WEAVE.repeatX, warm && luma > 150 ? 10 : MESH_WEAVE.repeatY);
  return texture;
}

function useWeave(color: string | null) {
  const map = useMemo(() => (color ? weaveTexture(color) : null), [color]);
  useEffect(() => () => map?.dispose(), [map]);
  return map;
}

function Steel({ color, roughness, env = 0.7 }: { color: string; roughness: number; env?: number }) {
  const warm = warmMetal(color);
  return (
    <meshPhysicalMaterial
      color={color}
      metalness={warm ? 0.54 : 0.84}
      roughness={warm ? Math.max(0.24, roughness) : roughness}
      clearcoat={0.32}
      clearcoatRoughness={0.28}
      envMapIntensity={warm ? 0.2 : env}
    />
  );
}

function scallopedCrown(teeth: number, outer: number, inner: number, depth: number) {
  const shape = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.5) / teeth) * Math.PI * 2;
    const a2 = ((i + 1) / teeth) * Math.PI * 2;
    const x0 = Math.cos(a0) * inner;
    const y0 = Math.sin(a0) * inner;
    if (i === 0) shape.moveTo(x0, y0);
    shape.quadraticCurveTo(Math.cos(a1) * outer, Math.sin(a1) * outer, Math.cos(a2) * inner, Math.sin(a2) * inner);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function ChronoSide({ color, face, guarded = false }: { color: string; face: HTMLCanvasElement | null; guarded?: boolean }) {
  const z = 0.012;
  const seat = CASE_R - 0.012;
  const showGuards = guarded || CHRONO_SIDE.guards;
  return (
    <group position={[0, 0, z]}>
      {showGuards ? (
        <>
          <mesh rotation={[0, 0, 0.1]}>
            <torusGeometry args={[CASE_R * 0.9, 0.034, 12, 20, 0.28]} />
            <Polished color={color} />
          </mesh>
          <mesh rotation={[0, 0, -0.38]}>
            <torusGeometry args={[CASE_R * 0.9, 0.034, 12, 20, 0.28]} />
            <Polished color={color} />
          </mesh>
        </>
      ) : null}
      {CHRONO_SIDE.pusher === "flat" ? (
        <>
          <FlatPusher angle={0.5} color={color} radius={seat} />
          <FlatPusher angle={-0.48} color={color} radius={seat} />
        </>
      ) : (
        <>
          <SideButton angle={0.4} color={color} radius={seat} />
          <SideButton angle={-0.4} color={color} radius={seat} />
        </>
      )}
      <ChronoCrown color={color} face={face} />
    </group>
  );
}

function FlatPusher({ angle, color, radius }: { angle: number; color: string; radius: number }) {
  return (
    <group position={[Math.cos(angle) * radius, Math.sin(angle) * radius, 0]} rotation={[0, 0, angle]}>
      <mesh position={[0.028, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[0.022, 0.026, 0.034, 20]} />
        <Polished color={color} />
      </mesh>
      <mesh position={[0.05, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[0.028, 0.022, 0.014, 20]} />
        <Polished color={color} />
      </mesh>
    </group>
  );
}

function SideButton({ angle, color, radius }: { angle: number; color: string; radius: number }) {
  return (
    <group position={[Math.cos(angle) * radius, Math.sin(angle) * radius, 0]} rotation={[0, 0, angle]}>
      <mesh position={[0.012, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[0.026, 0.03, 0.018, 20]} />
        <Polished color={color} />
      </mesh>
      <mesh position={[0.028, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[0.046, 0.04, 0.02, 28]} />
        <Polished color={color} />
      </mesh>
      <mesh position={[0.04, 0, 0]} rotation={[0, 0, -Math.PI / 2]} scale={[1, 0.32, 1]}>
        <sphereGeometry args={[0.046, 20, 12]} />
        <Polished color={color} />
      </mesh>
    </group>
  );
}

function ChronoCrown({ color, face }: { color: string; face: HTMLCanvasElement | null }) {
  const knurl = useMemo(() => scallopedCrown(Math.max(CASE_SIDE.crownFacets, 28), 0.066, 0.052, 0.05), []);
  const mark = useCanvasMap(face);
  useEffect(() => () => knurl.dispose(), [knurl]);
  return (
    <group position={[CASE_R - 0.02, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
      <mesh position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.022, 0.026, 0.03, 20]} />
        <Polished color={color} />
      </mesh>
      <mesh geometry={knurl} position={[0, 0.062, 0]}>
        <Steel color={color} roughness={0.2} />
      </mesh>
      <mesh position={[0, 0.096, 0]}>
        <cylinderGeometry args={[0.058, 0.06, 0.014, 32]} />
        <Polished color={color} />
      </mesh>
      {mark ? (
        <mesh position={[0, 0.105, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.05, 32]} />
          <meshBasicMaterial map={mark} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}

function CrownGuards({ color }: { x: number; color: string }) {
  return (
    <group position={[0, 0, (0.02 + CASE_SIDE.back) / 2]}>
      <mesh rotation={[0, 0, 0.1]}>
        <torusGeometry args={[CASE_R * 0.9, 0.034, 12, 20, 0.28]} />
        <Polished color={color} />
      </mesh>
      <mesh rotation={[0, 0, -0.38]}>
        <torusGeometry args={[CASE_R * 0.9, 0.034, 12, 20, 0.28]} />
        <Polished color={color} />
      </mesh>
    </group>
  );
}

function RoundLugs({
  style,
  metal,
  bandWidth,
  compact = false,
  reach = false,
  short = false,
  ceramicBand = false,
  flutedSteel = false,
  meshDress = false,
}: {
  style: LugStyle;
  metal: string;
  bandWidth: number;
  compact?: boolean;
  reach?: boolean;
  short?: boolean;
  ceramicBand?: boolean;
  flutedSteel?: boolean;
  meshDress?: boolean;
}) {
  const half = bandWidth / 2;
  const taperedGeo = useMemo(() => {
    const lugDepth = short ? 0.12 : flutedSteel ? 0.208 : compact ? 0.16 : 0.21;
    const shape = new THREE.Shape();
    if (short) {
      shape.moveTo(0, 0.52);
      shape.lineTo(0.042, 0.58);
      shape.quadraticCurveTo(0.036, 0.66, 0.012, 0.72);
      shape.quadraticCurveTo(0.004, 0.73, 0, 0.68);
    } else if (flutedSteel) {
      shape.moveTo(0, 0.36);
      shape.lineTo(0.24, 0.36);
      shape.quadraticCurveTo(0.15, 0.64, 0.056, 0.935);
      shape.quadraticCurveTo(0.024, 0.955, 0, 0.935);
    } else {
      shape.moveTo(0, 0.46);
      shape.lineTo(compact ? 0.12 : 0.16, 0.5);
      shape.quadraticCurveTo(compact ? 0.105 : 0.145, 0.76, compact ? 0.058 : 0.075, 0.925);
      shape.quadraticCurveTo(0.032, 0.955, 0, 0.935);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: lugDepth,
      bevelEnabled: true,
      bevelThickness: flutedSteel ? 0.005 : 0.012,
      bevelSize: flutedSteel ? 0.005 : 0.01,
      bevelSegments: 2,
    });
    geo.translate(0, 0, short ? -0.26 : flutedSteel ? -0.209 : -lugDepth);
    geo.computeVertexNormals();
    return geo;
  }, [compact, short, flutedSteel]);
  useEffect(() => () => taperedGeo.dispose(), [taperedGeo]);

  if (style === "center") {
    const lugW = Math.max(0.18, bandWidth * 0.34);
    return (
      <group>
        {[1, -1].map((dir) => (
          <group key={dir} position={[0, dir * 0.77, -0.08]}>
            <RoundedBox args={[lugW, 0.24, 0.08]} radius={0.022} smoothness={3}>
              <Polished color={metal} />
            </RoundedBox>
            <mesh rotation={[0, 0, Math.PI / 2]} position={[0, dir * 0.04, 0]}>
              <cylinderGeometry args={[0.026, 0.026, bandWidth * 0.92, 16]} />
              <Polished color={metal} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }
  if (style === "straight") {
    const xOff = half + 0.014;
    return (
      <group>
        {[1, -1].map((dir) => (
          <group key={dir}>
            {[-1, 1].map((side) => (
              <RoundedBox
                key={`${dir}-${side}`}
                args={[0.052, 0.28, 0.068]}
                radius={0.014}
                smoothness={2}
                position={[side * xOff, dir * 0.76, -0.092]}
              >
                <Polished color={metal} />
              </RoundedBox>
            ))}
            <mesh position={[0, dir * 0.855, -0.092]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.024, 0.024, bandWidth * 1.02, 16]} />
              <Polished color={metal} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }
  if (style === "integrated") {
    if (!ceramicBand) return null;
    const lugW = 0.036;
    const xOff = half + lugW * 0.42;
    return (
      <group>
        {[1, -1].map((dir) => (
          <group key={dir}>
            {[-1, 1].map((side) => (
              <RoundedBox
                key={`${dir}-${side}`}
                args={[lugW, 0.18, 0.064]}
                radius={0.008}
                smoothness={2}
                position={[side * xOff, dir * 0.7, -0.064]}
              >
                <Polished color={metal} />
              </RoundedBox>
            ))}
          </group>
        ))}
      </group>
    );
  }
  if (style === "hooded") {
    const hoodH = reach ? 0.04 : 0.08;
    const hoodY = reach ? 0.57 : 0.718;
    const hoodZ = reach ? -0.24 : -0.075;
    return (
      <group>
        {[1, -1].map((dir) => (
          <group key={dir}>
            <RoundedBox
              args={[bandWidth * (reach ? 1.02 : 0.98), hoodH, reach ? 0.036 : 0.042]}
              radius={0.008}
              smoothness={2}
              position={[0, dir * hoodY, hoodZ]}
            >
              <Polished color={metal} />
            </RoundedBox>
            {reach ? null : (
              <mesh position={[0, dir * 0.742, -0.075]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.028, 0.028, bandWidth * 1.02, 20]} />
                <Polished color={metal} />
              </mesh>
            )}
          </group>
        ))}
      </group>
    );
  }
  // Tapered sculpted watch horns (Watches #1, #3, #6)
  return (
    <group>
      {[1, -1].map((dir) =>
        [-1, 1].map((side) => (
          <group
            key={`${dir}-${side}`}
            position={[side * (meshDress ? half * 0.94 : short ? half * 0.98 : flutedSteel ? half * 0.995 : half * (compact ? 0.8 : 0.92)), 0, 0]}
            scale={[side, dir, 1]}
            rotation={[flutedSteel ? 0 : meshDress ? dir * -0.02 : dir * -0.04, 0, 0]}
          >
            <mesh geometry={taperedGeo}>
              {short && !meshDress ? <Polished color={metal} /> : <Brushed color={metal} />}
            </mesh>
          </group>
        )),
      )}
    </group>
  );
}

function RoundCrown({
  x,
  color,
  accent,
  cabochon,
  plain = false,
}: {
  x: number;
  color: string;
  accent: string | null;
  cabochon: boolean;
  plain?: boolean;
}) {
  const knurl = useMemo(() => {
    const teeth = 20;
    const steps = teeth * 2;
    const shape = new THREE.Shape();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const r = i % 2 === 0 ? 0.072 : 0.062;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    }
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.052,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -0.026);
    geo.rotateX(Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }, []);
  useEffect(() => () => knurl.dispose(), [knurl]);
  const crownColor = accent ?? color;
  return (
    <group position={[x, 0, plain ? -0.1 : (0.02 + CASE_SIDE.back) / 2]} rotation={[0, 0, -Math.PI / 2]}>
      {/* Crown tube / stem */}
      <mesh position={[0, plain ? 0.018 : 0.02, 0]}>
        <cylinderGeometry args={plain ? [0.024, 0.026, 0.036, 18] : [0.028, 0.03, 0.044, 18]} />
        {tintedMetal(color) || plain ? <Polished color={color} /> : <Steel color={color} roughness={0.28} />}
      </mesh>
      {plain ? (
        <group>
          <mesh position={[0, 0.05, 0]}>
            <cylinderGeometry args={[0.046, 0.046, 0.042, 28]} />
            <Polished color={crownColor} />
          </mesh>
          <mesh position={[0, 0.071, 0]} scale={[1, 0.25, 1]}>
            <sphereGeometry args={[0.046, 24, 14]} />
            <Polished color={crownColor} />
          </mesh>
        </group>
      ) : (
        <mesh geometry={knurl} position={[0, 0.056, 0]}>
          {accent || tintedMetal(color) ? <Polished color={crownColor} /> : <Steel color={color} roughness={0.2} />}
        </mesh>
      )}
      {cabochon ? (
        <mesh position={[0, 0.08, 0]} scale={[1, 0.62, 1]}>
          <sphereGeometry args={[0.045, 24, 16]} />
          <meshStandardMaterial color="#f8f6f0" roughness={0.14} metalness={0.04} />
        </mesh>
      ) : null}
    </group>
  );
}

function outlineReach(points: number[]) {
  let reach = 0;
  for (let i = 1; i < points.length; i += 2) reach = Math.max(reach, Math.abs(points[i]));
  return reach;
}

function SilhouetteCase({ design }: { design: WatchDesign }) {
  const dialMap = useCanvasMap(design.dial);
  const casebackMap = useCanvasMap(design.caseback);
  const casebackRelief = useEngravingMaps(design.caseback);
  const geo = useMemo(() => {
    const points = design.outline ?? [];
    const shape = new THREE.Shape();
    const scale = CASE_W / 2;
    shape.moveTo(points[0] * scale, points[1] * scale);
    for (let i = 2; i < points.length; i += 2) shape.lineTo(points[i] * scale, points[i + 1] * scale);
    shape.closePath();
    const extruded = new THREE.ExtrudeGeometry(shape, {
      depth: CASE_D,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.03,
      bevelSegments: 2,
      curveSegments: 2,
    });
    extruded.translate(0, 0, -CASE_D / 2);
    extruded.computeVertexNormals();
    return extruded;
  }, [design.outline]);
  useEffect(() => () => geo.dispose(), [geo]);
  const dialR = (CASE_W / 2) * Math.min(0.86, Math.max(0.45, design.bezelFrac || 0.72));
  const color = design.caseColor || design.metal;
  let crownX = CASE_W / 2;
  const points = design.outline ?? [];
  for (let i = 0; i < points.length; i += 2) crownX = Math.max(crownX, points[i] * (CASE_W / 2));
  return (
    <>
      <mesh geometry={geo}>
        <Polished color={color} />
      </mesh>
      <mesh position={[0, 0, CASE_D / 2 + 0.02]}>
        <circleGeometry args={[dialR, 72]} />
        {dialMap ? (
          <meshBasicMaterial map={dialMap} toneMapped={false} />
        ) : (
          <meshStandardMaterial color={design.dialColor} roughness={0.45} metalness={0.04} />
        )}
      </mesh>
      {design.crownStyle === "guarded" ? <CrownGuards x={crownX - 0.02} color={color} /> : null}
      {casebackMap ? (
        <mesh position={[0, 0, -(CASE_D / 2 + 0.01)]} rotation={[0, Math.PI, 0]}>
          <circleGeometry args={[dialR * 0.92, 64]} />
          <EngravedMetalMaterial map={casebackMap} relief={casebackRelief} />
        </mesh>
      ) : null}
      <RoundCrown x={crownX - 0.02} color={design.crownColor || color} accent={null} cabochon={design.cabochon} plain={design.crownStyle === "plain"} />
    </>
  );
}

function SquareCase({ design, alexandreChristieFit }: { parts: WatchParts; design: WatchDesign; alexandreChristieFit: boolean }) {
  const caseH = design.squareChrono ? CASE_W * SQUARE_MESH_PROFILE.caseHeight : Math.max(1.2, Math.min(1.85, CASE_W * Math.max(1, design.aspect)));
  const squareChrono = design.squareChrono;
  const dialMap = useCanvasMap(design.dial);
  const casebackMap = useCanvasMap(design.caseback);
  const casebackRelief = useEngravingMaps(design.caseback);
  const roundDial = !squareChrono && design.bezelFrac > 0.35 && design.bezelFrac < 0.84;
  const dialR = (Math.min(CASE_W, caseH) / 2) * (roundDial ? design.bezelFrac : 0.7);
  const chronoBezel = design.squareChrono && roundDial;
  const squareDialW = CASE_W * 0.9;
  const squareDialH = Math.min(caseH * 0.9, squareDialW / (292 / 297));
  const roundFacePhoto = Boolean(
    dialMap &&
      design.dial &&
      design.dial.width === design.dial.height &&
      design.bezelFrac > 0.35 &&
      design.bezelFrac < 0.92,
  );
  const roundInsetR = Math.min(CASE_W, caseH) * 0.5 * 0.9 * 0.96;
  return (
    <>
      <RoundedBox args={[CASE_W, caseH, CASE_D]} radius={0.09} smoothness={4} creaseAngle={0.4}>
        <Polished color={design.metal} />
      </RoundedBox>
      {squareChrono ? (
        <SquareChronoBezel color={design.metal} caseH={caseH} bezelFrac={SQUARE_MESH_PROFILE.dialFill} slim />
      ) : chronoBezel ? (
        <SquareChronoBezel color={design.metal} caseH={caseH} bezelFrac={design.bezelFrac} />
      ) : roundDial ? null : (
        <Bezel color={design.metal} caseH={caseH} />
      )}
      {squareChrono ? (
        dialMap ? (
          <SquareChronoInsetDial
            canvas={design.dial}
            width={squareDialW}
            height={squareDialH}
            z={CASE_D / 2 + 0.054}
            round={roundFacePhoto}
            roundR={roundInsetR}
          />
        ) : (
          <SquareChronoDial
            width={squareDialW}
            height={squareDialH}
            z={CASE_D / 2 + 0.058}
            face={design.dialColor}
            gold={design.accent || design.crownColor || design.metal}
          />
        )
      ) : (
        <mesh position={[0, 0, CASE_D / 2 + 0.02]}>
          {roundDial ? <circleGeometry args={[dialR, 72]} /> : <planeGeometry args={[CASE_W * 0.72, caseH * 0.74]} />}
          {dialMap ? (
            <meshBasicMaterial map={dialMap} toneMapped={false} />
          ) : (
            <meshStandardMaterial color={design.dialColor} roughness={0.42} metalness={0.04} />
          )}
        </mesh>
      )}
      {!squareChrono ? (
        <mesh position={[0, 0, CASE_D / 2 + 0.045]}>
          {roundDial ? <circleGeometry args={[dialR, 72]} /> : (
            <planeGeometry args={[CASE_W * 0.72, caseH * 0.74]} />
          )}
          <meshPhysicalMaterial
            color="#e7f2f6"
            transparent
            opacity={0.22}
            roughness={0.04}
            metalness={0.05}
            clearcoat={1}
            clearcoatRoughness={0.08}
          />
        </mesh>
      ) : null}
      {alexandreChristieFit ? null : (
      <mesh position={[0, 0, -(CASE_D / 2 + 0.008)]}>
        <boxGeometry args={squareChrono
          ? [CASE_W * 0.94, caseH * 0.9, 0.016]
          : [CASE_W * 0.88, caseH * 0.88, 0.018]} />
        <meshStandardMaterial
          color={design.metal}
          metalness={0.72}
          roughness={0.32}
        />
      </mesh>
      )}
      {squareChrono ? (
        <SquareChronoCaseback caseH={caseH} alexandreChristieFit={alexandreChristieFit} />
      ) : casebackMap ? (
      <mesh position={[0, 0, -(CASE_D / 2 + 0.02)]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[CASE_W * (squareChrono ? SQUARE_MESH_PROFILE.casebackFill : 0.62), caseH * (squareChrono ? SQUARE_MESH_PROFILE.casebackHeight : 0.62)]} />
          <EngravedMetalMaterial map={casebackMap} relief={casebackRelief} />
        </mesh>
      ) : (
        <PlainFace z={-(CASE_D / 2 + 0.018)} color="#c8ccd0" flip w={CASE_W * 0.58} h={caseH * 0.58} />
      )}
      {design.squareChrono ? (
        <SquareChronoSide color={design.crownColor || design.metal} cabochon={design.cabochon || design.crownStyle === "cabochon"} />
      ) : (
        <Crown color={design.crownColor || design.metal} />
      )}
    </>
  );
}

function SquareChronoCaseback({ caseH, alexandreChristieFit }: { caseH: number; alexandreChristieFit: boolean }) {
  const width = CASE_W * (alexandreChristieFit ? 0.995 : 0.9);
  const height = alexandreChristieFit ? caseH * 0.995 : caseH * 0.72;
  const ovalW = alexandreChristieFit ? Math.min(width, height) * 0.72 : width * 0.76;
  const ovalH = alexandreChristieFit ? ovalW : height * 0.76;
  return (
    <group position={[0, 0, -(CASE_D / 2 + 0.018)]} rotation={[0, Math.PI, 0]}>
      {/* Model the grey steel backplate and its raised inset instead of using the uploaded photo. */}
      <RoundedBox args={[width, height, 0.034]} radius={alexandreChristieFit ? 0.09 : 0.075} smoothness={5}>
        <meshStandardMaterial color="#8e9295" metalness={0.76} roughness={0.36} envMapIntensity={0.34} />
      </RoundedBox>
      <RoundedBox args={[width * (alexandreChristieFit ? 0.99 : 0.96), height * (alexandreChristieFit ? 0.99 : 0.94), 0.008]} radius={alexandreChristieFit ? 0.085 : 0.065} smoothness={5} position={[0, 0, 0.02]}>
        <meshStandardMaterial color="#aeb2b4" metalness={0.72} roughness={0.4} envMapIntensity={0.3} />
      </RoundedBox>
      {/* Raised oval medallion with concentric machined rims. */}
      <mesh position={[0, 0, 0.027]} scale={[ovalW, ovalH, 1]}>
        <circleGeometry args={[0.5, 72]} />
        <meshStandardMaterial color="#c0c3c5" metalness={0.78} roughness={0.32} />
      </mesh>
      <mesh position={[0, 0, 0.034]} scale={[ovalW, ovalH, 1]}>
        <ringGeometry args={[0.455, 0.5, 72]} />
        <meshStandardMaterial color="#666d71" metalness={0.82} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0, 0.036]} scale={[ovalW * 0.9, ovalH * 0.9, 1]}>
        <ringGeometry args={[0.48, 0.5, 72]} />
        <meshStandardMaterial color="#e0e2e3" metalness={0.8} roughness={0.26} />
      </mesh>
      <CasebackEngraving width={ovalW * 0.96} height={ovalH * 0.96} z={0.039} />
      <WatchEmblem size={0.18} color="#555d62" position={[0, 0.02, 0.045]} matte />
      {([-1, 1] as const).flatMap((x) => ([-1, 1] as const).map((y) => (
        <group key={`square-caseback-screw-${x}-${y}`} position={[x * width * 0.43, y * height * 0.39, 0.028]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.027, 0.027, 0.014, 20]} />
            <meshStandardMaterial color="#343a3e" metalness={0.84} roughness={0.26} />
          </mesh>
          <mesh position={[0, 0, 0.009]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.035, 0.006, 0.003]} />
            <meshStandardMaterial color="#d9dcde" metalness={0.86} roughness={0.22} />
          </mesh>
        </group>
      )))}
    </group>
  );
}

function CasebackEngraving({ width, height, z }: { width: number; height: number; z: number }) {
  const [texture, setTexture] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    if (typeof document === "undefined") return;
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const cx = 512;
    const cy = 256;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const ink = "#5c656b";
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 390, 200, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 348, 168, 0, 0, Math.PI * 2);
    ctx.stroke();
    const ring = "ALL STAINLESS STEEL   •   WR 3ATM   •   ALEXANDRE CHRISTIE   •   3039MC   •   SAPPHIRE   •   ";
    ctx.font = "600 22px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const ringRadiusX = 368;
    const ringRadiusY = 184;
    for (let i = 0; i < ring.length; i += 1) {
      const t = (i / ring.length) * Math.PI * 2 - Math.PI / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(t) * ringRadiusX, cy + Math.sin(t) * ringRadiusY);
      ctx.rotate(t + Math.PI / 2);
      ctx.fillText(ring[i], 0, 0);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(cx + 112, cy + 4);
    ctx.rotate(-Math.PI / 2);
    ctx.font = "600 25px Arial";
    ctx.fillText("ALEXANDRE CHRISTIE", 0, 0);
    ctx.restore();
    ctx.font = "500 17px Arial";
    ctx.fillText("CHRONOGRAPH  •  SWISS MOVEMENT", cx, cy + 148);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    setTexture(map);
    return () => map.dispose();
  }, []);
  if (!texture) return null;
  return (
    <mesh position={[0, 0, z]}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** Steel dress caseback from the Back photo (rose centre bracelets). */
function RoundDressPhotoCaseback({
  z,
  map,
  relief,
}: {
  z: number;
  map: THREE.Texture;
  relief: EngravingMaps | null;
}) {
  const disc = CASE_SIDE.caseback * 0.96;
  const steel = {
    color: "#b2b8be",
    metalness: 0.84,
    roughness: 0.17,
    envMapIntensity: 0.34,
    side: THREE.DoubleSide as THREE.Side,
  };
  return (
    <group position={[0, 0, z]} rotation={[0, Math.PI, 0]}>
      <mesh renderOrder={3}>
        <circleGeometry args={[CASE_SIDE.backRim, 96]} />
        <meshStandardMaterial {...steel} />
      </mesh>
      <mesh position={[0, 0, 0.003]} renderOrder={3}>
        <ringGeometry args={[disc * 1.01, CASE_SIDE.backRim * 0.985, 96]} />
        <meshStandardMaterial {...steel} color="#a5abb1" />
      </mesh>
      <mesh position={[0, 0, 0.007]} renderOrder={5}>
        <circleGeometry args={[disc, 96]} />
        <EngravedMetalMaterial map={map} relief={relief} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/** Round photo caseback. The disc sits flush in the back rim at the case rear plane. */
function PhotoInsetCaseback({
  map,
  metal,
  outerR,
  relief = null,
  tintedShell = false,
}: {
  map: THREE.Texture;
  metal: string;
  outerR: number;
  relief?: EngravingMaps | null;
  tintedShell?: boolean;
}) {
  const outerRim = outerR * CASE_SIDE.flank;
  const disc = CASE_SIDE.caseback * 0.94;
  const shell = tintedShell || tintedMetal(metal) ? metal : metal;
  const shellFinish = {
    color: shell,
    metalness: tintedShell || tintedMetal(metal) ? 0.66 : 0.78,
    roughness: tintedShell || tintedMetal(metal) ? 0.2 : 0.22,
    envMapIntensity: tintedShell || tintedMetal(metal) ? 0.34 : 0.26,
    side: THREE.DoubleSide as THREE.Side,
  };
  return (
    <group position={[0, 0, CASE_SIDE.back + CASE_SIDE.casebackLift]} rotation={[0, Math.PI, 0]}>
      <mesh>
        <circleGeometry args={[outerRim, 96]} />
        <meshStandardMaterial {...shellFinish} />
      </mesh>
      <mesh position={[0, 0, 0.002]}>
        <ringGeometry args={[disc * 1.002, outerRim * 0.998, 96]} />
        <meshStandardMaterial {...shellFinish} color={shiftHex(shell, -14)} />
      </mesh>
      <mesh position={[0, 0, 0.004]}>
        <ringGeometry args={[disc * 0.972, disc * 1.002, 96]} />
        <meshStandardMaterial color="#9ea3a8" metalness={0.8} roughness={0.26} envMapIntensity={0.28} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.007]} renderOrder={4}>
        <circleGeometry args={[disc, 96]} />
        <EngravedMetalMaterial map={map} relief={relief} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function beringMeshDressBack(design: WatchDesign) {
  return (
    !design.bracelet &&
    !design.leather &&
    !design.squareChrono &&
    (tintedMetal(design.metal) || isBlueMeshSteel(design.metal) || isCoolGreyMeshSteel(design.bandColor))
  );
}

/** BERING polar globe disc with rim specs and vertical wordmark (ceramic link + mesh dress). */
function BeringGlobeCaseback({ z, shellColor, tintedShell = false }: { z: number; shellColor: string; tintedShell?: boolean }) {
  const { map, relief } = useMemo(() => {
    const plate = paintBeringGlobeCasebackPlate();
    const texture = new THREE.CanvasTexture(plate);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
  return { map: texture, relief: createEngravingMaps(plate) };
  }, []);
  useEffect(
    () => () => {
      map.dispose();
      relief?.bumpMap.dispose();
      relief?.roughnessMap.dispose();
    },
    [map, relief],
  );
  const disc = CASE_SIDE.caseback;
  const shellFinish = {
    color: shellColor,
    metalness: tintedShell ? 0.64 : 0.76,
    roughness: tintedShell ? 0.22 : 0.24,
    envMapIntensity: tintedShell ? 0.34 : 0.28,
    side: THREE.DoubleSide as THREE.Side,
  };
  return (
    <group position={[0, 0, z]} rotation={[0, Math.PI, 0]}>
      <mesh>
        <circleGeometry args={[CASE_SIDE.backRim, 96]} />
        <meshStandardMaterial {...shellFinish} />
      </mesh>
      <mesh position={[0, 0, 0.003]}>
        <ringGeometry args={[disc * 1.004, CASE_SIDE.backRim * 0.984, 96]} />
        <meshStandardMaterial {...shellFinish} color={shiftHex(shellColor, -14)} />
      </mesh>
      <mesh position={[0, 0, 0.006]}>
        <ringGeometry args={[disc * 0.974, disc * 1.006, 96]} />
        <meshStandardMaterial color="#9ea4aa" metalness={0.82} roughness={0.26} envMapIntensity={0.3} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.009]}>
        <circleGeometry args={[disc * 0.974, 96]} />
        <EngravedMetalMaterial map={map} relief={relief} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/** Gold Milanese dress caseback: gold shell, brushed steel disc, BOSS-class center layout (modeled, not a photo). */
function WarmGoldMeshCaseback({ z, shellColor }: { z: number; shellColor: string }) {
  const [brushed, setBrushed] = useState<THREE.CanvasTexture | null>(null);
  const [label, setLabel] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const center = 512;
    const base = ctx.createRadialGradient(center, center, 12, center, center, 420);
    base.addColorStop(0, "#e4e6e8");
    base.addColorStop(0.55, "#d5d8dc");
    base.addColorStop(1, "#c4c9ce");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 120; i += 1) {
      const angle = (i / 120) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(center + Math.cos(angle) * 28, center + Math.sin(angle) * 28);
      ctx.lineTo(center + Math.cos(angle) * 408, center + Math.sin(angle) * 408);
      ctx.strokeStyle = i % 2 === 0 ? "rgba(255,255,255,0.18)" : "rgba(28,32,36,0.1)";
      ctx.lineWidth = i % 6 === 0 ? 3 : 1.5;
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 1.5;
    for (const radius of [372, 348, 324]) {
      ctx.beginPath();
      ctx.arc(center, center, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    setBrushed(texture);
    return () => texture.dispose();
  }, []);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const center = 512;
    ctx.clearRect(0, 0, 1024, 1024);
    const ink = "rgba(32,36,40,0.92)";
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    const arcText = (text: string, radius: number, centerAngle: number, font: string, reverse = false) => {
      ctx.font = font;
      const advances = [...text].map((character) => ctx.measureText(character).width);
      let cursor = -advances.reduce((sum, advance) => sum + advance, 0) / 2;
      for (let i = 0; i < text.length; i += 1) {
        const advance = advances[i];
        const angle = centerAngle + (cursor + advance / 2) / radius;
        ctx.save();
        ctx.translate(center + Math.cos(angle) * radius, center + Math.sin(angle) * radius);
        ctx.rotate(angle + Math.PI / 2 + (reverse ? Math.PI : 0));
        ctx.fillText(text[i], 0, 0);
        ctx.restore();
        cursor += advance;
      }
    };
    for (const radius of [438, 412, 388]) {
      ctx.lineWidth = radius === 438 ? 2 : 1.2;
      ctx.strokeStyle = "rgba(40,44,48,0.35)";
      ctx.beginPath();
      ctx.arc(center, center, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    arcText("ALL STAINLESS STEEL", 430, -Math.PI / 2, "500 26px Arial");
    arcText("WATER RESISTANT 5 BAR", 430, Math.PI / 2, "500 26px Arial", true);
  const hexY = center - 62;
  const hexR = 26;
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = ink;
  ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const angle = (Math.PI / 3) * i - Math.PI / 2;
      const px = center + Math.cos(angle) * hexR;
      const py = hexY + Math.sin(angle) * hexR;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  ctx.font = "600 78px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("BOSS", center, center + 18);
  ctx.font = "400 14px Arial";
  ctx.fillStyle = "rgba(40,44,48,0.62)";
  ctx.fillText("13650049", center - 2, center + 82);
  ctx.fillText("316L", center + 48, center + 82);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    setLabel(texture);
    return () => texture.dispose();
  }, []);
  const disc = CASE_SIDE.caseback;
  const shellFinish = {
    color: shellColor,
    metalness: 0.7,
    roughness: 0.2,
    envMapIntensity: 0.36,
    side: THREE.DoubleSide as THREE.Side,
  };
  return (
    <group position={[0, 0, z]} rotation={[0, Math.PI, 0]}>
      <mesh>
        <circleGeometry args={[CASE_SIDE.backRim, 96]} />
        <meshStandardMaterial {...shellFinish} />
      </mesh>
      <mesh position={[0, 0, 0.003]}>
        <ringGeometry args={[disc * 1.01, CASE_SIDE.backRim * 0.985, 96]} />
        <meshStandardMaterial {...shellFinish} color={shiftHex(shellColor, -14)} />
      </mesh>
      <mesh position={[0, 0, 0.006]}>
        <ringGeometry args={[disc * 0.988, disc * 1.012, 96]} />
        <meshStandardMaterial color="#b8bcc0" metalness={0.84} roughness={0.22} envMapIntensity={0.32} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.008]}>
        <circleGeometry args={[disc * 0.986, 96]} />
        <meshStandardMaterial map={brushed ?? undefined} color="#f4f6f8" metalness={0.8} roughness={0.24} side={THREE.DoubleSide} />
      </mesh>
      {label ? (
        <mesh position={[0, 0, 0.011]}>
          <circleGeometry args={[disc * 0.97, 96]} />
          <EngravedMetalMaterial map={label} relief={null} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
    </group>
  );
}

/** Modeled mesh caseback (blue shell + raised steel disc) when the back photo is missing. */
function MeshDressCaseback({ z, shellColor, twoTone }: { z: number; shellColor: string; twoTone: boolean }) {
  const [brushed, setBrushed] = useState<THREE.CanvasTexture | null>(null);
  const [label, setLabel] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const center = 512;
    const base = ctx.createRadialGradient(center, center, 8, center, center, 430);
    base.addColorStop(0, "#d4d4d4");
    base.addColorStop(0.55, "#c8c8c8");
    base.addColorStop(1, "#b8b8b8");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 72; i += 1) {
      const angle = (i / 72) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(center + Math.cos(angle) * 24, center + Math.sin(angle) * 24);
      ctx.lineTo(center + Math.cos(angle) * 418, center + Math.sin(angle) * 418);
      ctx.strokeStyle = i % 3 === 0 ? "rgba(255,255,255,0.16)" : "rgba(30,30,30,0.1)";
      ctx.lineWidth = i % 4 === 0 ? 4 : 2;
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    setBrushed(texture);
    return () => texture.dispose();
  }, []);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const center = 512;
    ctx.clearRect(0, 0, 1024, 1024);
    ctx.fillStyle = "rgba(42,46,50,0.86)";
    ctx.font = "500 26px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const arcText = (text: string, radius: number, centerAngle: number) => {
      const advances = [...text].map((character) => ctx.measureText(character).width);
      let cursor = -advances.reduce((sum, advance) => sum + advance, 0) / 2;
      for (let i = 0; i < text.length; i += 1) {
        const advance = advances[i];
        const angle = centerAngle + (cursor + advance / 2) / radius;
        ctx.save();
        ctx.translate(center + Math.cos(angle) * radius, center + Math.sin(angle) * radius);
        ctx.rotate(angle + Math.PI / 2);
        ctx.fillText(text[i], 0, 0);
        ctx.restore();
        cursor += advance;
      }
    };
    arcText("STAINLESS STEEL", 392, -Math.PI / 4);
    arcText("WATER RESISTANT 3 ATM", 392, (Math.PI * 3) / 4);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    setLabel(texture);
    return () => texture.dispose();
  }, []);
  const shell = twoTone ? shellColor : "#a0a0a0";
  const shellFinish = {
    color: shell,
    metalness: twoTone ? 0.64 : 0.5,
    roughness: twoTone ? 0.2 : 0.32,
    envMapIntensity: twoTone ? 0.34 : 0.2,
    side: THREE.DoubleSide as THREE.Side,
  };
  const disc = CASE_SIDE.caseback;
  return (
    <group position={[0, 0, z]} rotation={[0, Math.PI, 0]}>
      <mesh>
        <circleGeometry args={[CASE_SIDE.backRim, 96]} />
        <meshStandardMaterial {...shellFinish} />
      </mesh>
      <mesh position={[0, 0, 0.003]}>
        <ringGeometry args={[disc * 1.008, CASE_SIDE.backRim * 0.982, 96]} />
        <meshStandardMaterial {...shellFinish} color={shiftHex(shell, -16)} />
      </mesh>
      <mesh position={[0, 0, 0.006]}>
        <ringGeometry args={[disc * 0.988, disc * 1.008, 96]} />
        <meshStandardMaterial color="#8e9296" metalness={0.82} roughness={0.28} envMapIntensity={0.3} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.008]}>
        <circleGeometry args={[disc * 0.988, 96]} />
        <meshStandardMaterial map={brushed ?? undefined} color={brushed ? "#ffffff" : "#c4c8cc"} metalness={0.76} roughness={0.28} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.011]}>
        <ringGeometry args={[disc * 0.84, disc * 0.9, 96]} />
        <meshStandardMaterial color="#7a8086" metalness={0.84} roughness={0.24} envMapIntensity={0.32} side={THREE.DoubleSide} />
      </mesh>
      {label ? (
        <mesh position={[0, 0, 0.013]}>
          <circleGeometry args={[disc * 0.9, 96]} />
          <meshBasicMaterial map={label} transparent toneMapped={false} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
    </group>
  );
}

/** Brushed steel back with arc specs on the outer rim; the Back photo trains detection only. */
function paintTwoToneDressCasebackLabel(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const center = 512;
  ctx.clearRect(0, 0, 1024, 1024);
  const ink = "rgba(34,38,42,0.9)";
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  const arcText = (text: string, radius: number, centerAngle: number, font: string, reverse = false) => {
    ctx.font = font;
    const advances = [...text].map((character) => ctx.measureText(character).width);
    let cursor = -advances.reduce((sum, advance) => sum + advance, 0) / 2;
    for (let i = 0; i < text.length; i += 1) {
      const advance = advances[i];
      const angle = centerAngle + (cursor + advance / 2) / radius;
      ctx.save();
      ctx.translate(center + Math.cos(angle) * radius, center + Math.sin(angle) * radius);
      ctx.rotate(angle + Math.PI / 2 + (reverse ? Math.PI : 0));
      ctx.fillText(text[i], 0, 0);
      ctx.restore();
      cursor += advance;
    }
  };
  arcText("SAPPHIRE CRYSTAL", 452, (Math.PI * 5) / 4, "600 42px Arial");
  arcText("STAINLESS STEEL", 452, -Math.PI / 4, "600 42px Arial");
  arcText("WATER-RESISTANT 5bar (50m / 165ft)", 452, Math.PI / 2, "500 34px Arial", true);
  ctx.font = "700 92px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("TISSOT", center, center - 58);
  ctx.font = "600 48px Arial";
  ctx.fillText("1853", center, center + 6);
  const roseY = center + 78;
  ctx.lineWidth = 2.2;
  for (const scale of [1, 0.72, 0.48]) {
    ctx.beginPath();
    for (let petal = 0; petal < 8; petal += 1) {
      const angle = (petal / 8) * Math.PI * 2 - Math.PI / 2;
      const px = center + Math.cos(angle) * 34 * scale;
      const py = roseY + Math.sin(angle) * 22 * scale;
      if (petal === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }
}

let cachedTwoToneDressBrushed: THREE.CanvasTexture | null = null;
let cachedTwoToneDressLabel: THREE.CanvasTexture | null = null;
let cachedTwoToneDressBump: EngravingMaps | null = null;

function twoToneDressCasebackTextures() {
  if (typeof document === "undefined") return { brushed: null as THREE.CanvasTexture | null, label: null, bump: null };
  if (!cachedTwoToneDressBrushed) {
    const brushedCanvas = document.createElement("canvas");
    brushedCanvas.width = 1024;
    brushedCanvas.height = 1024;
    const ctx = brushedCanvas.getContext("2d");
    if (ctx) {
      const center = 512;
      const base = ctx.createRadialGradient(center, center, 10, center, center, 430);
      base.addColorStop(0, "#d8dadd");
      base.addColorStop(0.55, "#cfd3d7");
      base.addColorStop(1, "#c2c7cc");
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 100; i += 1) {
        const angle = (i / 100) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(center + Math.cos(angle) * 24, center + Math.sin(angle) * 24);
        ctx.lineTo(center + Math.cos(angle) * 418, center + Math.sin(angle) * 418);
        ctx.strokeStyle = i % 2 === 0 ? "rgba(255,255,255,0.22)" : "rgba(36,40,44,0.11)";
        ctx.lineWidth = i % 5 === 0 ? 3.5 : 2;
        ctx.stroke();
      }
    }
    cachedTwoToneDressBrushed = new THREE.CanvasTexture(brushedCanvas);
    cachedTwoToneDressBrushed.colorSpace = THREE.SRGBColorSpace;
    cachedTwoToneDressBrushed.needsUpdate = true;
  }
  if (!cachedTwoToneDressLabel) {
    const labelCanvas = document.createElement("canvas");
    labelCanvas.width = 1024;
    labelCanvas.height = 1024;
    paintTwoToneDressCasebackLabel(labelCanvas);
    cachedTwoToneDressLabel = new THREE.CanvasTexture(labelCanvas);
    cachedTwoToneDressLabel.colorSpace = THREE.SRGBColorSpace;
    cachedTwoToneDressLabel.needsUpdate = true;
    cachedTwoToneDressBump = createEngravingMaps(labelCanvas);
  }
  return { brushed: cachedTwoToneDressBrushed, label: cachedTwoToneDressLabel, bump: cachedTwoToneDressBump };
}

/** Modeled steel caseback for two-tone 5-link dress watches (Tissot Bellissima class). */
function TwoToneDressCaseback({ z }: { z: number }) {
  const { brushed, label, bump } = useMemo(() => twoToneDressCasebackTextures(), []);
  const disc = CASE_SIDE.caseback;
  const steelShell = { color: "#b4bac0", metalness: 0.82, roughness: 0.18, envMapIntensity: 0.34, side: THREE.DoubleSide as THREE.Side };
  return (
    <group position={[0, 0, z]} rotation={[0, Math.PI, 0]}>
      <mesh renderOrder={3}>
        <circleGeometry args={[CASE_SIDE.backRim, 96]} />
        <meshStandardMaterial {...steelShell} />
      </mesh>
      <mesh position={[0, 0, 0.003]} renderOrder={3}>
        <ringGeometry args={[disc * 1.008, CASE_SIDE.backRim * 0.98, 96]} />
        <meshStandardMaterial {...steelShell} color="#a8aeb4" />
      </mesh>
      <mesh position={[0, 0, 0.006]} renderOrder={4}>
        <circleGeometry args={[disc * 0.92, 96]} />
        <meshStandardMaterial map={brushed ?? undefined} color="#eef1f4" metalness={0.78} roughness={0.26} side={THREE.DoubleSide} />
      </mesh>
      {label ? (
        <mesh position={[0, 0, 0.011]} renderOrder={5}>
          <circleGeometry args={[disc * 0.9, 96]} />
          <EngravedMetalMaterial map={label} relief={bump} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
    </group>
  );
}

/** Grey border, brushed centre, optional Back photo or arc specs (dress steel casebacks). */
function FlutedDressCaseback({
  z,
  color,
  shellColor = null,
  photoMap = null,
  photoRelief = null,
  brandCenter = false,
  waterRatingBar = 10,
}: {
  z: number;
  color: string;
  shellColor?: string | null;
  photoMap?: THREE.Texture | null;
  photoRelief?: EngravingMaps | null;
  brandCenter?: boolean;
  waterRatingBar?: number;
}) {
  const tintedShell = Boolean(shellColor);
  const shell = shellColor ?? "#a0a0a0";
  const shellStep = tintedShell ? shiftHex(shell, -18) : "#9b9b9b";
  const [engraving, setEngraving] = useState<THREE.CanvasTexture | null>(null);
  const [brushed, setBrushed] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const center = 512;
    const base = ctx.createRadialGradient(center, center, 8, center, center, 470);
    base.addColorStop(0, "#cccccc");
    base.addColorStop(0.52, "#c3c3c3");
    base.addColorStop(0.86, "#bcbcbc");
    base.addColorStop(1, "#b2b2b2");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 96; i += 1) {
      const angle = (i / 96) * Math.PI * 2;
      const variation = Math.sin(i * 12.9898) * 2.8;
      ctx.beginPath();
      ctx.moveTo(center + Math.cos(angle) * 18, center + Math.sin(angle) * 18);
      ctx.lineTo(center + Math.cos(angle) * (452 + variation), center + Math.sin(angle) * (452 + variation));
      ctx.strokeStyle = i % 3 === 0 ? "rgba(255,255,255,0.2)" : "rgba(40,40,40,0.13)";
      ctx.lineWidth = i % 5 === 0 ? 5 : 3;
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    setBrushed(texture);
    return () => texture.dispose();
  }, []);
  useEffect(() => {
    if (photoMap) {
      setEngraving(null);
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const center = 512;
    ctx.clearRect(0, 0, 1024, 1024);
    ctx.strokeStyle = "rgba(45,45,45,0.58)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(center, center, 446, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(40,40,40,0.9)";
    ctx.font = "600 55px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const arcText = (text: string, radius: number, centerAngle: number, reverse = false) => {
      const advances = [...text].map((character) => ctx.measureText(character).width);
      let cursor = -advances.reduce((sum, advance) => sum + advance, 0) / 2;
      for (let i = 0; i < text.length; i += 1) {
        const advance = advances[i];
        const angle = centerAngle + (cursor + advance / 2) / radius;
        ctx.save();
        ctx.translate(center + Math.cos(angle) * radius, center + Math.sin(angle) * radius);
        ctx.rotate(angle + Math.PI / 2 + (reverse ? Math.PI : 0));
        ctx.fillText(text[i], 0, 0);
        ctx.restore();
        cursor += advance;
      }
    };
    arcText("SAPPHIRE CRYSTAL", 458, (Math.PI * 5) / 4);
    arcText("STAINLESS STEEL", 458, -Math.PI / 4);
    const depth =
      waterRatingBar <= 5 ? "WATER-RESISTANT 5bar (50m / 165ft)" : "WATER-RESISTANT 10bar (100m / 330ft)";
    arcText(depth, 458, Math.PI / 2, true);
    if (brandCenter) {
      ctx.font = "700 88px Arial";
      ctx.fillText("TISSOT", center, center - 62);
      ctx.font = "600 46px Arial";
      ctx.fillText("1853", center, center + 8);
      const roseY = center + 82;
      ctx.lineWidth = 2;
      for (const scale of [1, 0.72, 0.48]) {
        ctx.beginPath();
        for (let petal = 0; petal < 8; petal += 1) {
          const angle = (petal / 8) * Math.PI * 2 - Math.PI / 2;
          const px = center + Math.cos(angle) * 34 * scale;
          const py = roseY + Math.sin(angle) * 22 * scale;
          if (petal === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    setEngraving(texture);
    return () => texture.dispose();
  }, [brandCenter, photoMap, waterRatingBar]);
  const shellFinish = {
    color: shell,
    metalness: tintedShell ? 0.64 : 0.5,
    roughness: tintedShell ? 0.2 : 0.32,
    envMapIntensity: tintedShell ? 0.34 : 0.2,
    side: THREE.DoubleSide as THREE.Side,
  };
  return (
    <group position={[0, 0, z]} rotation={[0, Math.PI, 0]}>
      <mesh>
        <circleGeometry args={[CASE_SIDE.backRim, 96]} />
        {tintedShell ? (
          <meshStandardMaterial {...shellFinish} />
        ) : (
          <meshBasicMaterial color="#a0a0a0" toneMapped={false} side={THREE.DoubleSide} />
        )}
      </mesh>
      <mesh position={[0, 0, 0.004]}>
        <ringGeometry args={[CASE_SIDE.caseback * 0.91, CASE_SIDE.backRim * 0.96, 96]} />
        {tintedShell ? (
          <meshStandardMaterial {...shellFinish} color={shellStep} />
        ) : (
          <meshBasicMaterial color="#9b9b9b" toneMapped={false} side={THREE.DoubleSide} />
        )}
      </mesh>
      <mesh position={[0, 0, 0.007]}>
        <ringGeometry args={[CASE_SIDE.caseback * 0.885, CASE_SIDE.caseback * 0.91, 96]} />
        <meshBasicMaterial color={tintedShell ? "#8a9098" : "#858585"} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.006]} renderOrder={4}>
        <circleGeometry args={[CASE_SIDE.caseback * 0.91, 96]} />
        <meshBasicMaterial map={brushed ?? undefined} color={brushed ? "#ffffff" : "#b9bec2"} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      {photoMap ? (
        <mesh position={[0, 0, 0.01]} renderOrder={6}>
          <circleGeometry args={[CASE_SIDE.caseback * 0.89, 96]} />
          {photoRelief ? (
            <EngravedMetalMaterial map={photoMap} relief={photoRelief} side={THREE.DoubleSide} />
          ) : (
            <meshBasicMaterial map={photoMap} toneMapped={false} side={THREE.DoubleSide} />
          )}
        </mesh>
      ) : engraving ? (
        <mesh position={[0, 0, 0.009]} renderOrder={5}>
          <circleGeometry args={[CASE_SIDE.backRim * 0.96, 96]} />
          <meshBasicMaterial map={engraving} transparent toneMapped={false} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
    </group>
  );
}

function TissotBalladeClaspMark({ width, height, z }: { width: number; height: number; z: number }) {
  const [texture, setTexture] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(53,58,62,0.78)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 82px Arial";
    ctx.fillText("TISSOT", 384, 103);
    ctx.font = "600 48px Arial";
    ctx.fillText("1853", 384, 182);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    setTexture(map);
    return () => map.dispose();
  }, []);
  if (!texture) return null;
  return (
    <mesh position={[0, 0, z]}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

function SquareChronoSide({ color }: { color: string; cabochon: boolean }) {
  const knurl = useMemo(() => scallopedCrown(36, 0.062, 0.052, 0.048), []);
  useEffect(() => () => knurl.dispose(), [knurl]);
  const dark = "#141618";
  return (
    <group position={[CASE_W / 2 - 0.01, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
      {[-1, 1].map((side) => (
        <group key={`chrono-pusher-${side}`} position={[side * 0.118, 0.07, 0]}>
          <RoundedBox args={[0.09, 0.028, 0.042]} radius={0.01} smoothness={3}>
            <meshStandardMaterial color={color} metalness={0.72} roughness={0.32} />
          </RoundedBox>
          <RoundedBox args={[0.078, 0.022, 0.034]} radius={0.008} smoothness={3} position={[0, 0.016, 0]}>
            <meshStandardMaterial color={dark} metalness={0.7} roughness={0.28} />
          </RoundedBox>
        </group>
      ))}
      <mesh position={[0, 0.028, 0]}>
        <cylinderGeometry args={[0.028, 0.03, 0.04, 20]} />
        <meshStandardMaterial color={dark} metalness={0.78} roughness={0.24} />
      </mesh>
      <mesh geometry={knurl} position={[0, 0.062, 0]}>
        <meshStandardMaterial color={dark} metalness={0.8} roughness={0.22} />
      </mesh>
      <mesh position={[0, 0.09, 0]}>
        <cylinderGeometry args={[0.034, 0.034, 0.01, 28]} />
        <meshStandardMaterial color="#0c0e12" metalness={0.55} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.098, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.026, 28]} />
        <meshPhysicalMaterial color="#1a3f8a" roughness={0.16} metalness={0.08} clearcoat={1} clearcoatRoughness={0.06} />
      </mesh>
    </group>
  );
}

function mixDialHex(hex: string, toward: number, amount: number) {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  if (!Number.isFinite(value)) return hex;
  const mix = (channel: number) => Math.round(channel + (toward - channel) * amount);
  const red = mix((value >> 16) & 255);
  const green = mix((value >> 8) & 255);
  const blue = mix(value & 255);
  return `#${((1 << 24) + (red << 16) + (green << 8) + blue).toString(16).slice(1)}`;
}

function useSquareChronoFace(face: string, gold: string) {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = face;
    ctx.fillRect(0, 0, 1024, 1024);
    const light = mixDialHex(face, 255, 0.18);
    const dark = mixDialHex(face, 0, 0.22);
    ctx.save();
    ctx.translate(512, 512);
    for (let index = 0; index < 96; index += 1) {
      ctx.rotate((Math.PI * 2) / 96);
      ctx.fillStyle = index % 2 === 0 ? light : dark;
      ctx.fillRect(48, -2, 430, 4);
    }
    ctx.restore();
    ctx.strokeStyle = gold;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(512, 512, 430, 0, Math.PI * 2);
    ctx.stroke();
    const registers = [
      [512 + 210, 512],
      [512, 512 + 210],
      [512 - 210, 512],
    ];
    for (const [x, y] of registers) {
      ctx.fillStyle = mixDialHex(face, 0, 0.28);
      ctx.beginPath();
      ctx.arc(x, y, 118, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = gold;
      ctx.lineWidth = 8;
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }, [face, gold]);
}

function dialLuma(hex: string) {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  if (!Number.isFinite(value)) return 128;
  return (((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255)) / 3;
}

function ChronoRegister({
  x,
  y,
  radius,
  ring,
  registerFace,
}: {
  x: number;
  y: number;
  radius: number;
  ring: string;
  registerFace: string;
}) {
  return (
    <group position={[x, y, 0.009]}>
      <mesh renderOrder={2}>
        <circleGeometry args={[radius, 32]} />
        <meshStandardMaterial color={registerFace} roughness={0.46} metalness={0.05} />
      </mesh>
      <mesh renderOrder={3}>
        <ringGeometry args={[radius * 0.92, radius, 32]} />
        <meshStandardMaterial color={ring} metalness={0.72} roughness={0.3} />
      </mesh>
      <mesh position={[radius * 0.22, radius * 0.12, 0.005]} rotation={[0, 0, 0.55]} renderOrder={3}>
        <boxGeometry args={[0.007, radius * 0.62, 0.004]} />
        <meshStandardMaterial color="#1e2228" />
      </mesh>
    </group>
  );
}

/** Square chrono dial built from geometry; colors come from the photo read, not a pasted face texture. */
function SquareChronoBuiltDial({
  design,
  width,
  height,
  z,
}: {
  design: WatchDesign;
  width: number;
  height: number;
  z: number;
}) {
  const marker = markerInk(design.dialColor);
  const ringMetal = design.metal;
  const ring = design.accent && !warmMetal(design.accent) ? design.accent : ringMetal;
  const faceMap = useSquareChronoFace(design.dialColor, ringMetal);
  const rim = Math.min(width, height) * 0.46;
  const registerFace = dialLuma(design.dialColor) < 118 ? "#f2f3f1" : mixDialHex(design.dialColor, 0, 0.22);
  const secondHand = design.accent && dialLuma(design.accent) > 40 && !warmMetal(design.accent) ? design.accent : "#c23b3b";
  const registerAngles = [-Math.PI / 2, Math.PI, Math.PI / 2];
  return (
    <group position={[0, 0, z]}>
      <mesh renderOrder={1}>
        <planeGeometry args={[width * 0.96, height * 0.96]} />
        {faceMap ? (
          <meshBasicMaterial map={faceMap} toneMapped={false} />
        ) : (
          <meshStandardMaterial color={design.dialColor} roughness={0.47} metalness={0.03} />
        )}
      </mesh>
      <mesh position={[0, 0, 0.004]} renderOrder={2}>
        <ringGeometry args={[rim * 0.9, rim * 0.98, 64]} />
        <meshStandardMaterial color={ringMetal} metalness={0.78} roughness={0.26} />
      </mesh>
      {Array.from({ length: 12 }, (_, index) => {
        const angle = (index / 12) * Math.PI * 2 - Math.PI / 2;
        const major = index % 3 === 0;
        const reach = rim * (major ? 0.88 : 0.92);
        const tickLen = major ? width * 0.055 : width * 0.03;
        return (
          <mesh
            key={index}
            position={[Math.cos(angle) * reach, Math.sin(angle) * reach, 0.006]}
            rotation={[0, 0, angle + Math.PI / 2]}
            renderOrder={2}
          >
            <boxGeometry args={[major ? width * 0.02 : width * 0.011, tickLen, 0.01]} />
            <meshStandardMaterial color={marker} metalness={0.72} roughness={0.32} />
          </mesh>
        );
      })}
      {registerAngles.map((angle) => (
        <ChronoRegister
          key={angle}
          x={Math.cos(angle) * rim * 0.55}
          y={Math.sin(angle) * rim * 0.55}
          radius={width * 0.11}
          ring={ringMetal}
          registerFace={registerFace}
        />
      ))}
      {design.accent && !warmMetal(design.accent) ? (
        <mesh position={[0, 0, 0.005]} renderOrder={2} rotation={[0, 0, Math.PI * 0.45]}>
          <ringGeometry args={[rim * 0.72, rim * 0.78, 32, 1, 0, Math.PI * 0.5]} />
          <meshStandardMaterial color={design.accent} metalness={0.35} roughness={0.42} />
        </mesh>
      ) : null}
      <DialHand angle={-Math.PI / 3} length={width * 0.34} width={0.024} color={marker} />
      <DialHand angle={Math.PI / 2.35} length={width * 0.46} width={0.017} color={marker} />
      <DialHand angle={Math.PI * 0.68} length={width * 0.48} width={0.0055} color={secondHand} />
      {design.date ? <DateWindow chrono /> : null}
      <mesh position={[0, 0, 0.012]} renderOrder={3}>
        <circleGeometry args={[0.018, 20]} />
        <meshStandardMaterial color={ring} metalness={0.65} roughness={0.3} />
      </mesh>
    </group>
  );
}

function SquareChronoInsetDial({
  canvas,
  width,
  height,
  z,
  round,
  roundR,
}: {
  canvas: HTMLCanvasElement | null;
  width: number;
  height: number;
  z: number;
  round: boolean;
  roundR: number;
}) {
  const dialMap = useCanvasMap(canvas);
  const faceGeometry = useMemo(
    () => (round ? null : roundedFaceGeometry(width * 0.96, height * 0.96, Math.min(0.11, width * 0.13))),
    [round, width, height],
  );
  useEffect(() => () => faceGeometry?.dispose(), [faceGeometry]);
  useLayoutEffect(() => {
    if (!dialMap) return;
    dialMap.generateMipmaps = false;
    dialMap.minFilter = THREE.LinearFilter;
    dialMap.magFilter = THREE.LinearFilter;
    dialMap.anisotropy = 16;
    dialMap.needsUpdate = true;
  }, [dialMap]);
  if (!dialMap) return null;
  const material = (
    <meshBasicMaterial
      map={dialMap}
      toneMapped={false}
      polygonOffset
      polygonOffsetFactor={-3}
      polygonOffsetUnits={-3}
    />
  );
  if (round) {
    return (
      <mesh position={[0, 0, z]} renderOrder={2}>
        <circleGeometry args={[roundR, 96]} />
        {material}
      </mesh>
    );
  }
  return (
    <mesh position={[0, 0, z]} renderOrder={2} geometry={faceGeometry ?? undefined}>
      {material}
    </mesh>
  );
}

function SquareChronoDial({
  width,
  height,
  z,
  face,
  gold,
}: {
  width: number;
  height: number;
  z: number;
  face: string;
  gold: string;
}) {
  const map = useSquareChronoFace(face, gold);
  return (
    <mesh position={[0, 0, z]}>
      <planeGeometry args={[width, height]} />
      {map ? (
        <meshBasicMaterial map={map} toneMapped={false} />
      ) : (
        <meshStandardMaterial color={face} roughness={0.42} metalness={0.04} />
      )}
    </mesh>
  );
}

function SquareChronoBezel({ color, caseH, bezelFrac, slim = false }: { color: string; caseH: number; bezelFrac: number; slim?: boolean }) {
  const inner = slim ? 0.9 : Math.min(0.82, Math.max(0.56, bezelFrac * 1.04));
  const shape = useMemo(() => {
    const outer = roundedRect(CASE_W * (slim ? 0.985 : 0.97), caseH * (slim ? 0.985 : 0.97), 0.14);
    const hole = roundedRect(CASE_W * inner, caseH * inner, 0.1);
    const points = hole.getPoints(28);
    points.reverse();
    outer.holes.push(new THREE.Path(points));
    return outer;
  }, [caseH, inner, slim]);
  return (
    <mesh position={[0, 0, CASE_D / 2 - 0.02]}>
      <extrudeGeometry args={[shape, { depth: slim ? 0.028 : 0.048, bevelEnabled: false, curveSegments: 10 }]} />
      <Polished color={color} />
    </mesh>
  );
}

function Bezel({ color, caseH }: { color: string; caseH: number }) {
  const shape = useMemo(() => {
    const outer = roundedRect(CASE_W * 0.94, caseH * 0.94, 0.18);
    const hole = roundedRect(CASE_W * 0.74, caseH * 0.76, 0.12);
    const points = hole.getPoints(28);
    points.reverse();
    outer.holes.push(new THREE.Path(points));
    return outer;
  }, [caseH]);

  return (
    <mesh position={[0, 0, CASE_D / 2 - 0.006]}>
      <extrudeGeometry args={[shape, { depth: 0.055, bevelEnabled: false, curveSegments: 10 }]} />
      <Polished color={color} />
    </mesh>
  );
}

function Crown({ color }: { color: string }) {
  return (
    <group position={[CASE_W / 2 + 0.01, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
      <mesh position={[0, 0.035, 0]}>
        <cylinderGeometry args={[0.036, 0.036, 0.07, 18]} />
        <Polished color={color} />
      </mesh>
      <mesh position={[0, 0.08, 0]}>
        <cylinderGeometry args={[0.072, 0.068, 0.048, 24]} />
        <Polished color={color} />
      </mesh>
    </group>
  );
}

function roundedRect(width: number, height: number, radius: number) {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(radius, width / 2, height / 2);
  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.absarc(x + width - r, y + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x + width, y + height - r);
  shape.absarc(x + width - r, y + height - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x + r, y + height);
  shape.absarc(x + r, y + height - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + r);
  shape.absarc(x + r, y + r, r, Math.PI, (Math.PI * 3) / 2, false);
  return shape;
}

function roundedFaceGeometry(width: number, height: number, radius: number) {
  const geometry = new THREE.ShapeGeometry(roundedRect(width, height, radius), 16);
  const positions = geometry.getAttribute("position");
  const uvs = geometry.getAttribute("uv");
  for (let index = 0; index < positions.count; index += 1) {
    uvs.setXY(
      index,
      (positions.getX(index) + width / 2) / width,
      (positions.getY(index) + height / 2) / height,
    );
  }
  uvs.needsUpdate = true;
  return geometry;
}

function CanvasPhotoInset({
  canvas,
  z,
  flip = false,
  maxW,
  maxH,
}: {
  canvas: HTMLCanvasElement | null;
  z: number;
  flip?: boolean;
  maxW: number;
  maxH: number;
}) {
  const map = useCanvasMap(canvas);
  const size = useMemo(() => {
    if (!canvas || canvas.width < 4 || canvas.height < 4) return { w: maxW, h: maxH };
    const aspect = canvas.width / canvas.height;
    let w = maxW;
    let h = w / aspect;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    return { w, h };
  }, [canvas, maxW, maxH]);
  useLayoutEffect(() => {
    if (!map) return;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
  }, [map]);
  if (!map) return null;
  return (
    <mesh position={[0, 0, z]} rotation={flip ? [0, Math.PI, 0] : [0, 0, 0]} renderOrder={4}>
      <planeGeometry args={[size.w, size.h]} />
      <meshBasicMaterial map={map} toneMapped={false} transparent={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>
  );
}

function PlainFace({ z, color, flip, w = CASE_W * 0.78, h = CASE_H * 0.78 }: { z: number; color: string; flip?: boolean; w?: number; h?: number }) {
  return (
    <mesh position={[0, 0, z]} rotation={flip ? [0, Math.PI, 0] : [0, 0, 0]}>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial color={color} roughness={0.25} metalness={0.15} />
    </mesh>
  );
}

function PhotoFace({
  url,
  z,
  flip,
  maxW,
  maxH,
}: {
  url: string;
  z: number;
  flip?: boolean;
  maxW: number;
  maxH: number;
}) {
  const map = useTexture(url);
  const mesh = useRef<THREE.Mesh>(null);

  useLayoutEffect(() => {
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    const image = map.image as { width?: number; height?: number };
    const aspect = image?.width && image?.height ? image.width / image.height : 1;
    let width = maxW;
    let height = width / aspect;
    if (height > maxH) {
      height = maxH;
      width = height * aspect;
    }
    mesh.current?.scale.set(width, height, 1);
  }, [map, maxW, maxH]);

  return (
    <mesh ref={mesh} position={[0, 0, z]} rotation={flip ? [0, Math.PI, 0] : [0, 0, 0]}>
      <planeGeometry args={[1, 1]} />
      <meshStandardMaterial
        map={map}
        transparent
        alphaTest={0.4}
        roughness={0.42}
        metalness={0.06}
        polygonOffset
        polygonOffsetFactor={-2}
      />
    </mesh>
  );
}

function BuiltDial({ design, radius = 0.62 }: { design: WatchDesign; radius?: number }) {
  const dialMap = useCanvasMap(design.dial);
  const burst = useSunburst(!dialMap && design.sunburst ? design.dialColor : null);
  const marker = markerInk(design.dialColor);
  const chrono = design.kind === "chrono" || isRoundLeatherChrono(design);
  const slot = design.dialWindow === "slot-vertical" || design.dialWindow === "slot-horizontal";
  useLayoutEffect(() => {
    if (!dialMap) return;
    dialMap.generateMipmaps = false;
    dialMap.minFilter = THREE.LinearFilter;
    dialMap.magFilter = THREE.LinearFilter;
    dialMap.anisotropy = 16;
    dialMap.needsUpdate = true;
  }, [dialMap]);
  if (dialMap && slot) {
    const tall = design.dialWindow === "slot-vertical";
    const planeW = tall ? radius * 0.38 : radius * 1.02;
    const planeH = tall ? radius * 1.02 : radius * 0.38;
    return (
      <mesh renderOrder={2}>
        <planeGeometry args={[planeW, planeH]} />
        <meshBasicMaterial map={dialMap} toneMapped={false} />
      </mesh>
    );
  }
  if (dialMap) {
    const dialR = radius * (chrono ? 0.992 : 0.988);
    return (
      <mesh renderOrder={2}>
        <circleGeometry args={[dialR, 96]} />
        <meshBasicMaterial map={dialMap} toneMapped={false} />
      </mesh>
    );
  }
  return (
    <group>
      <mesh renderOrder={1}>
        <circleGeometry args={[radius, 72]} />
        <meshStandardMaterial map={burst ?? undefined} color={burst ? "#ffffff" : design.dialColor} roughness={0.48} metalness={0.02} />
      </mesh>
      {Array.from({ length: 12 }, (_, index) => {
        const angle = (index / 12) * Math.PI * 2 - Math.PI / 2;
        const major = index % 3 === 0;
        const reach = major ? 0.46 : 0.5;
        const length = major ? 0.14 : 0.07;
        return (
          <mesh key={index} position={[Math.cos(angle) * reach, Math.sin(angle) * reach, 0.006]} rotation={[0, 0, angle + Math.PI / 2]} renderOrder={2}>
            <boxGeometry args={[major ? 0.028 : 0.016, length, 0.01]} />
            <meshStandardMaterial color={marker} metalness={0.72} roughness={0.32} />
          </mesh>
        );
      })}
      <DialHand angle={-Math.PI / 3} length={0.28} width={0.028} color={marker} />
      <DialHand angle={Math.PI / 2.4} length={0.42} width={0.02} color={marker} />
      {chrono ? <DialHand angle={Math.PI * 0.72} length={0.44} width={0.006} color="#c23b3b" /> : null}
      {chrono ? <Subdial angle={-Math.PI / 2} /> : null}
      {chrono ? <Subdial angle={Math.PI} /> : null}
      {chrono ? <Subdial angle={0.15} /> : null}
      {design.date ? <DateWindow chrono={chrono} /> : null}
      <mesh position={[0, 0, 0.012]}>
        <circleGeometry args={[0.02, 20]} />
        <meshStandardMaterial color={marker} metalness={0.6} roughness={0.3} />
      </mesh>
    </group>
  );
}

function useSunburst(color: string | null) {
  return useMemo(() => {
    if (!color) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 512, 512);
    ctx.save();
    ctx.translate(256, 256);
    for (let index = 0; index < 96; index++) {
      ctx.rotate((Math.PI * 2) / 96);
      ctx.fillStyle = index % 2 === 0 ? "rgba(255,255,255,0.55)" : "rgba(30,60,80,0.16)";
      ctx.fillRect(20, -1.4, 236, 2.8);
    }
    ctx.restore();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, [color]);
}

function markerInk(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(value)) return "#5e6870";
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return (red + green + blue) / 3 > 168 ? "#4d565e" : "#e7ebef";
}

function DialHand({ angle, length, width, color }: { angle: number; length: number; width: number; color: string }) {
  return (
    <mesh position={[Math.cos(angle) * length * 0.42, Math.sin(angle) * length * 0.42, 0.01]} rotation={[0, 0, angle - Math.PI / 2]} renderOrder={3}>
      <boxGeometry args={[width, length, 0.008]} />
      <meshStandardMaterial color={color} metalness={0.7} roughness={0.28} />
    </mesh>
  );
}

function Subdial({ angle }: { angle: number }) {
  const x = Math.cos(angle) * 0.28;
  const y = Math.sin(angle) * 0.28;
  return (
    <group position={[x, y, 0.008]}>
      <mesh>
        <circleGeometry args={[0.11, 28]} />
        <meshStandardMaterial color="#f7f8f6" roughness={0.5} />
      </mesh>
      <mesh>
        <ringGeometry args={[0.1, 0.11, 28]} />
        <meshStandardMaterial color="#8d949c" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0.03, 0.02, 0.004]} rotation={[0, 0, 0.6]}>
        <boxGeometry args={[0.008, 0.07, 0.004]} />
        <meshStandardMaterial color="#22262b" />
      </mesh>
    </group>
  );
}

function DateWindow({ chrono }: { chrono: boolean }) {
  const angle = chrono ? -Math.PI / 5 : 0;
  const reach = 0.4;
  return (
    <group position={[Math.cos(angle) * reach, Math.sin(angle) * reach, 0.008]}>
      <mesh>
        <boxGeometry args={[0.1, 0.074, 0.008]} />
        <meshStandardMaterial color="#f3f6f4" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0, 0.005]}>
        <boxGeometry args={[0.012, 0.04, 0.004]} />
        <meshStandardMaterial color="#1b2128" />
      </mesh>
    </group>
  );
}

function wristCurve(
  ry: number,
  dir: 1 | -1,
  tuck = 0,
  reach = 0,
  z0 = -0.12,
  hugEdge = false,
  close = false,
  leather = false,
  meshDress = false,
) {
  // Start behind the bezel/dial rim at the lug join so the band never crosses the dial or bezel.
  // A square case starts on its own edge. The 0.75 floor is the round-watch lug line.
  // Leather leaves between the lugs. A step past the rim lays the strap across the bezel.
  const entry = (meshDress ? ry * 0.7 : hugEdge ? ry * 0.99 : Math.max(0.75, ry * 1.01)) - tuck;
  const leave = close ? ry * (leather ? 0.97 : 1.012) : ry * 1.14 + reach;
  const center = Math.max(0.72, ry * 0.84);
  const radius = Math.hypot(leave, center);
  const start = Math.atan2(leave, center);
  const points: THREE.Vector3[] = [
    new THREE.Vector3(0, dir * entry, z0),
    new THREE.Vector3(0, dir * leave, close ? z0 - 0.01 : z0 - 0.04),
  ];
  if (close) points.push(new THREE.Vector3(0, dir * (ry * (leather ? 0.99 : 1.08)), z0 - 0.02));
  for (let i = 1; i <= 10; i++) {
    const angle = start + ((Math.PI - start) * i) / 10;
    const y = i === 10 ? dir * 0.008 : dir * Math.sin(angle) * radius;
    const z = i === 10 ? -center - radius + 0.015 : -center + Math.cos(angle) * radius;
    points.push(new THREE.Vector3(0, y, z));
  }
  return new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.25);
}

function halfCurve(
  ry: number,
  dir: 1 | -1,
  tuck = 0,
  z0 = -0.12,
  hugEdge = false,
  close = false,
  leather = false,
  meshDress = false,
) {
  return wristCurve(ry, dir, tuck, 0, z0, hugEdge, close, leather, meshDress);
}

function ClosedLoop({
  mouth,
  width,
  metal,
  claspColor,
  leather,
  innerLeather = null,
  build,
  clasp,
  pushers,
  face,
  strap = null,
  meetCase = false,
  squareMeshMeet = false,
  modeledSquareChrono = false,
  modelSpecificLockFit = false,
  caseMetal = metal,
  meshDressLock = false,
  warmGoldMesh = false,
  chronoLeather = false,
}: {
  mouth: { rx: number; ry: number };
  width: number;
  metal: string;
  claspColor?: string;
  leather: string | null;
  innerLeather?: string | null;
  build: BraceletBuild | null;
  clasp: ClaspKind;
  pushers?: boolean;
  face?: HTMLCanvasElement | null;
  strap?: HTMLCanvasElement | null;
  /** Round leather chrono: strap meets sculpted lugs, not a hooded bar. */
  chronoLeather?: boolean;
  /** Square mesh. The band leaves the case edge instead of floating behind it. */
  meetCase?: boolean;
  /** Square bronze chrono mesh meets the case rim; do not tuck the weave behind the case. */
  squareMeshMeet?: boolean;
  /** This clasp is modeled from hardware geometry; reference photos are never used as surface decals. */
  modeledSquareChrono?: boolean;
  modelSpecificLockFit?: boolean;
  caseMetal?: string;
  meshDressLock?: boolean;
  warmGoldMesh?: boolean;
}) {
  const meshBand = !build && !leather;
  const strapMap = useCanvasMap(strap);
  const strapRelief = useEngravingMaps(strap, [2, 7]);
  useLayoutEffect(() => {
    if (!strapMap) return;
    strapMap.wrapS = THREE.RepeatWrapping;
    strapMap.wrapT = THREE.RepeatWrapping;
    strapMap.repeat.set(meshBand ? 1.6 : 2, meshBand ? 14 : 7);
    strapMap.needsUpdate = true;
  }, [strapMap, meshBand]);
  const squareEdge = Boolean(squareMeshMeet && meetCase && meshBand);
  const tuck = chronoLeather ? 0.08 : leather ? 0.22 : squareEdge ? SQUARE_MESH_PROFILE.entryTuck : meshBand ? 0.1 : meetCase ? 0.012 : 0;
  const z0 = chronoLeather ? -0.095 : leather ? -0.16 : squareEdge ? SQUARE_MESH_PROFILE.bandDepth : meshBand ? -0.15 : meetCase ? 0.02 : -0.12;
  const hugEdge = meetCase || squareEdge;
  const closeUnder = Boolean(leather) || (meshBand && !squareEdge);
  const upper = useMemo(
    () => halfCurve(mouth.ry, 1, tuck, z0, hugEdge, closeUnder, Boolean(leather), warmGoldMesh),
    [mouth.ry, tuck, z0, hugEdge, closeUnder, leather, warmGoldMesh],
  );
  const lower = useMemo(
    () => halfCurve(mouth.ry, -1, tuck, z0, hugEdge, closeUnder, Boolean(leather), warmGoldMesh),
    [mouth.ry, tuck, z0, hugEdge, closeUnder, leather, warmGoldMesh],
  );
  const endT = modelSpecificLockFit ? 0.992 : leather ? (clasp === "tang" ? 0.998 : 0.985) : clasp === "safety" ? 0.978 : clasp === "deployant" ? 0.955 : clasp === "hook" ? 0.97 : 0.995;
  const strapLayout = useMemo(() => {
    if (build) {
      return {
        ribbons: [] as ReturnType<typeof loopGeometry>[],
        joinFrom: null as THREE.Vector3 | null,
        joinTo: null as THREE.Vector3 | null,
        joinCover: [] as THREE.Vector3[],
      };
    }
    const rounded = Boolean(leather);
    const u = loopGeometry(upper, width, rounded, endT, 0);
    const l = loopGeometry(lower, width, rounded, endT, 0);
    return { ribbons: [u, l], joinFrom: u.tip, joinTo: l.tip, joinCover: [...u.face, ...l.face] };
  }, [upper, lower, width, leather, build, endT]);
  const { ribbons, joinFrom, joinTo, joinCover } = strapLayout;
  const liningRibbons = useMemo(() => {
    if (build || !leather || !innerLeather || chronoLeather) return [];
    return [upper, lower].map((curve) => loopGeometry(offsetTowardCenter(curve, 0.08), width * 0.9, true, endT));
  }, [build, leather, innerLeather, chronoLeather, upper, lower, width, endT]);
  const endReach = chronoLeather ? 0.1 : build ? 0.12 : 0.16;
  const ends = useMemo(() => {
    if (!build && !leather) return [];
    if (chronoLeather && leather) return [];
    const bandW = width * (build ? 0.96 : 1);
    return [
      bandGeometry(1, mouth, bandW, Boolean(leather), endReach, false),
      bandGeometry(-1, mouth, bandW, Boolean(leather), endReach, false),
    ];
  }, [mouth, width, leather, build, endReach, chronoLeather]);
  const fitR = Math.min(mouth.rx, CASE_R);
  const leatherOuterEnds = useMemo(() => [] as { dir: 1 | -1; geo: THREE.BufferGeometry }[], []);
  const leatherInnerEnds = useMemo(() => [] as { dir: 1 | -1; geo: THREE.BufferGeometry }[], []);
  const leatherMats = useMemo(
    () =>
      leather && innerLeather
        ? [
            new THREE.MeshStandardMaterial({
              color: leather,
              map: strapMap ?? undefined,
              bumpMap: strapRelief?.bumpMap,
              bumpScale: 0.015,
              roughnessMap: strapRelief?.roughnessMap,
              roughness: 0.8,
              metalness: 0.03,
              envMapIntensity: 0.08,
              side: THREE.DoubleSide,
            }),
            new THREE.MeshStandardMaterial({
              color: innerLeather,
              roughness: 0.8,
              metalness: 0.02,
              envMapIntensity: 0.05,
              side: THREE.DoubleSide,
            }),
          ]
        : null,
    [leather, innerLeather, strapMap, strapRelief],
  );
  const chain = useMemo(() => (build ? braceletChain(upper, width, build) : null), [upper, width, build]);
  const weave = useWeave(meshBand ? metal : null);
  useEffect(() => () => {
    ribbons.forEach((ribbon) => ribbon.geometry.dispose());
    liningRibbons.forEach((ribbon) => ribbon.geometry.dispose());
    ends.forEach((end) => end.dispose());
    leatherOuterEnds.forEach((item) => item.geo.dispose());
    leatherInnerEnds.forEach((item) => item.geo.dispose());
    leatherMats?.forEach((mat) => mat.dispose());
    chain?.outers?.dispose();
    chain?.centers?.dispose();
  }, [ribbons, liningRibbons, ends, leatherOuterEnds, leatherInnerEnds, leatherMats, chain]);
  return (
    <group>
      {warmGoldMesh
        ? ([1, -1] as const).map((dir) => (
            <group key={`warm-mesh-link-${dir}`} position={[0, dir * mouth.ry * 0.68, -0.11]}>
              <mesh rotation={[0.15 * dir, 0, 0]}>
                <boxGeometry args={[width * 0.9, 0.038, 0.05]} />
                <meshStandardMaterial color={caseMetal} metalness={0.74} roughness={0.24} envMapIntensity={0.28} />
              </mesh>
              <mesh position={[0, dir * 0.028, 0.012]} rotation={[0.22 * dir, 0, 0]}>
                <boxGeometry args={[width * 0.86, 0.024, 0.038]} />
                <meshStandardMaterial color={caseMetal} metalness={0.7} roughness={0.28} envMapIntensity={0.22} />
              </mesh>
            </group>
          ))
        : null}
      {squareEdge
        ? ([1, -1] as const).map((dir) => (
            <group key={`square-mesh-end-${dir}`} position={[0, dir * (mouth.ry - SQUARE_MESH_PROFILE.jointOverlap * 0.42), SQUARE_MESH_PROFILE.bandDepth]}>
              <RoundedBox args={[width * 0.96, SQUARE_MESH_PROFILE.jointOverlap, 0.044]} radius={0.012} smoothness={3}>
                <meshStandardMaterial color={metal} metalness={0.5} roughness={0.55} envMapIntensity={0.12} />
              </RoundedBox>
              <mesh position={[0, dir * SQUARE_MESH_PROFILE.jointOverlap * 0.31, 0.024]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.016, 0.016, width * 0.88, 18]} />
                <meshStandardMaterial color={caseMetal} metalness={0.72} roughness={0.32} envMapIntensity={0.18} />
              </mesh>
            </group>
          ))
        : null}
      {build || leather
        ? ends.map((end, index) => (
            <mesh key={index} geometry={end}>
              <meshStandardMaterial
                map={strapMap ?? undefined}
                bumpMap={strapRelief?.bumpMap}
                bumpScale={strapMap ? 0.015 : 0}
                roughnessMap={strapRelief?.roughnessMap}
                color={strapMap ? "#ffffff" : (leather ?? metal)}
                roughness={leather ? 0.8 : 0.32}
                metalness={leather ? 0.03 : 0.78}
                side={THREE.DoubleSide}
              />
            </mesh>
          ))
        : leatherOuterEnds.map((item) => (
            <group key={`leather-end-${item.dir}`} scale={[1, item.dir, 1]}>
              <mesh geometry={item.geo}>
                <meshStandardMaterial
                  map={strapMap ?? undefined}
                  bumpMap={strapRelief?.bumpMap}
                  bumpScale={0.015}
                  roughnessMap={strapRelief?.roughnessMap}
                  color={strapMap ? "#ffffff" : (leather ?? metal)}
                  roughness={0.8}
                  metalness={0.03}
                  envMapIntensity={0.08}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          ))}
      {ribbons.map((ribbon, index) =>
        leatherMats ? (
          <mesh key={index} geometry={ribbon.geometry} material={leatherMats} />
        ) : (
          <mesh key={index} geometry={ribbon.geometry}>
            <meshStandardMaterial
              map={strapMap ?? undefined}
              bumpMap={strapRelief?.bumpMap}
              bumpScale={0.015}
              roughnessMap={strapRelief?.roughnessMap ?? (weave ? weave : undefined)}
              color={strapMap ? "#ffffff" : (leather ?? metal)}
              roughness={leather ? 0.8 : weave ? (warmMetal(metal) ? 0.36 : 0.78) : 0.4}
              metalness={leather ? 0.03 : weave ? (warmMetal(metal) ? 0.74 : 0.58) : 0.4}
              envMapIntensity={leather ? 0.08 : weave ? (warmMetal(metal) ? 0.28 : 0.14) : 0.08}
              side={THREE.DoubleSide}
            />
          </mesh>
        ),
      )}
      {chain ? (
        <>
          <mesh geometry={chain.outers}>
            <meshStandardMaterial color={metal} metalness={0.86} roughness={0.22} envMapIntensity={0.28} />
          </mesh>
          <mesh geometry={chain.centers}>
            <meshStandardMaterial color={metal} metalness={0.5} roughness={0.52} envMapIntensity={0.24} />
          </mesh>
          <Clasp metal={claspColor ?? metal} pose={chain.clasp} width={width} />
        </>
      ) : null}
      {liningRibbons.map((ribbon, index) => (
        <mesh key={`lining-${index}`} geometry={ribbon.geometry}>
          <meshStandardMaterial color={innerLeather ?? "#e8cbb0"} roughness={0.78} metalness={0.02} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {leather && innerLeather && !chronoLeather
        ? [upper, lower].map((curve, index) => <LiningStitch key={index} curve={curve} width={width} endT={endT} />)
        : null}
      {build || !joinFrom || !joinTo ? null : (
        <StrapJoin
          metal={claspColor ?? metal}
          width={width}
          from={joinFrom}
          to={joinTo}
          cover={joinCover}
          kind={joinKind(clasp)}
          face={face}
          pushers={pushers}
          modeledSquareChrono={modeledSquareChrono}
          modelSpecificLockFit={modelSpecificLockFit}
          leather={leather}
          innerLeather={innerLeather}
          caseMetal={caseMetal}
          meshDressLock={meshDressLock}
        />
      )}
    </group>
  );
}

function Clasp({ metal, pose, width }: { metal: string; pose: BandPose; width: number }) {
  return (
    <group position={[pose.x, pose.y, pose.z]} quaternion={new THREE.Quaternion(pose.qx, pose.qy, pose.qz, pose.qw)}>
      <RoundedBox args={[width * 0.98, 0.2, 0.028]} radius={0.008} smoothness={2}>
        <meshStandardMaterial color={metal} metalness={0.62} roughness={0.4} envMapIntensity={0.28} />
      </RoundedBox>
      <RoundedBox args={[width * 0.46, 0.045, 0.016]} radius={0.004} smoothness={2} position={[0, 0, 0.016]}>
        <meshStandardMaterial color={metal} metalness={0.84} roughness={0.22} />
      </RoundedBox>
      <mesh position={[width * 0.42, 0, 0.01]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.012, 0.012, width * 0.16, 10]} />
        <meshStandardMaterial color={metal} metalness={0.8} roughness={0.25} />
      </mesh>
      <mesh position={[-width * 0.42, 0, 0.01]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.012, 0.012, width * 0.16, 10]} />
        <meshStandardMaterial color={metal} metalness={0.8} roughness={0.25} />
      </mesh>
    </group>
  );
}

type BandPose = { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number };

function walkBand(curve: THREE.CatmullRomCurve3, count: number) {
  const frames: { t: number; p: THREE.Vector3; side: THREE.Vector3; tangent: THREE.Vector3; normal: THREE.Vector3 }[] = [];
  for (let i = 0; i <= count; i++) {
    const t = Math.min(0.998, Math.max(0.002, i / count));
    const tangent = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 0, 1), tangent);
    if (side.lengthSq() < 1e-4) side.crossVectors(new THREE.Vector3(0, 1, 0), tangent);
    side.normalize();
    if (frames.length > 0 && side.dot(frames[frames.length - 1].side) < 0) side.negate();
    const normal = new THREE.Vector3().crossVectors(side, tangent).normalize();
    frames.push({ t, p: curve.getPointAt(t), side, tangent, normal });
  }
  return frames;
}

function poseOf(frame: { p: THREE.Vector3; side: THREE.Vector3; tangent: THREE.Vector3; normal: THREE.Vector3 }): BandPose {
  const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(frame.side, frame.tangent, frame.normal));
  return { x: frame.p.x, y: frame.p.y, z: frame.p.z, qx: turn.x, qy: turn.y, qz: turn.z, qw: turn.w };
}

function buckleFrame(curve: THREE.CatmullRomCurve3): BandPose {
  return poseOf(walkBand(curve, 40)[20]);
}

function pushBox(
  positions: number[],
  indices: number[],
  origin: THREE.Vector3,
  side: THREE.Vector3,
  tangent: THREE.Vector3,
  normal: THREE.Vector3,
  halfW: number,
  halfL: number,
  halfT: number,
) {
  const start = positions.length / 3;
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? halfW : -halfW;
    const y = i & 2 ? halfL : -halfL;
    const z = i & 4 ? halfT : -halfT;
    const point = origin.clone().addScaledVector(side, x).addScaledVector(tangent, y).addScaledVector(normal, z);
    positions.push(point.x, point.y, point.z);
  }
  const quads = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ];
  for (const quad of quads) indices.push(start + quad[0], start + quad[1], start + quad[2], start + quad[0], start + quad[2], start + quad[3]);
}

function boxesFrom(frames: { p: THREE.Vector3; side: THREE.Vector3; tangent: THREE.Vector3; normal: THREE.Vector3 }[], halfW: number, halfL: number, halfT: number, offset: number) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const frame of frames) {
    const origin = frame.p.clone().addScaledVector(frame.side, offset);
    pushBox(positions, indices, origin, frame.side, frame.tangent, frame.normal, halfW, halfL, halfT);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function braceletChain(curve: THREE.CatmullRomCurve3, width: number, build: BraceletBuild) {
  const frames = walkBand(curve, 64);
  const span = frames[0].p.distanceTo(frames[1].p);
  const halfL = span * 2.4;
  const halfT = 0.014;
  const claspIndex = Math.floor(frames.length / 2);
  const keep = frames.filter((_, index) => index > 2 && index < frames.length - 2 && Math.abs(index - claspIndex) > 3);
  const outers = keep.filter((_, index) => index % 2 === 0);
  const centers = keep.filter((_, index) => index % 2 === 1);
  const center = build.columns === 3 ? width * Math.min(0.4, Math.max(0.28, build.centerFrac)) : width * 0.92;
  const outer = build.columns === 3 ? (width - center - width * 0.06) / 2 : width * 0.46;
  const step = build.columns === 3 ? center / 2 + outer / 2 : 0;
  const outerGeo = build.columns === 3
    ? mergeGeometries([boxesFrom(outers, outer / 2, halfL, halfT, -step), boxesFrom(outers, outer / 2, halfL, halfT, step)])
    : boxesFrom(outers, outer / 2, halfL, halfT, 0);
  const centerGeo = boxesFrom(build.columns === 3 ? centers : keep, center / 2, halfL * 0.92, halfT * 0.85, 0);
  return { outers: outerGeo, centers: centerGeo, clasp: poseOf(frames[claspIndex]) };
}

function mergeGeometries(parts: THREE.BufferGeometry[]) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const part of parts) {
    const start = positions.length / 3;
    positions.push(...(part.getAttribute("position").array as Float32Array));
    const partIndex = part.getIndex();
    if (partIndex) for (let i = 0; i < partIndex.count; i++) indices.push(start + partIndex.getX(i));
    part.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function offsetTowardCenter(curve: THREE.CatmullRomCurve3, amount: number) {
  const loopCenter = new THREE.Vector3(0, 0, -0.78);
  const points: THREE.Vector3[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = Math.min(0.98, Math.max(0.02, i / steps));
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const inward = loopCenter.clone().sub(point);
    inward.addScaledVector(tangent, -inward.dot(tangent));
    if (inward.lengthSq() < 1e-6) continue;
    inward.normalize();
    points.push(point.clone().addScaledVector(inward, amount));
  }
  return new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.25);
}

function loopGeometry(curve: THREE.CatmullRomCurve3, width: number, rounded: boolean, endT = 0.995, startT = 0) {
  const steps = rounded ? 72 : 56;
  const halfW = width / 2;
  const halfT = rounded ? 0.05 : 0.016;
  const outline: [number, number][] = rounded
    ? [
        [-1, 0.2],
        [-0.75, 0.85],
        [0.75, 0.85],
        [1, 0.2],
        [1, -0.2],
        [0.75, -0.85],
        [-0.75, -0.85],
        [-1, -0.2],
      ]
    : [
        [-1, 0.35],
        [1, 0.35],
        [1, -0.35],
        [-1, -0.35],
      ];
  return sweepOutline(curve, steps, halfW, halfT, outline, 0, endT, rounded, startT);
}

function rowRibbons(curve: THREE.CatmullRomCurve3, width: number, build: BraceletBuild) {
  const outline: [number, number][] = [
    [-1, 0.45],
    [1, 0.45],
    [1, -0.45],
    [-1, -0.45],
  ];
  const center = build.columns === 3 ? width * Math.min(0.46, build.centerFrac) : width * 0.92;
  const outer = build.columns === 3 ? (width - center - width * 0.07) / 2 : 0;
  const step = build.columns === 3 ? center / 2 + outer / 2 + width * 0.012 : 0;
  const rows = build.columns === 3
    ? [
        { offset: -step, half: outer / 2, brushed: false },
        { offset: 0, half: center / 2, brushed: true },
        { offset: step, half: outer / 2, brushed: false },
      ]
    : [{ offset: 0, half: center / 2, brushed: true }];
  return rows.map((row) => ({ geometry: sweepOutline(curve, 70, row.half, 0.02, outline, row.offset), brushed: row.brushed }));
}

function loopLinks(curve: THREE.CatmullRomCurve3, width: number, build: BraceletBuild) {
  const total = curve.getLength();
  const along = build.columns === 3 ? 0.075 : 0.05;
  const pitch = along - 0.01;
  const thick = 0.036;
  const links: { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number; across: number; along: number; thick: number; offset: number; brushed: boolean }[] = [];
  const push = (distance: number, across: number, length: number, offset: number, brushed: boolean) => {
    const t = Math.min(0.985, Math.max(0.015, distance / total));
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3(1, 0, 0).addScaledVector(tangent, -tangent.x);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const normal = new THREE.Vector3().crossVectors(side, tangent).normalize();
    if (normal.z < 0) {
      normal.negate();
      side.negate();
    }
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, tangent, normal));
    links.push({ x: point.x, y: point.y, z: point.z, qx: turn.x, qy: turn.y, qz: turn.z, qw: turn.w, across, along: length, thick, offset, brushed });
  };
  push(0.1, width * 0.98, 0.16, 0, false);
  push(total - 0.1, width * 0.98, 0.16, 0, false);
  let outerAt = 0.28;
  let centerAt = 0.28 + pitch * 0.5;
  let index = 0;
  while (outerAt < total - 0.22 && index < 70) {
    if (build.columns === 3) {
      const center = width * Math.min(0.46, build.centerFrac);
      const outer = (width - center - width * 0.08) / 2;
      const step = center / 2 + outer / 2 + width * 0.02;
      push(outerAt, outer, along, -step, false);
      if (centerAt < total - 0.24) push(centerAt, center, along, 0, true);
      push(outerAt, outer, along, step, false);
    } else {
      push(outerAt, width * 0.92, along, 0, true);
    }
    outerAt += pitch;
    centerAt += pitch;
    index += 1;
  }
  return links;
}

function sweepOutline(
  curve: THREE.CatmullRomCurve3,
  steps: number,
  halfW: number,
  halfT: number,
  outline: [number, number][],
  offset: number,
  endT = 0.999,
  twoTone = false,
  startT = 0,
) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const outerIndices: number[] = [];
  const innerIndices: number[] = [];
  const frames: { p: THREE.Vector3; side: THREE.Vector3; normal: THREE.Vector3 }[] = [];
  const loopCenter = new THREE.Vector3(0, 0, -0.78);
  let carried = new THREE.Vector3(1, 0, 0);
  const span = Math.max(0.02, endT - startT);
  for (let i = 0; i <= steps; i++) {
    const t = Math.min(endT, Math.max(startT + 0.001, startT + (i / steps) * span));
    const tangent = curve.getTangentAt(t).normalize();
    const side = carried.clone().addScaledVector(tangent, -carried.dot(tangent));
    if (side.lengthSq() < 1e-8) side.crossVectors(tangent, new THREE.Vector3(0, 0, 1));
    side.normalize();
    carried = side;
    const normal = new THREE.Vector3().crossVectors(side, tangent).normalize();
    frames.push({ p: curve.getPointAt(t).addScaledVector(side, offset), side, normal });
  }
  const corners = outline.length;
  for (let i = 0; i <= steps; i++) {
    const frame = frames[i];
    for (const [s, n] of outline) {
      const point = frame.p.clone().addScaledVector(frame.side, s * halfW).addScaledVector(frame.normal, n * halfT);
      positions.push(point.x, point.y, point.z);
      uvs.push((s + 1) / 2, (i / steps) * 46);
    }
  }
  for (let i = 0; i < steps; i++) {
    const a = i * corners;
    const b = a + corners;
    const radial = frames[i].p.clone().setX(0).sub(loopCenter);
    const outSign = frames[i].normal.dot(radial) >= 0 ? 1 : -1;
    for (let u = 0; u < corners; u++) {
      const v = (u + 1) % corners;
      const avgN = (outline[u][1] + outline[v][1]) * 0.5 * outSign;
      const target = twoTone && avgN < -0.6 ? innerIndices : outerIndices;
      target.push(a + u, b + u, b + v, a + u, b + v, a + v);
    }
  }
  for (let u = 1; u < corners - 1; u++) outerIndices.push(0, u + 1, u);
  const end = steps * corners;
  for (let u = 1; u < corners - 1; u++) outerIndices.push(end, end + u, end + u + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  if (twoTone && innerIndices.length > 0) {
    geometry.setIndex([...outerIndices, ...innerIndices]);
    geometry.clearGroups();
    geometry.addGroup(0, outerIndices.length, 0);
    geometry.addGroup(outerIndices.length, innerIndices.length, 1);
  } else {
    geometry.setIndex(outerIndices);
  }
  geometry.computeVertexNormals();
  const faceOf = (frame: { p: THREE.Vector3; side: THREE.Vector3; normal: THREE.Vector3 }) =>
    outline.map(([s, n]) => frame.p.clone().addScaledVector(frame.side, s * halfW).addScaledVector(frame.normal, n * halfT));
  const last = frames[frames.length - 1];
  return {
    geometry,
    tip: last.p.clone(),
    face: faceOf(last),
  };
}

function ClaspPhoto({ map, width, height, z, arch = 0.02, flip = false, spin = 0, outerOnly = true, crisp = false }: { map: THREE.Texture; width: number; height: number; z: number; arch?: number; flip?: boolean; spin?: number; outerOnly?: boolean; crisp?: boolean }) {
  const relief = useEngravingMaps(map.image instanceof HTMLCanvasElement ? map.image : null);
  const geometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(width, height, 1, 12);
    const pos = geo.attributes.position;
    const hs = Math.max(0.001, height / 2);
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / hs;
      pos.setZ(i, pos.getZ(i) - t * t * arch);
    }
    geo.computeVertexNormals();
    return geo;
  }, [width, height, arch]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    map.center.set(0.5, 0.5);
    map.rotation = spin;
    map.needsUpdate = true;
  }, [map, spin]);
  return (
    <group>
      <mesh geometry={geometry} position={[0, 0, z]} rotation={flip ? [0, Math.PI, 0] : [0, 0, 0]} renderOrder={3}>
        {crisp ? (
          <meshStandardMaterial
            map={map}
            bumpMap={relief?.bumpMap}
            bumpScale={0.012}
            roughnessMap={relief?.roughnessMap}
            metalness={0.34}
            roughness={0.32}
            envMapIntensity={0.62}
            transparent
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-3}
            polygonOffsetUnits={-3}
          />
        ) : (
          <meshStandardMaterial map={map} bumpMap={relief?.bumpMap} bumpScale={0.01} roughnessMap={relief?.roughnessMap} transparent depthWrite={false} metalness={0.3} roughness={0.36} envMapIntensity={0.35} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        )}
      </mesh>
      {outerOnly ? null : (
        <mesh geometry={geometry} position={[0, 0, -z]} rotation={[0, Math.PI, 0]} scale={[-1, 1, 1]} renderOrder={3}>
          <meshStandardMaterial map={map} transparent depthWrite={false} metalness={0.28} roughness={0.38} envMapIntensity={0.24} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        </mesh>
      )}
    </group>
  );
}

function CurvedCover({
  width,
  span,
  depth = 0.032,
  arch = 0.02,
  material,
}: {
  width: number;
  span: number;
  depth?: number;
  arch?: number;
  material: { color: string; metalness: number; roughness: number; envMapIntensity?: number };
}) {
  const geometry = useMemo(() => {
    const shape = roundedRect(width, span, Math.min(0.014, width * 0.04));
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
      curveSegments: 8,
    });
    geo.translate(0, 0, -depth / 2);
    const pos = geo.attributes.position;
    const hs = Math.max(0.001, span / 2);
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / hs;
      pos.setZ(i, pos.getZ(i) - t * t * arch);
    }
    geo.computeVertexNormals();
    return geo;
  }, [width, span, depth, arch]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial {...material} />
    </mesh>
  );
}

function CurvedBlade({
  width,
  span,
  arch,
  material,
}: {
  width: number;
  span: number;
  arch: number;
  material: { color: string; metalness: number; roughness: number; envMapIntensity?: number };
}) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    const hw = width / 2;
    const hs = span / 2;
    const r = Math.min(0.015, hw * 0.2);
    shape.moveTo(-hw + r, -hs);
    shape.lineTo(hw - r, -hs);
    shape.quadraticCurveTo(hw, -hs, hw, -hs + r);
    shape.lineTo(hw, hs - r);
    shape.quadraticCurveTo(hw, hs, hw - r, hs);
    shape.lineTo(-hw + r, hs);
    shape.quadraticCurveTo(-hw, hs, -hw, hs - r);
    shape.lineTo(-hw, -hs + r);
    shape.quadraticCurveTo(-hw, -hs, -hw + r, -hs);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 });
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = y / Math.max(0.001, hs);
      const curve = (1 - t * t) * arch;
      pos.setZ(i, pos.getZ(i) - curve);
    }
    geo.computeVertexNormals();
    return geo;
  }, [width, span, arch]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial {...material} />
    </mesh>
  );
}

function BuckleFrame({
  width,
  height,
  material,
}: {
  width: number;
  height: number;
  material: { color: string; metalness: number; roughness: number; envMapIntensity?: number };
}) {
  const geometry = useMemo(() => {
    const outer = roundedRect(width, height, Math.min(0.055, width * 0.14));
    const holeW = width * 0.8;
    const holeH = height * 0.72;
    const hole = roundedRect(holeW, holeH, Math.min(0.03, holeW * 0.1));
    const pts = hole.getPoints(20);
    pts.reverse();
    outer.holes.push(new THREE.Path(pts));
    const geo = new THREE.ExtrudeGeometry(outer, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.007,
      bevelSegments: 2,
      curveSegments: 12,
    });
    geo.translate(0, 0, -0.024);
    geo.computeVertexNormals();
    return geo;
  }, [width, height]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial {...material} />
    </mesh>
  );
}

function LiningStitch({ curve, width, endT }: { curve: THREE.CatmullRomCurve3; width: number; endT: number }) {
  const dashes = useMemo(() => {
    const loopCenter = new THREE.Vector3(0, 0, -0.78);
    const marks: { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number }[] = [];
    const steps = 24;
    for (let i = 3; i < steps - 1; i++) {
      const t = Math.min(endT * 0.92, Math.max(0.08, i / steps));
      const point = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t).normalize();
      const side = new THREE.Vector3(1, 0, 0).addScaledVector(tangent, -tangent.x);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      const inward = loopCenter.clone().sub(point);
      inward.addScaledVector(tangent, -inward.dot(tangent));
      if (inward.lengthSq() < 1e-6) continue;
      inward.normalize();
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
      for (const edge of [-1, 1]) {
        const pos = point.clone().addScaledVector(side, edge * width * 0.34).addScaledVector(inward, 0.1);
        marks.push({ x: pos.x, y: pos.y, z: pos.z, qx: turn.x, qy: turn.y, qz: turn.z, qw: turn.w });
      }
    }
    return marks;
  }, [curve, width, endT]);
  return (
    <group>
      {dashes.map((mark, index) => (
        <mesh key={index} position={[mark.x, mark.y, mark.z]} quaternion={new THREE.Quaternion(mark.qx, mark.qy, mark.qz, mark.qw)}>
          <boxGeometry args={[0.012, 0.02, 0.004]} />
          <meshStandardMaterial color="#2c241c" roughness={0.86} />
        </mesh>
      ))}
    </group>
  );
}

function StrapLoop({ width, leather, y }: { width: number; leather: string; y: number }) {
  const geometry = useMemo(() => {
    const outerW = width * 1.05;
    const outerD = 0.132;
    const innerW = width * 0.96;
    const innerD = 0.102;
    const bandH = 0.082;
    const outer = roundedRect(outerW, outerD, 0.028);
    const hole = roundedRect(innerW, innerD, 0.018);
    const pts = hole.getPoints(16);
    pts.reverse();
    outer.holes.push(new THREE.Path(pts));
    const geo = new THREE.ExtrudeGeometry(outer, {
      depth: bandH,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
      curveSegments: 10,
    });
    geo.translate(0, 0, -bandH * 0.5);
    geo.rotateX(Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }, [width]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} position={[0, y, 0]}>
      <meshStandardMaterial color={leather} roughness={0.84} metalness={0.02} envMapIntensity={0.05} />
    </mesh>
  );
}

function EdgeStitch({ width, leather }: { width: number; leather: string }) {
  const thread = leather.startsWith("#") ? "#2c241c" : "#2c241c";
  return (
    <group>
      {[-1, 1].map((side) =>
        [0, 1, 2, 3, 4, 5, 6].map((step) => (
          <mesh key={`${side}-${step}`} position={[side * width * 0.36, 0.06 + step * 0.05, 0.006]}>
            <boxGeometry args={[0.01, 0.018, 0.004]} />
            <meshStandardMaterial color={thread} roughness={0.8} />
          </mesh>
        )),
      )}
    </group>
  );
}

function LeatherKeepers({ width, leather, yBase }: { width: number; leather: string; yBase: number }) {
  return (
    <group>
      <StrapLoop width={width} leather={leather} y={yBase} />
      <StrapLoop width={width} leather={leather} y={yBase + 0.125} />
    </group>
  );
}

function SidePushers({ x, y = 0, finish }: { x: number; y?: number; finish: { color: string; metalness: number; roughness: number; envMapIntensity?: number } }) {
  const button = (side: 1 | -1) => (
    <mesh position={[side * x, y, 0.012]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.026, 0.026, 0.046, 16]} />
      <meshStandardMaterial {...finish} />
    </mesh>
  );
  return (
    <group>
      {button(1)}
      {button(-1)}
    </group>
  );
}

function brushTexture(color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 160;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.fillStyle = color;
  g.fillRect(0, 0, 64, 160);
  g.strokeStyle = "rgba(255,255,255,0.06)";
  g.lineWidth = 1;
  for (let y = 1; y < 160; y += 3) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(64, y);
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function WatchEmblem({ size, color, position = [0, 0, 0], matte = false }: { size: number; color: string; position?: [number, number, number]; matte?: boolean }) {
  const arc = useMemo(() => {
    const points: THREE.Vector3[] = [];
    // Leave a gap on the right, forming a raised C-shaped mark rather than a flat circular decal.
    for (let i = 0; i <= 48; i++) {
      const angle = 0.48 + (i / 48) * (Math.PI * 2 - 0.96);
      points.push(new THREE.Vector3(Math.cos(angle) * size * 0.62, Math.sin(angle) * size * 0.62, 0));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 56, size * 0.075, 8, false);
  }, [size]);
  useEffect(() => () => arc.dispose(), [arc]);
  return (
    <group position={position}>
      <mesh geometry={arc}>
        <meshStandardMaterial color={color} metalness={matte ? 0.08 : 0.9} roughness={matte ? 0.62 : 0.22} envMapIntensity={matte ? 0.02 : 1} />
      </mesh>
      <mesh position={[0, 0, size * 0.1]} rotation={[0, 0, -Math.PI / 4]}>
        <boxGeometry args={[size * 0.15, size * 1.25, size * 0.14]} />
        <meshStandardMaterial color={color} metalness={matte ? 0.08 : 0.92} roughness={matte ? 0.62 : 0.2} envMapIntensity={matte ? 0.02 : 1} />
      </mesh>
      <mesh position={[size * 0.12, -size * 0.08, size * 0.11]}>
        <boxGeometry args={[size * 0.48, size * 0.09, size * 0.12]} />
        <meshStandardMaterial color={color} metalness={matte ? 0.08 : 0.9} roughness={matte ? 0.62 : 0.22} envMapIntensity={matte ? 0.02 : 1} />
      </mesh>
    </group>
  );
}

function isBlueMeshSteel(color: string) {
  const value = Number.parseInt(color.slice(1), 16);
  if (!Number.isFinite(value)) return false;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return blue > red + 32 && blue > green + 4 && blue > 80;
}

function isCoolGreyMeshSteel(color: string) {
  if (warmMetal(color) || isBlueMeshSteel(color)) return false;
  const value = Number.parseInt(color.slice(1), 16);
  if (!Number.isFinite(value)) return false;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  const luma = (red + green + blue) / 3;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return luma > 72 && luma < 176 && spread < 44;
}

function isPaleGoldMesh(color: string) {
  if (!warmMetal(color)) return false;
  const value = Number.parseInt(color.slice(1), 16);
  if (!Number.isFinite(value)) return false;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return (red + green + blue) / 3 > 168;
}

/** Pale-gold CK mesh lock. Modeled cover, no clasp photo. */
function CalvinKleinMeshLock({ width, metal }: { width: number; metal: string }) {
  const [mark, setMark] = useState<THREE.CanvasTexture | null>(null);
  const across = width * 0.96;
  const along = 0.38;
  const depth = 0.028;
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 1024);
    ctx.fillStyle = "rgba(86,58,24,0.78)";
    ctx.font = "600 72px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.translate(128, 512);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("Calvin Klein", 0, 0);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    setMark(map);
    return () => map.dispose();
  }, []);
  const gold = { color: metal, metalness: 0.62, roughness: 0.3, envMapIntensity: 0.2 };
  const bright = { color: shiftHex(metal, 10), metalness: 0.58, roughness: 0.34, envMapIntensity: 0.16 };
  return (
    <group>
      <RoundedBox args={[across, along, depth]} radius={0.01} smoothness={4}>
        <meshStandardMaterial {...gold} />
      </RoundedBox>
      <RoundedBox args={[across * 0.86, along * 0.68, 0.004]} radius={0.006} smoothness={3} position={[0, -along * 0.02, depth * 0.52]}>
        <meshStandardMaterial {...bright} />
      </RoundedBox>
      {mark ? (
        <mesh position={[0, -along * 0.02, depth * 0.52 + 0.004]}>
          <planeGeometry args={[across * 0.28, along * 0.62]} />
          <meshBasicMaterial map={mark} transparent toneMapped={false} depthWrite={false} />
        </mesh>
      ) : null}
      <RoundedBox args={[across * 0.7, along * 0.16, 0.014]} radius={0.006} smoothness={3} position={[0, along * 0.46, 0.002]}>
        <meshStandardMaterial {...gold} />
      </RoundedBox>
      <mesh position={[0, along * 0.34, depth * 0.42]}>
        <boxGeometry args={[across * 0.48, 0.005, 0.003]} />
        <meshStandardMaterial color={shiftHex(metal, -28)} metalness={0.45} roughness={0.42} />
      </mesh>
      {[-1, 1].map((end) => (
        <mesh key={end} position={[0, end * along * 0.5, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.009, 0.009, across * 0.58, 14]} />
          <meshStandardMaterial {...gold} />
        </mesh>
      ))}
    </group>
  );
}

function nearColorHex(a: string, b: string, tolerance: number) {
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  if (!Number.isFinite(pa) || !Number.isFinite(pb)) return false;
  const ar = (pa >> 16) & 255;
  const ag = (pa >> 8) & 255;
  const ab = pa & 255;
  const br = (pb >> 16) & 255;
  const bg = (pb >> 8) & 255;
  const bb = pb & 255;
  return Math.abs(ar - br) + Math.abs(ag - bg) + Math.abs(ab - bb) < tolerance;
}

function meshDressClasp(bandMetal: string, caseMetal: string | undefined, meshDressLock: boolean) {
  if (isPaleGoldMesh(bandMetal)) return false;
  if (meshDressLock) return true;
  if (isCoolGreyMeshSteel(bandMetal) || isBlueMeshSteel(bandMetal)) return true;
  return Boolean(caseMetal && tintedMetal(caseMetal) && isCoolGreyMeshSteel(bandMetal));
}

function roundMeshLock(metal: string, caseMetal: string | undefined) {
  if (isPaleGoldMesh(metal)) return false;
  if (caseMetal && (tintedMetal(caseMetal) || warmMetal(caseMetal)) && !nearColorHex(caseMetal, metal, 28)) return true;
  return isCoolGreyMeshSteel(metal) || isBlueMeshSteel(metal);
}

/** One face texture: brushed field + darker vertical letters (bump picks up the grooves). */
function useBeringLockFace(word: string, metal: string) {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 640;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const base = Number.parseInt(metal.slice(1), 16);
    const r = (base >> 16) & 255;
    const g = (base >> 8) & 255;
    const b = base & 255;
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (let x = 1; x < canvas.width; x += 3) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    const groove = tintedMetal(metal)
      ? `rgb(${Math.max(0, r - 42)},${Math.max(0, g - 34)},${Math.max(0, b - 20)})`
      : `rgb(${Math.max(0, r - 36)},${Math.max(0, g - 36)},${Math.max(0, b - 36)})`;
    ctx.fillStyle = groove;
    ctx.font = "700 64px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const chars = word.split("");
    const step = Math.min(82, Math.floor((canvas.height - 48) / Math.max(1, chars.length)));
    const startY = (canvas.height - step * (chars.length - 1)) / 2;
    chars.forEach((ch, index) => {
      const y = startY + index * step;
      ctx.fillText(ch, canvas.width / 2, y);
      ctx.strokeStyle = tintedMetal(metal)
        ? `rgb(${Math.max(0, r - 56)},${Math.max(0, g - 48)},${Math.max(0, b - 28)})`
        : `rgb(${Math.max(0, r - 52)},${Math.max(0, g - 52)},${Math.max(0, b - 52)})`;
      ctx.lineWidth = 1.5;
      ctx.strokeText(ch, canvas.width / 2, y);
    });
    const colorMap = new THREE.CanvasTexture(canvas);
    colorMap.colorSpace = THREE.SRGBColorSpace;
    colorMap.anisotropy = 8;
    colorMap.needsUpdate = true;
    const relief = createEngravingMaps(canvas);
    if (!relief) {
      colorMap.dispose();
      return null;
    }
    return { colorMap, relief };
  }, [word, metal]);
}

/** Milanese foldover (BERING back): wide plate, safety lip, vertical BERING on brushed door. */
function BeringMeshLock({ width, metal, word = "BERING" }: { width: number; metal: string; word?: string }) {
  const face = useBeringLockFace(word, metal);
  useEffect(
    () => () => {
      face?.colorMap.dispose();
      face?.relief?.bumpMap.dispose();
      face?.relief?.roughnessMap.dispose();
    },
    [face],
  );
  const across = width * 0.96;
  const along = 0.34;
  const depth = 0.03;
  const faceZ = depth * 0.52;
  const steel = {
    color: metal,
    metalness: tintedMetal(metal) ? 0.68 : 0.64,
    roughness: tintedMetal(metal) ? 0.32 : 0.28,
    envMapIntensity: 0.24,
  };
  const lip = { ...steel, color: shiftHex(metal, 10), metalness: 0.76, roughness: 0.24 };
  return (
    <group>
      <RoundedBox args={[across, along, depth]} radius={0.01} smoothness={4}>
        <meshStandardMaterial {...steel} />
      </RoundedBox>
      <RoundedBox args={[across * 0.9, along * 0.8, 0.003]} radius={0.005} smoothness={3} position={[0, -along * 0.02, faceZ - 0.002]}>
        <meshStandardMaterial color={shiftHex(metal, -12)} metalness={0.58} roughness={0.36} envMapIntensity={0.16} />
      </RoundedBox>
      {face ? (
        <mesh position={[0, -along * 0.02, faceZ + 0.003]} renderOrder={2}>
          <planeGeometry args={[across * 0.26, along * 0.72]} />
          <meshStandardMaterial
            map={face.colorMap}
            color="#ffffff"
            bumpMap={face.relief.bumpMap}
            bumpScale={0.052}
            roughnessMap={face.relief.roughnessMap}
            metalness={steel.metalness}
            roughness={steel.roughness + 0.06}
            envMapIntensity={steel.envMapIntensity + 0.12}
            polygonOffset
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-2}
          />
        </mesh>
      ) : null}
      <RoundedBox args={[across * 0.72, along * 0.18, 0.014]} radius={0.006} smoothness={3} position={[0, along * 0.44, 0.003]}>
        <meshStandardMaterial {...lip} />
      </RoundedBox>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * across * 0.38, along * 0.44, 0.001]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.007, 0.007, 0.018, 10]} />
          <meshStandardMaterial {...lip} />
        </mesh>
      ))}
      <mesh position={[0, along * 0.31, faceZ + 0.003]}>
        <boxGeometry args={[across * 0.5, 0.005, 0.003]} />
        <meshStandardMaterial color={shiftHex(metal, -36)} metalness={0.46} roughness={0.42} />
      </mesh>
      {[-1, 1].map((end) => (
        <mesh key={end} position={[0, end * along * 0.5, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.01, 0.01, across * 0.62, 14]} />
          <meshStandardMaterial {...steel} />
        </mesh>
      ))}
      <RoundedBox args={[across * 0.86, along * 0.06, 0.008]} radius={0.003} smoothness={2} position={[0, -along * 0.45, faceZ - 0.004]}>
        <meshStandardMaterial color={shiftHex(metal, -28)} metalness={0.52} roughness={0.4} />
      </RoundedBox>
    </group>
  );
}

function FoldLock({
  width,
  height,
  metal,
  map,
  plateZ,
  frameOnly = false,
  meetStrap = false,
  modeledSquareChrono = false,
  modelSpecificLockFit = false,
}: {
  width: number;
  height: number;
  metal: string;
  map: THREE.Texture | null;
  plateZ: number;
  frameOnly?: boolean;
  /** Mesh lock. The plate runs the full opening so the band meets both ends. */
  meetStrap?: boolean;
  modeledSquareChrono?: boolean;
  modelSpecificLockFit?: boolean;
}) {
  const wing = Math.max(0.018, width * CLASP_LOCK.wing);
  const buttonH = Math.max(0.036, height * CLASP_LOCK.button);
  const brushed = useMemo(() => (frameOnly ? null : brushTexture(metal)), [frameOnly, metal]);
  useEffect(() => () => brushed?.dispose(), [brushed]);
  const frame = { color: metal, metalness: 0.72, roughness: 0.28, envMapIntensity: 0.2 };
  if (meetStrap) {
    const coverW = width * 1.02;
    const coverH = height;
    const depth = MESH_PLATE.depth;
    const faceZ = depth * 0.62;
    const bar = { color: metal, metalness: 0.82, roughness: 0.2, envMapIntensity: 0.24 };
    return (
      <group>
        <RoundedBox args={[coverW, coverH, depth]} radius={0.005} smoothness={2} position={[0, 0, faceZ - depth * 0.5]}>
          <meshStandardMaterial color={metal} metalness={0.62} roughness={0.28} envMapIntensity={0.34} />
        </RoundedBox>
        {!modeledSquareChrono ? <>
        <mesh position={[0, coverH * 0.5, faceZ - 0.008]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.018, 0.018, coverW, 16]} />
          <meshStandardMaterial {...bar} />
        </mesh>
        <mesh position={[0, -coverH * 0.5, faceZ - 0.008]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.015, 0.015, coverW, 14]} />
          <meshStandardMaterial {...bar} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * coverW * 0.5, coverH * 0.02, faceZ - depth * 0.35]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.011, 0.011, 0.014, 12]} />
            <meshStandardMaterial {...bar} />
          </mesh>
        ))}</> : null}
        {brushed && !map ? (
          <mesh position={[0, 0, faceZ + 0.001]}>
            <planeGeometry args={[coverW * 0.96, coverH * 0.88]} />
            <meshStandardMaterial map={brushed} color="#ffffff" metalness={0.5} roughness={0.38} envMapIntensity={0.32} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
          </mesh>
        ) : null}
        {map && !modeledSquareChrono ? <ClaspPhoto map={map} width={coverW * 0.96} height={coverH * 0.9} z={faceZ + 0.004} arch={0} spin={0} outerOnly crisp /> : null}
        {modeledSquareChrono ? <>
          <RoundedBox args={[coverW * 0.86, coverH * 0.78, 0.008]} radius={0.012} smoothness={3} position={[0, 0, faceZ + depth * 0.5 + 0.004]}>
            <meshStandardMaterial color="#090a0c" metalness={0.72} roughness={0.2} envMapIntensity={0.28} />
          </RoundedBox>
          <WatchEmblem
            size={Math.min(coverH * 0.34, coverW * 0.20)}
            color={modelSpecificLockFit ? "#c5c8ca" : "#111214"}
            matte={!modelSpecificLockFit}
            position={[0, 0, faceZ + depth * 0.5 + 0.012]}
          />
        </> : null}
        {/* The mesh safety lock has a separate folding blade on the wrist side.
            Keep it behind the photographed cover so it appears when the watch
            is orbited to the inside of the band. */}
        <group position={[0, 0, faceZ - depth * 0.72]}>
          {[-1, 1].map((leaf) => (
            <group key={leaf} position={[0, leaf * coverH * 0.235, -0.012]}>
              <RoundedBox args={[coverW * 0.84, coverH * 0.47, 0.014]} radius={0.006} smoothness={2}>
                <meshStandardMaterial color={metal} metalness={0.76} roughness={0.28} envMapIntensity={0.24} />
              </RoundedBox>
              <RoundedBox args={[coverW * 0.68, coverH * 0.08, 0.004]} radius={0.003} smoothness={2} position={[0, 0, 0.009]}>
                <meshStandardMaterial color={shiftHex(metal, 18)} metalness={0.82} roughness={0.22} />
              </RoundedBox>
            </group>
          ))}
          {/* Hinge bars stay inside the plate width. MESH_PLATE.sidePast is 0: no pin past either side. */}
          {!modeledSquareChrono ? [-1, 1].map((end) => (
            <mesh key={`hinge-${end}`} position={[0, end * coverH * 0.48, -0.008]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.014, 0.014, coverW * 0.9, 14]} />
              <meshStandardMaterial {...bar} />
            </mesh>
          )) : null}
        </group>
      </group>
    );
  }
  const plate = width - wing * 2.2;
  const coverSpan = height * 0.7;
  const wingSpan = height * 0.92;
  const buttonY = height * 0.5 + buttonH * 0.35;
  return (
    <group>
      {[-1, 1].map((side) => (
        <RoundedBox key={side} args={[wing, wingSpan, 0.02]} radius={0.004} smoothness={2} position={[side * (width * 0.5 - wing * 0.4), 0, 0.01]}>
          <meshStandardMaterial {...frame} />
        </RoundedBox>
      ))}
      <RoundedBox args={[width * 0.26, buttonH, 0.014]} radius={0.004} smoothness={2} position={[0, buttonY, 0.024]}>
        <meshStandardMaterial color={metal} metalness={0.82} roughness={0.2} />
      </RoundedBox>
      <RoundedBox args={[width * 0.7, Math.max(0.02, height * 0.09), 0.012]} radius={0.003} smoothness={2} position={[0, -height * 0.46, 0.02]}>
        <meshStandardMaterial {...frame} />
      </RoundedBox>
      {frameOnly ? null : (
        <>
          <group position={[0, 0, plateZ - 0.01]}>
            <CurvedCover width={plate} span={coverSpan} depth={0.018} arch={0.006} material={{ color: metal, metalness: 0.58, roughness: 0.42, envMapIntensity: 0.16 }} />
          </group>
          {brushed ? (
            <mesh position={[0, 0, plateZ]}>
              <planeGeometry args={[plate * 0.94, height * 0.62]} />
              <meshStandardMaterial map={brushed} color="#ffffff" metalness={0.5} roughness={0.38} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
            </mesh>
          ) : null}
          {map ? <ClaspPhoto map={map} width={plate * 0.9} height={height * 0.58} z={plateZ + 0.006} arch={0.005} /> : null}
        </>
      )}
    </group>
  );
}

function ClaspShape({
  kind,
  width,
  metal,
  face,
  pushers = false,
  modeledSquareChrono = false,
  modelSpecificLockFit = false,
  flutedDressFit = false,
  centerFold = false,
  leather = null,
  innerLeather = null,
  opening = 0,
  caseMetal,
  meshDressLock = false,
}: {
  kind: "mesh" | "links" | "buckle" | "butterfly" | "hook";
  width: number;
  metal: string;
  face?: HTMLCanvasElement | null;
  pushers?: boolean;
  modeledSquareChrono?: boolean;
  modelSpecificLockFit?: boolean;
  flutedDressFit?: boolean;
  centerFold?: boolean;
  leather?: string | null;
  innerLeather?: string | null;
  /** Distance between the two strap ends. The mesh plate fills it. */
  opening?: number;
  caseMetal?: string;
  meshDressLock?: boolean;
}) {
  const claspMap = useCanvasMap(face ?? null);
  const warm = warmMetal(metal);
  const finish = warm
    ? { color: metal, metalness: 0.52, roughness: 0.26, envMapIntensity: 0.16 }
    : { color: metal, metalness: 0.48, roughness: 0.28, envMapIntensity: 0.14 };
  const innerFinish = warm
    ? { color: metal, metalness: 0.56, roughness: 0.28, envMapIntensity: 0.16 }
    : { color: metal, metalness: 0.54, roughness: 0.28, envMapIntensity: 0.14 };

  // This model has a dedicated clasp construction. Keep it ahead of the
  // generic clasp-type branches so classification can't put a clasp photo
  // decal back onto its front or reverse face.
  if (modeledSquareChrono) {
    const plateW = width * (modelSpecificLockFit ? 1.02 : 0.92);
    const plateH = modelSpecificLockFit
      ? Math.max(SQUARE_MESH_PROFILE.lockHeight, Math.min(0.54, opening + 0.05))
      : SQUARE_MESH_PROFILE.lockHeight;
    return (
      <FoldLock
        width={plateW}
        height={plateH}
        metal={metal}
        map={null}
        plateZ={CLASP_PLATE_Z.mesh}
        meetStrap
        modeledSquareChrono
        modelSpecificLockFit={modelSpecificLockFit}
      />
    );
  }

  if (flutedDressFit) {
    // The reference clasp is a low rectangular cover spanning the bracelet,
    // with small rounded hinge caps extending past its left and right edges.
    const plateW = width * 1.02;
    const plateH = Math.min(0.34, Math.max(0.27, width * 0.4, opening * 0.5));
    const sideCapW = width * 0.105;
    return (
      <group>
        <RoundedBox args={[plateW, plateH, 0.028]} radius={0.012} smoothness={4}>
          <meshStandardMaterial color={metal} metalness={0.74} roughness={0.34} envMapIntensity={0.28} />
        </RoundedBox>
        <RoundedBox args={[plateW * 0.94, plateH * 0.84, 0.004]} radius={0.009} smoothness={3} position={[0, 0, 0.016]}>
          <meshStandardMaterial color={shiftHex(metal, 8)} metalness={0.72} roughness={0.38} envMapIntensity={0.22} />
        </RoundedBox>
        {claspMap && face ? (
          <ClaspPhoto map={claspMap} width={plateW * 0.82} height={plateH * 0.76} z={0.019} arch={0} />
        ) : (
          <mesh position={[0, 0, 0.019]}>
            <planeGeometry args={[plateW * 0.82, plateH * 0.5]} />
            <meshStandardMaterial color={shiftHex(metal, -12)} metalness={0.7} roughness={0.36} envMapIntensity={0.2} />
          </mesh>
        )}
        {[-1, 1].map((side) => (
          <group key={`ballade-release-${side}`} position={[side * (plateW / 2 + sideCapW * 0.42), 0, 0.001]}>
            <RoundedBox args={[sideCapW, plateH * 0.5, 0.024]} radius={0.012} smoothness={4}>
              <meshStandardMaterial color={shiftHex(metal, 5)} metalness={0.78} roughness={0.3} envMapIntensity={0.26} />
            </RoundedBox>
          </group>
        ))}
        {/* Folding leaves sit on the wrist side of the cover and show from inside. */}
        {[-1, 1].map((leaf) => (
          <RoundedBox key={`ballade-leaf-${leaf}`} args={[plateW * 0.72, plateH * 0.44, 0.018]} radius={0.009} smoothness={3} position={[0, leaf * plateH * 0.28, -0.032]}>
            <meshStandardMaterial color={shiftHex(metal, -8)} metalness={0.78} roughness={0.34} envMapIntensity={0.28} />
          </RoundedBox>
        ))}
        <RoundedBox args={[plateW * 0.32, 0.035, 0.02]} radius={0.008} smoothness={2} position={[0, 0, -0.045]}>
          <meshStandardMaterial color={shiftHex(metal, -28)} metalness={0.78} roughness={0.3} />
        </RoundedBox>
      </group>
    );
  }

  if (kind === "buckle") {
    const frameW = width * 0.9;
    const frameH = frameW * 0.62;
    const strapColor = leather ?? metal;
    const pinLen = frameH * 0.72;
    return (
      <group>
        {leather ? (
          <RoundedBox args={[width * 0.72, frameH * 1.15, 0.018]} radius={0.006} smoothness={2} position={[0, -frameH * 0.08, 0.012]}>
            <meshStandardMaterial color={strapColor} roughness={0.82} metalness={0.03} envMapIntensity={0.05} />
          </RoundedBox>
        ) : null}
        <group position={[0, 0, 0.028]}>
          <BuckleFrame width={frameW} height={frameH} material={finish} />
        </group>
        <mesh position={[0, frameH * 0.08, 0.05]} rotation={[-0.02, 0, 0]}>
          <cylinderGeometry args={[0.008, 0.011, pinLen, 12]} />
          <meshStandardMaterial {...finish} />
        </mesh>
        {leather ? (
          <group position={[0, -frameH * 0.78, 0.02]}>
            <RoundedBox args={[width * 0.55, frameH * 0.42, 0.016]} radius={0.004} smoothness={2}>
              <meshStandardMaterial color={strapColor} roughness={0.82} metalness={0.03} envMapIntensity={0.05} />
            </RoundedBox>
            {claspMap ? (
              <ClaspPhoto map={claspMap} width={frameW * 0.28} height={frameH * 0.32} z={0.012} arch={0} flip />
            ) : null}
          </group>
        ) : claspMap ? (
          <ClaspPhoto map={claspMap} width={frameW * 0.4} height={frameH * 0.22} z={0.05} arch={0} flip />
        ) : null}
      </group>
    );
  }

  if (kind === "butterfly" && centerFold) {
    const plateW = width * 0.42;
    const plateH = 0.2;
    return (
      <group>
        <CurvedCover width={plateW} span={plateH} depth={0.02} arch={0.008} material={finish} />
        <mesh position={[0, 0, 0.016]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.026, 0.026, 0.01, 18]} />
          <meshStandardMaterial {...finish} />
        </mesh>
      </group>
    );
  }

  if (kind === "butterfly") {
    const hasPlate = Boolean(claspMap && face);
    const plateW = width * 0.98;
    const plateH = hasPlate && face ? Math.min(0.52, Math.max(0.4, plateW * (face.height / face.width))) : 0.24;
    return (
      <group>
        {hasPlate && claspMap ? (
          <>
            <CurvedCover width={plateW} span={plateH} depth={0.032} arch={0.018} material={finish} />
            <ClaspPhoto map={claspMap} width={plateW * 0.96} height={plateH * 0.94} z={CLASP_PLATE_Z.butterfly} arch={0.008} />
            <mesh position={[0, 0, -0.02]}>
              <boxGeometry args={[plateW * 0.96, 0.005, 0.004]} />
              <meshStandardMaterial color="#2a2d32" roughness={0.6} />
            </mesh>
          </>
        ) : (
          <>
            <group position={[0, 0, SIMPLE_LOCK_Z]}>
              <CurvedCover width={plateW} span={0.32} depth={0.024} arch={0.012} material={finish} />
              <FoldLock width={plateW} height={0.32} metal={metal} map={null} plateZ={0} frameOnly />
            </group>
            <mesh position={[0, 0.16, 0.004]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.012, 0.012, plateW, 10]} />
              <meshStandardMaterial {...finish} />
            </mesh>
            <mesh position={[0, -0.16, 0.004]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.012, 0.012, plateW, 10]} />
              <meshStandardMaterial {...finish} />
            </mesh>
          </>
        )}
        {hasPlate && pushers ? <SidePushers x={plateW * 0.51} finish={finish} /> : null}
        {hasPlate ? (
        <group position={[0, 0, -0.045]}>
          <RoundedBox args={[width * 0.44, 0.065, 0.026]} radius={0.006} smoothness={2} position={[0, 0, -0.008]}>
            <meshStandardMaterial {...innerFinish} />
          </RoundedBox>
          <group position={[0, 0.13, 0.004]}>
            <CurvedBlade width={width * 0.54} span={0.24} arch={0.024} material={innerFinish} />
          </group>
          <group position={[0, -0.13, 0.004]}>
            <CurvedBlade width={width * 0.54} span={0.24} arch={0.024} material={innerFinish} />
          </group>
          <mesh position={[0, 0.24, 0.02]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.01, 0.01, width * 0.68, 10]} />
            <meshStandardMaterial {...innerFinish} />
          </mesh>
          <mesh position={[0, -0.24, 0.02]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.01, 0.01, width * 0.68, 10]} />
            <meshStandardMaterial {...innerFinish} />
          </mesh>
        </group>
        ) : null}
      </group>
    );
  }

  if (kind === "hook") {
    const clampW = width * 1.02;
    const clampH = 0.24;
    return (
      <group>
        <CurvedCover width={clampW} span={clampH} depth={0.032} arch={0.012} material={finish} />
        <RoundedBox args={[clampW * 0.78, clampH * 0.56, 0.016]} radius={0.004} smoothness={2} position={[0, 0.02, 0.022]} rotation={[0.1, 0, 0]}>
          <meshStandardMaterial {...innerFinish} />
        </RoundedBox>
        <mesh position={[0, -clampH * 0.36, -0.022]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.012, 0.012, clampW * 0.86, 10]} />
          <meshStandardMaterial {...finish} />
        </mesh>
      </group>
    );
  }

  if (kind === "mesh" && !modeledSquareChrono) {
    if (isPaleGoldMesh(metal)) return <CalvinKleinMeshLock width={width} metal={metal} />;
    if (claspMap && face) {
      const plateW = width * 0.92;
      const plateH = Math.min(0.38, Math.max(0.3, width * 0.42));
      return (
        <FoldLock
          width={plateW}
          height={plateH}
          metal={metal}
          map={claspMap}
          plateZ={CLASP_PLATE_Z.mesh}
          meetStrap
          modeledSquareChrono={false}
        />
      );
    }
    const procedural =
      meshDressLock || meshDressClasp(metal, caseMetal, meshDressLock) || roundMeshLock(metal, caseMetal);
    if (procedural) {
      const lockMetal =
        caseMetal && (tintedMetal(caseMetal) || warmMetal(caseMetal)) && !nearColorHex(caseMetal, metal, 28) ? caseMetal : metal;
      return <BeringMeshLock width={width} metal={lockMetal} />;
    }
  }

  if (kind === "mesh") {
    const plateW = width * 0.92;
    const plateH = modeledSquareChrono
      ? SQUARE_MESH_PROFILE.lockHeight
      : Math.min(0.38, Math.max(0.3, width * 0.42));
    return (
      <FoldLock
        width={plateW}
        height={plateH}
        metal={metal}
        map={null}
        plateZ={CLASP_PLATE_Z.mesh}
        meetStrap
        modeledSquareChrono={modeledSquareChrono}
      />
    );
  }

  // Single / Push-button foldover deployant ("links")
  const plateW = width * 1.02;
  const plateH = leather
    ? claspMap && face
      ? Math.min(0.32, Math.max(0.22, plateW * (face.height / face.width)))
      : 0.28
    : claspMap && face
      ? Math.min(0.62, Math.max(0.22, plateW * (face.height / Math.max(1, face.width))))
      : 0.28;
  // On leather straps (halfT = 0.05), seat the clasp bridge cleanly clear of halfT = 0.05 so zero Z-fighting occurs.
  const bridgeZ = leather ? 0.064 : claspMap ? 0 : SIMPLE_LOCK_Z;
  return (
    <group>
      <group position={[0, 0, bridgeZ]}>
        <CurvedCover width={plateW} span={plateH} depth={leather ? 0.024 : 0.024} arch={leather ? 0.012 : 0.012} material={finish} />
        {claspMap ? (
          <ClaspPhoto
            map={claspMap}
            width={plateW * (leather ? 0.92 : 0.98)}
            height={plateH * (leather ? 0.86 : 0.96)}
            z={leather ? CLASP_PLATE_Z.leather : CLASP_PLATE_Z.deployant}
            arch={0.006}
            crisp={!leather}
          />
        ) : null}
      </group>
      {leather ? (
        <group>
          <RoundedBox args={[0.024, plateH * 0.88, 0.115]} radius={0.006} smoothness={2} position={[plateW * 0.504, 0, 0.016]}>
            <meshStandardMaterial {...finish} />
          </RoundedBox>
          <RoundedBox args={[0.024, plateH * 0.88, 0.115]} radius={0.006} smoothness={2} position={[-plateW * 0.504, 0, 0.016]}>
            <meshStandardMaterial {...finish} />
          </RoundedBox>
        </group>
      ) : null}
      {pushers ? (
        <group position={[0, 0, leather ? 0.028 : 0]}>
          <SidePushers x={plateW * 0.51} finish={finish} />
        </group>
      ) : null}
      {!leather && !claspMap ? (
        <group position={[0, 0, bridgeZ]}>
          <FoldLock width={plateW} height={plateH} metal={metal} map={null} plateZ={0} frameOnly />
        </group>
      ) : null}
      {/* The photographed clasp image is only its outside cover. Keep the deployant
          mechanism on the inside as real geometry so the bracelet is complete when
          the user orbits to the back. */}
      {!leather ? (
        <group position={[0, 0, -0.044]}>
          <CurvedBlade width={plateW * 0.62} span={plateH * 0.44} arch={0.026} material={innerFinish} />
          <group position={[0, plateH * 0.27, 0.002]}>
            <CurvedBlade width={plateW * 0.58} span={plateH * 0.4} arch={0.024} material={innerFinish} />
          </group>
          <group position={[0, -plateH * 0.27, 0.002]}>
            <CurvedBlade width={plateW * 0.58} span={plateH * 0.4} arch={0.024} material={innerFinish} />
          </group>
          {[-1, 1].map((end) => (
            <mesh key={end} position={[0, end * plateH * 0.48, 0.012]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.009, 0.009, plateW * 0.76, 12]} />
              <meshStandardMaterial {...innerFinish} />
            </mesh>
          ))}
        </group>
      ) : !claspMap ? (
        <group position={[0, 0, -0.058]}>
          <CurvedBlade width={plateW * 0.58} span={plateH * 0.96} arch={0.036} material={innerFinish} />
        </group>
      ) : null}
      {leather ? <LeatherKeepers width={width} leather={leather} yBase={plateH * 0.95} /> : null}
      {!claspMap ? (
        <>
          <mesh position={[0, plateH * 0.5, leather ? -0.048 : 0.004]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.012, 0.012, leather ? plateW * 0.6 : plateW, 10]} />
            <meshStandardMaterial {...finish} />
          </mesh>
          <mesh position={[0, -plateH * 0.5, leather ? -0.048 : 0.004]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.012, 0.012, leather ? plateW * 0.6 : plateW, 10]} />
            <meshStandardMaterial {...finish} />
          </mesh>
        </>
      ) : null}
    </group>
  );
}

/** Steel deployant with gold centre bar and scripted mark (25200198 class). */
function CalvinKleinSteelDeployant({ width, steel, gold }: { width: number; steel: string; gold: string }) {
  const [mark, setMark] = useState<THREE.CanvasTexture | null>(null);
  const plateW = width * 1.02;
  const plateH = Math.max(0.26, Math.min(0.34, width * 0.4));
  const steelFinish = { color: steel, metalness: 0.76, roughness: 0.24, envMapIntensity: 0.3 };
  const goldFinish = { color: gold, metalness: 0.82, roughness: 0.2, envMapIntensity: 0.34 };
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 192;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 768, 192);
    ctx.fillStyle = "rgba(118,86,36,0.82)";
    ctx.font = "500 54px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Calvin Klein", 384, 96);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    setMark(map);
    return () => map.dispose();
  }, []);
  return (
    <group>
      <RoundedBox args={[plateW, plateH, 0.024]} radius={0.01} smoothness={3}>
        <meshStandardMaterial {...steelFinish} />
      </RoundedBox>
      <RoundedBox args={[width * 0.24, plateH * 0.9, 0.006]} radius={0.004} smoothness={2} position={[0, 0, 0.014]}>
        <meshStandardMaterial {...goldFinish} />
      </RoundedBox>
      {mark ? (
        <mesh position={[0, 0, 0.016]}>
          <planeGeometry args={[plateW * 0.62, plateH * 0.34]} />
          <meshBasicMaterial map={mark} transparent toneMapped={false} depthWrite={false} />
        </mesh>
      ) : null}
      <RoundedBox args={[0.032, plateH * 0.42, 0.016]} radius={0.006} smoothness={2} position={[plateW * 0.47, 0, 0.01]}>
        <meshStandardMaterial color={shiftHex(steel, -22)} metalness={0.7} roughness={0.32} />
      </RoundedBox>
      <group position={[0, 0, -0.042]}>
        <CurvedBlade width={plateW * 0.6} span={plateH * 0.42} arch={0.024} material={steelFinish} />
        {[-1, 1].map((leaf) => (
          <group key={leaf} position={[0, leaf * plateH * 0.26, 0.002]}>
            <CurvedBlade width={plateW * 0.56} span={plateH * 0.36} arch={0.022} material={steelFinish} />
          </group>
        ))}
        <mesh position={[0, 0, 0.01]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.008, 0.008, plateW * 0.72, 12]} />
          <meshStandardMaterial {...steelFinish} />
        </mesh>
      </group>
    </group>
  );
}

/** Full gold two-tone CK clasp. Cover spans the bracelet; word reads across. */
function CalvinKleinClosure({
  width,
  gold,
  steel,
}: {
  width: number;
  metal: string;
  gold: string;
  /** Inner fold blades; the outer cover stays gold. */
  steel?: string;
}) {
  const [mark, setMark] = useState<THREE.CanvasTexture | null>(null);
  const across = width * 0.98;
  const along = Math.max(0.2, width * 0.44);
  const depth = 0.026;
  const innerSteel = steel ?? shiftHex(gold, -72);
  const steelFinish = { color: innerSteel, metalness: 0.76, roughness: 0.26, envMapIntensity: 0.3 };
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 1024, 256);
    ctx.fillStyle = "rgba(86,58,24,0.72)";
    ctx.font = "500 92px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Calvin Klein", 512, 128);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    setMark(map);
    return () => map.dispose();
  }, []);
  const plate = { color: gold, metalness: 0.78, roughness: 0.28, envMapIntensity: 0.32 };
  return (
    <group>
      <RoundedBox args={[across, along, depth]} radius={0.02} smoothness={4}>
        <meshStandardMaterial {...plate} />
      </RoundedBox>
      {mark ? (
        <mesh position={[0, 0, depth * 0.52 + 0.001]}>
          <planeGeometry args={[across * 0.72, along * 0.42]} />
          <meshBasicMaterial map={mark} transparent toneMapped={false} depthWrite={false} />
        </mesh>
      ) : null}
      <RoundedBox args={[across * 0.2, along * 0.16, 0.012]} radius={0.006} smoothness={3} position={[0, along * 0.52, 0.002]}>
        <meshStandardMaterial {...plate} />
      </RoundedBox>
      <mesh position={[0, along * 0.38, depth * 0.4]}>
        <boxGeometry args={[across * 0.28, 0.005, 0.003]} />
        <meshStandardMaterial color={shiftHex(gold, -36)} metalness={0.5} roughness={0.4} />
      </mesh>
      <group position={[0, 0, -0.04]}>
        <CurvedBlade width={across * 0.62} span={along * 0.46} arch={0.024} material={steelFinish} />
        {[-1, 1].map((leaf) => (
          <group key={leaf} position={[0, leaf * along * 0.28, 0.002]}>
            <CurvedBlade width={across * 0.58} span={along * 0.38} arch={0.022} material={steelFinish} />
          </group>
        ))}
        <mesh position={[0, 0, 0.01]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.008, 0.008, across * 0.74, 12]} />
          <meshStandardMaterial {...steelFinish} />
        </mesh>
      </group>
    </group>
  );
}

function CalvinKleinCaseback({ z }: { z: number }) {
  const [plate, setPlate] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    const size = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const cx = size / 2;
    const cy = size / 2;
    ctx.fillStyle = "#d5d5d5";
    ctx.fillRect(0, 0, size, size);
    for (let r = 12; r < 500; r += 1.4) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(90,90,90,${0.04 + ((Math.sin(r * 0.2) + 1) * 0.03)})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(88,88,88,0.78)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "500 78px Arial";
    ctx.fillText("Calvin Klein", cx, cy - 12);
    ctx.font = "400 28px Arial";
    ctx.fillText("XXXXXXX", cx, cy + 58);
    ctx.font = "400 26px Arial";
    ctx.fillText("ALL STAINLESS STEEL  WATER RESISTANT 3 BAR", cx, cy + 210);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.needsUpdate = true;
    setPlate(texture);
    return () => texture.dispose();
  }, []);
  const disc = CASE_SIDE.caseback;
  return (
    <group position={[0, 0, z]} rotation={[0, Math.PI, 0]}>
      <mesh>
        <circleGeometry args={[CASE_SIDE.backRim, 72]} />
        <meshStandardMaterial color="#c8c8c8" metalness={0.62} roughness={0.32} envMapIntensity={0.08} />
      </mesh>
      {plate ? (
        <mesh position={[0, 0, 0.002]}>
          <circleGeometry args={[disc, 96]} />
          <meshBasicMaterial map={plate} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}

/** Rose-gold leather CK. Upright modeled back; the uploaded crop is not pasted. */
function CalvinKleinLeatherCaseback({ z }: { z: number }) {
  const [plate, setPlate] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    const size = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const cx = size / 2;
    const cy = size / 2;
    ctx.fillStyle = "#ececec";
    ctx.beginPath();
    ctx.arc(cx, cy, 500, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(70,70,70,0.82)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "500 64px Arial";
    ctx.fillText("Calvin Klein", cx, cy - 8);
    ctx.font = "400 26px Arial";
    ctx.fillText("XXXXXXX", cx, cy + 52);
    ctx.font = "400 22px Arial";
    ctx.fillText("CE  UKCA", cx, cy + 92);
    const arcText = (text: string, radius: number, centerAngle: number, reverse = false) => {
      ctx.font = "400 28px Arial";
      const advances = [...text].map((character) => ctx.measureText(character).width);
      let cursor = -advances.reduce((sum, advance) => sum + advance, 0) / 2;
      for (let i = 0; i < text.length; i += 1) {
        const advance = advances[i];
        const angle = centerAngle + (cursor + advance / 2) / radius;
        ctx.save();
        ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
        ctx.rotate(angle + Math.PI / 2 + (reverse ? Math.PI : 0));
        ctx.fillText(text[i], 0, 0);
        ctx.restore();
        cursor += advance;
      }
    };
    arcText("ALL STAINLESS STEEL", 430, Math.PI * 0.78, true);
    arcText("WATER RESISTANT 3 BAR", 430, Math.PI * 0.22, true);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.needsUpdate = true;
    setPlate(texture);
    return () => texture.dispose();
  }, []);
  const disc = CASE_SIDE.backRim * 0.98;
  return (
    <group position={[0, 0, z]} rotation={[0, Math.PI, 0]}>
      <mesh>
        <circleGeometry args={[CASE_SIDE.backRim, 72]} />
        <meshStandardMaterial color="#d8d8d8" metalness={0.5} roughness={0.36} envMapIntensity={0.08} />
      </mesh>
      {plate ? (
        <mesh position={[0, 0, 0.002]}>
          <circleGeometry args={[disc, 96]} />
          <meshBasicMaterial map={plate} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}

function StrapJoin({
  metal,
  width,
  from,
  to,
  kind,
  cover,
  face,
  pushers = false,
  leather = null,
  innerLeather = null,
  integratedTwoTone = false,
  ckCasualDeployant = false,
  centerGold = "#c9a227",
  centerFold = false,
  modeledSquareChrono = false,
  modelSpecificLockFit = false,
  flutedDressFit = false,
  gapCenteredClasp = false,
  closureMetal = metal,
  caseMetal,
  meshDressLock = false,
}: {
  metal: string;
  width: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  kind: "mesh" | "links" | "buckle" | "butterfly" | "hook";
  cover?: THREE.Vector3[];
  face?: HTMLCanvasElement | null;
  pushers?: boolean;
  leather?: string | null;
  innerLeather?: string | null;
  integratedTwoTone?: boolean;
  ckCasualDeployant?: boolean;
  centerGold?: string;
  /** Oval bracelet. The lock is the small center fold, not a wide plate with side bars. */
  centerFold?: boolean;
  modeledSquareChrono?: boolean;
  modelSpecificLockFit?: boolean;
  flutedDressFit?: boolean;
  /** Seat the modeled clasp between terminal links, not at the bracelet bbox center. */
  gapCenteredClasp?: boolean;
  closureMetal?: string;
  caseMetal?: string;
  meshDressLock?: boolean;
}) {
  // Orient local +Z outward (-Z in watch space) and local +Y upright (+Y) with +1 determinant.
  const outwardTurn = useMemo(
    () => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)),
    [],
  );
  if (cover && cover.length > 0 && kind !== "buckle" && !leather) {
    const box = new THREE.Box3().setFromPoints(cover);
    box.expandByScalar(0.02);
    // cover contains every link on both bracelet arcs, so its bounding-box
    // center is the center of the watch. The clasp belongs across the lower
    // opening, exactly between the two terminal links.
    const center = flutedDressFit || gapCenteredClasp || integratedTwoTone
      ? from.clone().add(to).multiplyScalar(0.5)
      : box.getCenter(new THREE.Vector3());
    const along =
      kind === "mesh"
        ? to.clone().sub(from)
        : kind === "links" && cover.length >= 6
          ? cover[5].clone().sub(cover[2])
          : new THREE.Vector3(0, 1, 0);
    if (along.lengthSq() < 1e-6) along.set(0, 1, 0);
    if (along.y < 0) along.negate();
    along.normalize();
    const outward = center.clone().sub(new THREE.Vector3(0, 0, -0.55));
    outward.addScaledVector(along, -outward.dot(along));
    if (outward.lengthSq() < 1e-6) outward.set(0, 0, 1);
    outward.normalize();
    if (kind === "mesh") center.addScaledVector(outward, 0.008);
    else if (integratedTwoTone) center.addScaledVector(outward, 0.022);
    else if (gapCenteredClasp) center.addScaledVector(outward, 0.012);
    const xAxis = new THREE.Vector3().crossVectors(along, outward).normalize();
    const zAxis = new THREE.Vector3().crossVectors(xAxis, along).normalize();
    const turn =
      kind === "hook"
        ? outwardTurn
        : new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, along, zAxis));
    return (
      <group position={[center.x, center.y, center.z]} quaternion={turn}>
        {integratedTwoTone ? (
          <CalvinKleinClosure width={width} metal={closureMetal} gold={metal} steel={closureMetal} />
        ) : ckCasualDeployant ? (
          <CalvinKleinSteelDeployant width={width} steel={closureMetal} gold={centerGold} />
        ) : (
          <ClaspShape
            kind={kind}
            width={width}
            metal={metal}
            face={face}
            pushers={pushers}
            leather={leather}
            innerLeather={innerLeather}
            opening={from.distanceTo(to)}
            modeledSquareChrono={modeledSquareChrono}
            modelSpecificLockFit={modelSpecificLockFit}
            flutedDressFit={flutedDressFit}
            centerFold={centerFold}
            caseMetal={caseMetal}
            meshDressLock={meshDressLock}
          />
        )}
      </group>
    );
  }
  const mid = from.clone().add(to).multiplyScalar(0.5);
  return (
    <group position={[mid.x, mid.y, mid.z]} quaternion={outwardTurn}>
      <ClaspShape
        kind={kind}
        width={width}
        metal={metal}
        face={face}
        pushers={pushers}
        leather={leather}
        innerLeather={innerLeather}
        opening={from.distanceTo(to)}
        modeledSquareChrono={modeledSquareChrono}
        modelSpecificLockFit={modelSpecificLockFit}
        caseMetal={caseMetal}
        meshDressLock={meshDressLock}
        flutedDressFit={flutedDressFit}
        centerFold={centerFold}
      />
    </group>
  );
}

function rowLayout(width: number, build: BraceletBuild) {
  if (build.columns === 5) {
    const gap = width * 0.012;
    const center = width * 0.22;
    const side = width * 0.18;
    const outer = Math.max(0.04, (width - center - side * 2 - gap * 4) / 2);
    const sideAt = center / 2 + gap + side / 2;
    const outerAt = sideAt + side / 2 + gap + outer / 2;
    return [
      { offset: -outerAt, across: outer, brushed: false },
      { offset: -sideAt, across: side, brushed: false },
      { offset: 0, across: center, brushed: false },
      { offset: sideAt, across: side, brushed: false },
      { offset: outerAt, across: outer, brushed: false },
    ];
  }
  if (build.columns === 3) {
    const gap = width * 0.012;
    let center = width * build.centerFrac;
    let outer = (width - center - gap * 2) / 2;
    if (outer < width * 0.08) {
      outer = width * 0.1;
      center = width - outer * 2 - gap * 2;
    }
    const step = center / 2 + outer / 2 + gap;
    return [
      { offset: -step, across: outer, brushed: false },
      { offset: 0, across: center * 0.96, brushed: true },
      { offset: step, across: outer, brushed: false },
    ];
  }
  return [{ offset: 0, across: width * 0.94, brushed: false }];
}

function LinkBracelet({
  dir,
  mouth,
  width,
  metal,
  center,
  build,
  clasp,
  hasClaspFace,
  lugStyle = "tapered",
  hugCase = false,
  flatCase = false,
  smoothBezel = false,
}: {
  dir: 1 | -1;
  mouth: { rx: number; ry: number };
  width: number;
  metal: string;
  center: string;
  build: BraceletBuild;
  clasp: ClaspKind;
  hasClaspFace: boolean;
  lugStyle?: LugStyle;
  hugCase?: boolean;
  flatCase?: boolean;
  smoothBezel?: boolean;
}) {
  const ceramic = ceramicCenter(center, metal);
  const twoTone = !ceramic && warmMetal(center) && !warmMetal(metal);
  const fitted = !hugCase && lugStyle === "integrated" && build.columns === 3 && !ceramic && !twoTone && !warmMetal(center) && !warmMetal(metal);
  const flushJoin = lugStyle === "tapered" && !flatCase;
  const flutedSteel = !smoothBezel && flushJoin && build.columns === 3 && !ceramic && !twoTone && !warmMetal(metal) && !hugCase && !flatCase;
  // The wrist curve turns past about 0.84. Starting the chain at CASE_R + 0.12
  // puts the first links on that bend, so a slot opens above the end piece.
  const endOuter = flushJoin ? (build.columns === 5 ? BAND_MEET.y : 0.78) : 0;
  const links = useMemo(
    () => buildLinkChain(dir, mouth, width, build, clasp, hasClaspFace, ceramic, twoTone, endOuter, hugCase, lugStyle === "integrated", flatCase, fitted, smoothBezel, flutedSteel),
    [dir, mouth.rx, mouth.ry, width, build, clasp, hasClaspFace, ceramic, twoTone, endOuter, hugCase, lugStyle, flatCase, fitted, smoothBezel, flutedSteel],
  );
  return (
    <group>
      {flushJoin && build.columns !== 5 ? (
        <CurvedEndRow
          dir={dir}
          width={width}
          metal={metal}
          center={center}
          columns={build.columns}
          centerFrac={build.centerFrac}
          ceramic={ceramic}
          recessed={smoothBezel}
          flatTop={flutedSteel}
        />
      ) : null}
      {ceramic && links.length >= 3 ? (
        <CeramicEndBridge
          dir={dir}
          width={width}
          metal={metal}
        />
      ) : null}
      {fitted && links.length >= 6 ? (
        <FittedJoint
          metal={metal}
          next={links[3]}
          thick={links[0].thick}
          parts={links.slice(0, 3).map((link) => ({ offset: link.offset, across: link.across }))}
        />
      ) : null}
      {links.map((link, index) => {
        if (fitted && index < 3) return null;
        const isCenter = Math.abs(link.offset) < 0.001;
        const president = build.columns === 3 && !ceramic && !twoTone;
        const jubilee = build.columns === 5 && !twoTone;
        const toneRails = twoTone && build.columns === 5;
        const pill = twoTone && build.columns === 3;
        const brushedOuter = president && center.toLowerCase() !== metal.toLowerCase();
        const satin = president ? !isCenter && brushedOuter : jubilee ? Math.abs(link.offset) > width * 0.22 : false;
        const tone = fitted ? metal : president ? metal : link.brushed ? center : metal;
        const domed = hugCase && !ceramic;
        if (ceramic && isCenter) {
          const barH = Math.max(0.028, link.along * 0.11);
          const gapH = Math.max(0.008, link.along * 0.024);
          const tileH = Math.max(0.08, link.along - barH * 2 - gapH * 2);
          const barY = (link.along - barH) / 2;
          return (
            <group
              key={index}
              position={[link.x, link.y, link.z]}
              quaternion={new THREE.Quaternion(link.qx, link.qy, link.qz, link.qw)}
            >
              <RoundedBox
                args={[link.across, tileH, link.thick + 0.006]}
                radius={0.008}
                smoothness={3}
                position={[0, 0, 0]}
              >
                <meshStandardMaterial
                  color={center}
                  metalness={0.14}
                  roughness={0.1}
                  envMapIntensity={0.55}
                />
              </RoundedBox>
              <RoundedBox args={[width * 0.996, barH, link.thick]} radius={0.004} smoothness={2} position={[0, barY, 0]}>
                <meshStandardMaterial color={metal} metalness={0.94} roughness={0.06} envMapIntensity={0.7} />
              </RoundedBox>
              <RoundedBox args={[width * 0.996, barH, link.thick]} radius={0.004} smoothness={2} position={[0, -barY, 0]}>
                <meshStandardMaterial color={metal} metalness={0.94} roughness={0.06} envMapIntensity={0.7} />
              </RoundedBox>
              <mesh position={[0, 0, 0]}>
                <boxGeometry args={[width * 0.95, link.along * 0.92, link.thick * 0.45]} />
                <meshStandardMaterial color="#2a2c30" metalness={0.7} roughness={0.35} />
              </mesh>
            </group>
          );
        }
        return (
          <group
            key={index}
            position={[link.x, link.y, link.z]}
            quaternion={new THREE.Quaternion(link.qx, link.qy, link.qz, link.qw)}
          >
            <RoundedBox
              args={[link.across, link.along, jubilee ? link.thick * 1.15 : link.thick]}
              radius={flatCase ? 0.003 : domed ? Math.min(0.02, link.across * 0.2) : jubilee ? Math.min(0.016, link.across * 0.28) : 0.004}
              smoothness={jubilee ? 3 : 2}
              position={[link.offset, 0, 0]}
            >
              <meshStandardMaterial
                color={jubilee ? shiftHex(tone, satin ? -22 : -8) : tone}
                // Keep the sampled source colour visible in the base material. High
                // metalness plus a strong environment reflection was washing sampled
                // gold/rose/blue tones toward grey in the generated bracelet.
                metalness={jubilee ? (satin ? 0.56 : 0.68) : toneRails ? 0.72 : president ? (brushedOuter && !isCenter ? 0.58 : 0.68) : pill ? 0.64 : satin ? 0.38 : ceramic && isCenter ? 0.18 : ceramic ? 0.82 : 0.64}
                roughness={jubilee ? (satin ? 0.44 : 0.28) : toneRails ? 0.24 : president ? (brushedOuter && !isCenter ? 0.44 : 0.28) : pill ? 0.28 : satin ? 0.58 : ceramic && isCenter ? 0.14 : ceramic ? 0.14 : 0.28}
                envMapIntensity={jubilee ? 0.22 : toneRails ? 0.24 : pill ? 0.22 : ceramic && isCenter ? 0.42 : ceramic ? 0.5 : 0.12}
              />
            </RoundedBox>
          </group>
        );
      })}
    </group>
  );
}

function fittedJointGeometry(innerPts: THREE.Vector3[], outerPts: THREE.Vector3[]) {
  const steps = innerPts.length - 1;
  const lift = new THREE.Vector3(0, 0, 0.028);
  const positions: number[] = [];
  const push = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  const front = (point: THREE.Vector3) => point.clone().add(lift);
  for (let i = 0; i < steps; i++) {
    const a = innerPts[i];
    const b = outerPts[i];
    const c = outerPts[i + 1];
    const d = innerPts[i + 1];
    const af = front(a);
    const bf = front(b);
    const cf = front(c);
    const df = front(d);
    push(af, df, cf);
    push(af, cf, bf);
    push(a, b, c);
    push(a, c, d);
    push(bf, b, c);
    push(bf, c, cf);
    push(af, df, d);
    push(af, d, a);
  }
  const a0 = innerPts[0];
  const b0 = outerPts[0];
  push(front(a0), a0, b0);
  push(front(a0), b0, front(b0));
  const dn = innerPts[steps];
  const cn = outerPts[steps];
  push(front(dn), front(cn), cn);
  push(front(dn), cn, dn);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function FittedJoint({
  metal,
  next,
  thick,
  parts,
}: {
  metal: string;
  next: { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number; along: number };
  thick: number;
  parts: { offset: number; across: number }[];
}) {
  const geos = useMemo(() => {
    const turn = new THREE.Quaternion(next.qx, next.qy, next.qz, next.qw);
    const tangent = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(turn);
    const center = new THREE.Vector3(next.x, next.y, next.z);
    const seam = center.clone().addScaledVector(tangent, -(next.along / 2 - 0.04));
    const ySign = center.y >= 0 ? 1 : -1;
    const rim = CASE_R - 0.02;
    const yAt = (x: number) => ySign * Math.sqrt(Math.max(0.05, rim * rim - x * x));
    const flare = 0.06;
    const steps = 8;
    return parts.map((part) => {
      const half = part.across / 2;
      const x0 = part.offset - half;
      const x1 = part.offset + half;
      let i0 = x0;
      let i1 = x1;
      if (part.offset < -0.02) i0 -= flare;
      else if (part.offset > 0.02) i1 += flare;
      const inner: THREE.Vector3[] = [];
      const outer: THREE.Vector3[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const ix = i0 + (i1 - i0) * t;
        const ox = x0 + (x1 - x0) * t;
        const edge = new THREE.Vector3().addScaledVector(side, ix);
        inner.push(new THREE.Vector3(edge.x, yAt(edge.x), 0.032));
        outer.push(seam.clone().addScaledVector(side, ox));
      }
      return fittedJointGeometry(inner, outer);
    });
  }, [next, thick, parts]);
  useEffect(() => () => geos.forEach((geo) => geo.dispose()), [geos]);
  return (
    <group>
      {geos.map((geo, index) => (
        <mesh key={index} geometry={geo}>
          <meshStandardMaterial color={metal} metalness={0.78} roughness={0.32} envMapIntensity={0.2} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

function ceramicEndBridgeGeometry(halfW: number, outerY: number, caseR: number, tuck: number, z0: number) {
  const rim = caseR - tuck;
  const yAt = (x: number) => Math.sqrt(Math.max(0.04, rim * rim - x * x));
  const steps = 16;
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, outerY);
  shape.lineTo(halfW, outerY);
  for (let i = 0; i <= steps; i++) {
    const x = halfW - (halfW * 2 * i) / steps;
    shape.lineTo(x, yAt(x));
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.056, bevelEnabled: false });
  geo.translate(0, 0, z0);
  geo.computeVertexNormals();
  return geo;
}

function CeramicEndBridge({
  dir,
  width,
  metal,
}: {
  dir: 1 | -1;
  width: number;
  metal: string;
}) {
  const geo = useMemo(
    () => ceramicEndBridgeGeometry(width * 0.504, CASE_R + 0.025, CASE_R, 0.025, -0.088),
    [width],
  );
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <group rotation={[0, 0, dir === 1 ? 0 : Math.PI]}>
      <mesh geometry={geo} renderOrder={1}>
        <meshStandardMaterial
          color={metal}
          metalness={0.94}
          roughness={0.06}
          envMapIntensity={0.7}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

function ceramicMeetGeometry(x0: number, x1: number, height: number, caseR: number, tuck: number, z0: number) {
  const rim = caseR - tuck;
  const yAt = (x: number) => Math.sqrt(Math.max(0.04, rim * rim - x * x));
  height += caseR - 0.02 - rim;
  const steps = 12;
  const shape = new THREE.Shape();
  shape.moveTo(x0, yAt(x0) + height);
  for (let i = 1; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    shape.lineTo(x, yAt(x) + height);
  }
  for (let i = 0; i <= steps; i++) {
    const x = x1 + ((x0 - x1) * i) / steps;
    shape.lineTo(x, yAt(x));
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
  geo.translate(0, 0, z0);
  geo.computeVertexNormals();
  return geo;
}

function CeramicMeet({
  dir,
  width,
  metal,
  center,
  centerFrac,
  along,
  even = false,
}: {
  dir: 1 | -1;
  width: number;
  metal: string;
  center: string;
  centerFrac: number;
  along: number;
  even?: boolean;
}) {
  const parts = useMemo(() => {
    const gap = width * 0.012;
    let centerW = width * centerFrac;
    let outerW = (width - centerW - gap * 2) / 2;
    if (outerW < width * 0.1) {
      outerW = width * 0.12;
      centerW = width - outerW * 2 - gap * 2;
    }
    const step = centerW / 2 + outerW / 2 + gap;
    const spans: [number, number, string, boolean][] = [
      [-step - outerW / 2, -step + outerW / 2, metal, false],
      [-centerW / 2, centerW / 2, center, true],
      [step - outerW / 2, step + outerW / 2, metal, false],
    ];
    return spans.map(([x0, x1, color, ceramic]) => ({
      geo: ceramicMeetGeometry(x0, x1, along + (even ? 0.04 : 0), CASE_R, even ? 0.045 : ceramic ? 0.07 : 0.02, even ? 0.0 : ceramic ? 0.03 : -0.004),
      color: even ? metal : color,
      ceramic,
    }));
  }, [width, centerFrac, along, metal, center, even]);
  useEffect(() => () => parts.forEach((part) => part.geo.dispose()), [parts]);
  return (
    <group rotation={[0, 0, dir === 1 ? 0 : Math.PI]}>
      {parts.map((part, index) => (
        <mesh key={index} geometry={part.geo} renderOrder={part.ceramic ? 2 : 1}>
          <meshStandardMaterial
            color={part.color}
            metalness={part.ceramic ? 0.18 : 0.94}
            roughness={part.ceramic ? 0.14 : 0.06}
            envMapIntensity={part.ceramic ? 0.42 : 0.7}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

function endSegmentGeometry(x0: number, x1: number, height: number, caseR: number, rimPad = 0.014, zShift = -0.12, depth = 0.058) {
  const shape = new THREE.Shape();
  const rim = caseR + rimPad;
  const yAt = (x: number) => Math.sqrt(Math.max(0.04, rim * rim - x * x)) - 0.002;
  const steps = 8;
  shape.moveTo(x0, yAt(x0) + height);
  for (let i = 1; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    shape.lineTo(x, yAt(x) + height);
  }
  for (let i = 0; i <= steps; i++) {
    const x = x1 + ((x0 - x1) * i) / steps;
    shape.lineTo(x, yAt(x));
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 1,
  });
  geo.translate(0, 0, zShift);
  geo.computeVertexNormals();
  return geo;
}

function flatEndSegmentGeometry(x0: number, x1: number, outerY: number, caseR: number, rimPad = -0.025, zShift = -0.112, depth = 0.092) {
  const shape = new THREE.Shape();
  const rim = caseR + rimPad;
  const yAt = (x: number) => Math.sqrt(Math.max(0.04, rim * rim - x * x));
  const steps = 12;
  shape.moveTo(x0, outerY);
  shape.lineTo(x1, outerY);
  for (let i = 0; i <= steps; i++) {
    const x = x1 + ((x0 - x1) * i) / steps;
    shape.lineTo(x, yAt(x));
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 1,
  });
  geo.translate(0, 0, zShift);
  geo.computeVertexNormals();
  return geo;
}

function CurvedEndRow({
  dir,
  width,
  metal,
  center,
  columns,
  centerFrac,
  ceramic,
  recessed = false,
  flatTop = false,
}: {
  dir: 1 | -1;
  width: number;
  metal: string;
  center: string;
  columns: 1 | 3 | 5;
  centerFrac: number;
  ceramic: boolean;
  recessed?: boolean;
  flatTop?: boolean;
}) {
  const parts = useMemo(() => {
    const height = columns === 5 ? 0.178 : recessed ? 0.125 : 0.14;
    const seated = columns === 3;
    const endZ = seated ? (recessed ? -0.104 : -0.06) : -0.12;
    const endDepth = seated ? (recessed ? 0.068 : 0.1) : 0.058;
    if (columns !== 3) {
      return [{ geo: endSegmentGeometry(-width * 0.5, width * 0.5, height, CASE_R, columns === 5 ? -0.02 : 0.014, -0.12), satin: true, color: metal, ceramic: false }];
    }
    const gap = width * 0.012;
    const spanScale = flatTop ? 0.99 : 1.06;
    let centerW = width * Math.min(0.5, Math.max(0.36, centerFrac));
    let outerW = (width * spanScale - centerW - gap * 2) / 2;
    if (outerW < width * 0.16) {
      outerW = width * 0.26;
      centerW = width * spanScale - outerW * 2 - gap * 2;
    }
    const goldCenter = !ceramic && warmMetal(center) && !warmMetal(metal);
    const brushedOuter = !ceramic && !goldCenter && center.toLowerCase() !== metal.toLowerCase();
    const span = outerW * 2 + centerW + gap * 2;
    const left = -span / 2;
    const c0 = left + outerW + gap;
    const c1 = c0 + centerW;
    const right = c1 + gap;
    if (flatTop) {
      const outerY = CASE_R + 0.105;
      return [
        { geo: flatEndSegmentGeometry(left, left + outerW, outerY, CASE_R, -0.025, -0.205, 0.185), satin: brushedOuter, color: metal, ceramic: false },
        { geo: flatEndSegmentGeometry(c0, c1, outerY, CASE_R, -0.025, -0.205, 0.185), satin: false, color: metal, ceramic: false },
        { geo: flatEndSegmentGeometry(right, right + outerW, outerY, CASE_R, -0.025, -0.205, 0.185), satin: brushedOuter, color: metal, ceramic: false },
      ];
    }
    return [
      { geo: endSegmentGeometry(left, left + outerW, height, CASE_R, 0.01, endZ, endDepth), satin: brushedOuter, color: metal, ceramic: false },
      { geo: endSegmentGeometry(c0, c1, height, CASE_R, 0.01, endZ, endDepth), satin: false, color: ceramic || goldCenter ? center : metal, ceramic },
      { geo: endSegmentGeometry(right, right + outerW, height, CASE_R, 0.01, endZ, endDepth), satin: brushedOuter, color: metal, ceramic: false },
    ];
  }, [width, columns, centerFrac, ceramic, metal, center, recessed, flatTop]);
  useEffect(() => () => parts.forEach((part) => part.geo.dispose()), [parts]);
  return (
    <group rotation={[0, 0, dir === 1 ? 0 : Math.PI]}>
      {parts.map((part, index) => {
        const president = columns === 3 && !ceramic;
        return (
          <mesh key={index} geometry={part.geo}>
            <meshStandardMaterial
              color={part.color}
              metalness={president ? (part.satin ? 0.68 : 0.86) : part.satin ? 0.52 : part.ceramic ? 0.06 : 0.48}
              roughness={president ? (part.satin ? 0.42 : 0.16) : part.satin ? 0.5 : part.ceramic ? 0.14 : 0.26}
              envMapIntensity={0.08}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function braceletCurve(dir: 1 | -1, ry: number, columns: number, hugEdge = false, rails = false) {
  if (columns === 5 && !rails) return linkCurve(dir, ry, 0.06, BAND_MEET.reach, BAND_MEET.z, hugEdge);
  return linkCurve(dir, ry, 0, 0, -0.05, hugEdge);
}

function linkCover(dir: 1 | -1, ry: number, columns = 0, hugEdge = false, rails = false) {
  const curve = braceletCurve(dir, ry, columns, hugEdge, rails);
  const half = 0.28;
  const points: THREE.Vector3[] = [];
  for (const t of [0.95, 0.99]) {
    const point = curve.getPointAt(t);
    points.push(point.clone().setX(-half), point, point.clone().setX(half));
  }
  return points;
}

function linkCurve(dir: 1 | -1, ry: number, tuck = 0, reach = 0, z0 = -0.05, hugEdge = false) {
  return wristCurve(ry, dir, tuck, reach, z0, hugEdge);
}

function buildLinkChain(
  dir: 1 | -1,
  mouth: { rx: number; ry: number },
  width: number,
  build: BraceletBuild,
  clasp: ClaspKind,
  hasClaspFace: boolean,
  ceramic = false,
  twoTone = false,
  endOuter = 0,
  hugCase = false,
  integrated = false,
  flatCase = false,
  fitted = false,
  smoothBezel = false,
  flutedSteel = false,
) {
  let ovalTuck = 0;
  if (hugCase) {
    const clip = ovalClip(mouth.rx, mouth.ry, width);
    const alongGuess = 0.15;
    const center = clip - OVAL_MEET + alongGuess / 2;
    const raw = Math.max(0.75, mouth.ry * 1.01);
    ovalTuck = Math.max(0, raw - center);
  }
  const curve = linkCurve(
    dir,
    mouth.ry,
    hugCase ? ovalTuck : endOuter > 0 && build.columns === 5 && !twoTone ? 0.06 : 0,
    build.columns === 5 && !twoTone ? BAND_MEET.reach : 0,
    build.columns === 5 && !twoTone ? BAND_MEET.z : -0.05,
    flatCase,
  );
  const total = curve.getLength();
  const claspTrim =
    clasp === "deployant"
      ? CLASP_CLEARANCE.deployant
      : clasp === "safety"
        ? CLASP_CLEARANCE.mesh
        : clasp === "hook"
          ? CLASP_CLEARANCE.hook
          : clasp === "butterfly"
            ? hasClaspFace
              ? (flutedSteel ? 0.258 : CLASP_CLEARANCE.butterfly)
              : CLASP_MEET.plain
            : CLASP_CLEARANCE.tang;
  const maxDistance = Math.max(0.4, total - claspTrim);
  const jubileeRow = build.columns === 5 && !twoTone;
  const toneRails = build.columns === 5 && twoTone;
  const toneThree = twoTone && build.columns === 3;
  const fallback = build.columns === 5 ? 0.05 : build.columns === 3 ? 0.11 : 0.046;
  let along = jubileeRow
    ? Math.min(0.22, Math.max(0.13, width * (build.pitch ?? 0.2)))
    : toneRails
      ? Math.max(TONE_ROW.along, Math.min(0.34, width * (build.pitch ?? 0.4)))
      : toneThree
        ? integrated && (build.pitch ?? 1) <= 0.22
          ? 0.18
          : Math.min(0.26, Math.max(0.2, width * 0.32))
        : ceramic && build.columns === 3
          ? Math.min(0.38, Math.max(0.28, width * 0.46))
          : hugCase && build.columns === 3
            ? Math.min(0.18, Math.max(0.13, width * 0.25))
            : build.pitch
              ? Math.min(fitted ? 0.28 : build.columns === 3 && !ceramic ? 0.2 : 0.16, Math.max(fitted ? 0.22 : build.columns === 3 && !ceramic ? 0.15 : 0.03, width * build.pitch * 0.86))
              : fallback;
  let thick = toneRails ? 0.02 : build.columns === 5 ? 0.046 : build.columns === 3 ? (ceramic ? 0.038 : hugCase ? 0.048 : twoTone && integrated ? 0.034 : twoTone ? 0.018 : 0.036) : 0.026;
  if (flatCase) {
    along = SQUARE_BAND.along;
    thick = SQUARE_BAND.thick;
  }
  const links: { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number; across: number; along: number; thick: number; offset: number; brushed: boolean }[] = [];
  const push = (distance: number, across: number, length: number, offset: number, brushed: boolean, linkThick = thick) => {
    const t = Math.min(0.985, Math.max(0.01, distance / total));
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3(1, 0, 0).addScaledVector(tangent, -tangent.x);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    let normal = new THREE.Vector3().crossVectors(side, tangent).normalize();
    if (normal.z < 0) {
      normal.negate();
      side.negate();
    }
    const basis = new THREE.Matrix4().makeBasis(side, tangent, normal);
    const turn = new THREE.Quaternion().setFromRotationMatrix(basis);
    links.push({
      x: point.x,
      y: point.y,
      z: point.z,
      qx: turn.x,
      qy: turn.y,
      qz: turn.z,
      qw: turn.w,
      across,
      along: length,
      thick: linkThick,
      offset,
      brushed,
    });
  };
  const twoToneHood = twoTone && integrated && build.columns === 3 && !flatCase;
  const ovalBridge = hugCase && build.columns === 3 && !flatCase;
  const ovalClipY = ovalBridge ? ovalClip(mouth.rx, mouth.ry, width) : 0;
  const pitch = flatCase
    ? along * 1.04
    : jubileeRow
      ? along * 1.04
      : toneRails
        ? along * 1.06
        : along * (ceramic ? 1.035 : ovalBridge ? 1.05 : fitted ? 0.97 : toneRails ? 1.02 : twoTone && build.columns === 3 ? (integrated && (build.pitch ?? 1) <= 0.22 ? 1.03 : 1.045) : build.columns === 3 && !ceramic ? 1.04 : build.pitch && build.pitch > 0.12 ? 1.02 : 1.0);
  const startY = flutedSteel ? CASE_R + 0.105 + along * 0.82 : endOuter > 0 ? endOuter : ovalBridge ? ovalClipY + along * 0.65 : hugCase ? 0 : twoToneHood ? CASE_R + along * 0.88 : ceramic ? CASE_R + along * 0.9 : mouth.ry * (twoTone && build.columns === 5 ? 0.9 : twoTone && build.columns === 3 ? 1.0 : 1.08);
  let outerAt = flatCase ? along * 0.5 : 0;
  const length = curve.getLength();
  if (!flatCase) {
    const steps = ceramic || twoToneHood || ovalBridge || flutedSteel ? 240 : 60;
    for (let step = 0; step <= steps; step++) {
      const distance = (length * step) / steps;
      const t = Math.min(0.98, Math.max(0.001, distance / length));
      const point = curve.getPointAt(t);
      if (ceramic || twoToneHood || ovalBridge || flutedSteel) {
        const tangent = curve.getTangentAt(t).normalize();
        const innerY = Math.abs(point.y - tangent.y * (along * 0.5));
        if (innerY >= startY) {
          outerAt = distance;
          break;
        }
      } else if (Math.abs(point.y) >= startY) {
        outerAt = distance;
        break;
      }
    }
  }
  let index = 0;
  while ((flutedSteel ? outerAt + along * 0.52 < maxDistance : outerAt < maxDistance) && index < 120) {
    if (build.columns === 5) {
      const gap = width * 0.011;
      if (twoTone) {
        // Steel, rose, wide steel, rose, steel. The rose links sit halfway between the steel links.
        const centerCol = width * 0.34;
        const sideCol = width * TONE_ROW.rail;
        const outerCol = Math.max(0.04, (width - centerCol - sideCol * 2 - gap * 4) / 2);
        const sideAt = centerCol / 2 + gap + sideCol / 2;
        const outerAtX = sideAt + sideCol / 2 + gap + outerCol / 2;
        const roseAt = outerAt + pitch * TONE_ROW.stagger;
        push(outerAt, outerCol, along, -outerAtX, false);
        if (roseAt < maxDistance) push(roseAt, sideCol, along, -sideAt, true);
        push(outerAt, centerCol, along, 0, false);
        if (roseAt < maxDistance) push(roseAt, sideCol, along, sideAt, true);
        push(outerAt, outerCol, along, outerAtX, false);
      } else {
        // Five links in one row: brushed outer bars, three narrower polished centers.
        const centerCol = width * 0.16;
        const sideCol = width * 0.15;
        const outerCol = Math.max(0.05, (width - centerCol - sideCol * 2 - gap * 4) / 2);
        const sideAt = centerCol / 2 + gap + sideCol / 2;
        const outerAtX = sideAt + sideCol / 2 + gap + outerCol / 2;
        push(outerAt, outerCol, along, -outerAtX, false);
        push(outerAt, sideCol, along, -sideAt, false);
        push(outerAt, centerCol, along, 0, false);
        push(outerAt, sideCol, along, sideAt, false);
        push(outerAt, outerCol, along, outerAtX, false);
      }
    } else if (build.columns === 3) {
      const gap = width * (ceramic ? 0.014 : twoTone ? 0.008 : 0.01);
      let center = ceramic ? width * 0.72 : width * (twoTone ? Math.max(build.centerFrac, 0.38) : build.centerFrac);
      let outer = (width - center - gap * 2) / 2;
      if (ceramic) {
        outer = width * 0.125;
        center = width - outer * 2 - gap * 2;
      } else if (outer < width * 0.1) {
        outer = width * 0.12;
        center = width - outer * 2 - gap * 2;
      }
      const step = center / 2 + outer / 2 + gap;
      push(outerAt, outer, along, -step, false);
      push(outerAt, center, twoTone && !twoToneHood ? along * 0.86 : along, 0, true, thick);
      push(outerAt, outer, along, step, false);
    } else {
      push(outerAt, width * 0.86, along, 0, true);
    }
    outerAt += pitch;
    index += 1;
  }
  if ((ceramic || twoToneHood || ovalBridge || flutedSteel) && build.columns === 3 && !flatCase && links.length >= 3) {
    const gap = width * (ceramic ? 0.014 : twoToneHood ? 0.008 : 0.01);
    let center = ceramic ? width * 0.72 : width * (twoToneHood ? Math.max(build.centerFrac, 0.42) : build.centerFrac);
    let outer = ceramic ? width * 0.125 : (width - center - gap * 2) / 2;
    if (!ceramic && outer < width * 0.1) {
      outer = width * 0.12;
      center = width - outer * 2 - gap * 2;
    } else if (ceramic) {
      center = width - outer * 2 - gap * 2;
    }
    const step = center / 2 + outer / 2 + gap;
    const first = links[0];
    const q1 = new THREE.Quaternion(first.qx, first.qy, first.qz, first.qw);
    const t1 = new THREE.Vector3(0, 1, 0).applyQuaternion(q1).normalize();
    const b1 = new THREE.Vector3(first.x, first.y, first.z).addScaledVector(t1, -(first.along * 0.5 + along * 0.032));
    const b0 = ovalBridge
      ? new THREE.Vector3(0, dir * (ovalClipY - 0.045), -0.028)
      : twoToneHood
        ? new THREE.Vector3(0, dir * (CASE_R - 0.015), -0.048)
        : flutedSteel
          ? new THREE.Vector3(0, dir * (CASE_R + 0.075), -0.056)
          : new THREE.Vector3(0, dir * (CASE_R - 0.014), -0.044);
    const v = b1.clone().sub(b0);
    const span = Math.max(along * 0.7, v.length());
    const tangent0 = v.normalize();
    const side0 = new THREE.Vector3(1, 0, 0).addScaledVector(tangent0, -tangent0.x);
    if (side0.lengthSq() < 1e-6) side0.set(1, 0, 0);
    side0.normalize();
    const normal0 = new THREE.Vector3().crossVectors(side0, tangent0).normalize();
    if (normal0.z < 0) {
      normal0.negate();
      side0.negate();
    }
    const turn0 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side0, tangent0, normal0));
    const mid0 = b0.clone().add(b1).multiplyScalar(0.5);
    const centerSpan = ovalBridge ? span * 1.12 : span;
    links.unshift(
      { x: mid0.x, y: mid0.y, z: mid0.z, qx: turn0.x, qy: turn0.y, qz: turn0.z, qw: turn0.w, across: outer, along: span, thick, offset: -step, brushed: false },
      { x: mid0.x, y: mid0.y, z: mid0.z, qx: turn0.x, qy: turn0.y, qz: turn0.z, qw: turn0.w, across: center, along: centerSpan, thick, offset: 0, brushed: true },
      { x: mid0.x, y: mid0.y, z: mid0.z, qx: turn0.x, qy: turn0.y, qz: turn0.z, qw: turn0.w, across: outer, along: span, thick, offset: step, brushed: false },
    );
  }
  if (hugCase && !ovalBridge && links.length > 0) {
    const cols = Math.min(links.length, build.columns === 5 ? 5 : build.columns === 3 ? 3 : 1);
    const clip = ovalClip(mouth.rx, mouth.ry, width);
    for (let i = 0; i < cols; i++) {
      const link = links[i];
      const sign = Math.sign(link.y || dir);
      const along = Math.max(link.along, 0.15);
      const innerEdge = clip - OVAL_MEET;
      link.along = along;
      link.y = sign * (innerEdge + along / 2);
      link.z = -0.04;
      const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, sign, 0), new THREE.Vector3(0, 0, 1));
      const turn = new THREE.Quaternion().setFromRotationMatrix(basis);
      link.qx = turn.x;
      link.qy = turn.y;
      link.qz = turn.z;
      link.qw = turn.w;
    }
  }
  // The first row is the end link. Pull it onto the case and lengthen it so the band meets the rim.
  if (build.columns === 5 && !twoTone && links.length >= 5) {
    const caseR = 0.745;
    const along = BAND_MEET.endAlong;
    const openFace = endOuter === 0;
    for (let i = 0; i < 5; i++) {
      const link = links[i];
      if (twoTone && link.brushed) continue;
      if (openFace) {
        // No lug horn covers this joint. Seat the end link on the case face, or it floats above the bezel.
        const sign = dir;
        const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, sign, 0), new THREE.Vector3(0, 0, 1));
        const turn = new THREE.Quaternion().setFromRotationMatrix(basis);
        link.qx = turn.x;
        link.qy = turn.y;
        link.qz = turn.z;
        link.qw = turn.w;
        link.y = sign * (caseR - FACE_JOIN.tuck + along / 2);
        link.z = FACE_JOIN.z;
        link.along = along;
        continue;
      }
      const turn = new THREE.Quaternion(link.qx, link.qy, link.qz, link.qw);
      const tangent = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
      if (Math.abs(tangent.y) < 0.2) continue;
      const sign = Math.sign(link.y || 1);
      const wantY = sign * (caseR - BAND_MEET.seat + along / 2);
      const delta = Math.max(-0.2, Math.min(0.2, (wantY - link.y) / tangent.y));
      link.x += tangent.x * delta;
      link.y += tangent.y * delta;
      link.z += tangent.z * delta;
      // Bring the end links up under the bezel so the joint is closed from the front and the back.
      link.z += 0.06;
      link.along = along;
    }
    // The lengthened end row has to reach the next row. A short row leaves the slot above the lugs.
    if (links.length >= 10) {
      const endEdge = Math.abs(links[0].y) + links[0].along / 2;
      const nextEdge = Math.abs(links[5].y) - links[5].along / 2;
      const slot = nextEdge - endEdge;
      if (slot > 0.008) {
        const sign = Math.sign(links[0].y || dir);
        for (let i = 0; i < 5; i++) {
          links[i].along += slot;
          links[i].y += sign * (slot / 2);
        }
      }
    }
  }
  // Integrated bracelet: the end link is the lug. Seat it on the case rim and flare it to the chord in the photo.
  if (integrated && !ceramic && !twoToneHood && !ovalBridge && !fitted && build.columns === 3 && links.length >= 3) {
    const caseR = 0.745;
    const along = 0.18;
    for (let i = 0; i < 3; i++) {
      const link = links[i];
      const turn = new THREE.Quaternion(link.qx, link.qy, link.qz, link.qw);
      const tangent = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
      if (Math.abs(tangent.y) < 0.2) continue;
      const sign = Math.sign(link.y || 1);
      const rowAlong = ceramic ? link.along : along;
      const wantY = sign * (caseR - (ceramic ? 0.01 : 0.02) + rowAlong / 2);
      const delta = Math.max(-0.28, Math.min(0.28, (wantY - link.y) / tangent.y));
      link.x += tangent.x * delta;
      link.y += tangent.y * delta;
      link.z += tangent.z * delta;
      // The band curve sits behind the case. Bring the end link forward so it covers the rim instead of leaving a ring.
      link.z += ceramic ? 0.04 : 0.07;
      if (!ceramic) {
        link.along = along;
        link.across *= 1.2;
        link.offset *= 1.16;
      }
    }
  }
  // Integrated and fitted end links (non-ceramic) are the lugs. They lie on the case face, with the rim covering the inner edge.
  if (fitted && links.length >= 3) {
    const caseR = 0.745;
    const sign = dir;
    const inner = Math.abs(links[0].y) - links[0].along / 2;
    const pull = inner - (caseR - 0.08);
    if (pull > 0) {
      for (const link of links) link.y -= sign * pull;
    }
  } else if (integrated && !ceramic && !twoToneHood && !ovalBridge && build.columns === 3 && !flatCase && links.length >= 3) {
    const caseR = 0.745;
    const along = links[0].along;
    const sign = dir;
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, sign, 0), new THREE.Vector3(0, 0, 1));
    const turn = new THREE.Quaternion().setFromRotationMatrix(basis);
    for (let i = 0; i < 3; i++) {
      const link = links[i];
      link.qx = turn.x;
      link.qy = turn.y;
      link.qz = turn.z;
      link.qw = turn.w;
      link.x = 0;
      link.y = sign * (caseR - 0.08 + along / 2);
      link.z = 0.02;
    }
  } else if (!ceramic && !twoToneHood && !ovalBridge && !flutedSteel && build.columns === 3 && !flatCase && links.length >= 3) {
    const caseR = 0.745;
    for (let i = 0; i < 3; i++) {
      const link = links[i];
      const sign = Math.sign(link.y || dir);
      const inner = Math.abs(link.y) - link.along / 2;
      const covered = caseR - 0.02;
      if (inner > covered) link.y = sign * (covered + link.along / 2);
      if (link.z < -0.02 && !smoothBezel) link.z = 0.0;
    }
  }
  // Seat the last row on a photo plate. A plain lock already sits on this same curve, so the end links are left on it.
  if (clasp === "butterfly" && hasClaspFace && links.length > 0) {
    let nearest = Infinity;
    for (const link of links) nearest = Math.min(nearest, Math.abs(link.y));
    const edge = flutedSteel ? 0.254 : CLASP_MEET.butterfly;
    const deltaLim = flutedSteel ? 0.24 : 0.05;
    for (const link of links) {
      if (Math.abs(link.y) > nearest + 0.025) continue;
      const turn = new THREE.Quaternion(link.qx, link.qy, link.qz, link.qw);
      const tangent = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
      if (Math.abs(tangent.y) < 0.2) continue;
      const faceY = link.y + tangent.y * (link.along / 2);
      const target = Math.sign(link.y || 1) * edge;
      const delta = Math.max(-deltaLim, Math.min(deltaLim, (target - faceY) / tangent.y));
      link.x += tangent.x * delta;
      link.y += tangent.y * delta;
      link.z += tangent.z * delta;
    }
  }
  return links;
}

function Band({
  url,
  strap,
  leather,
  dir,
  mouth,
  width,
  metal,
}: {
  url: string | null;
  strap: HTMLCanvasElement | null;
  leather: string | null;
  dir: 1 | -1;
  mouth: { rx: number; ry: number };
  width: number;
  metal: string;
}) {
  const rounded = Boolean(strap || leather);
  const geometry = useMemo(
    () => bandGeometry(dir, mouth, width, rounded),
    [dir, mouth.rx, mouth.ry, width, rounded],
  );
  const strapMap = useCanvasMap(strap);
  const strapRelief = useEngravingMaps(strap, [1, 4]);
  useLayoutEffect(() => {
    if (!strapMap) return;
    strapMap.wrapS = THREE.RepeatWrapping;
    strapMap.wrapT = THREE.RepeatWrapping;
    strapMap.repeat.set(1, 4);
    strapMap.needsUpdate = true;
  }, [strapMap]);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  const leatherTone = leather ?? "#6b3a24";
  return (
    <mesh geometry={geometry}>
      {url ? (
        <BandMaterial url={url} metal={metal} />
      ) : strapMap ? (
        <meshStandardMaterial map={strapMap} bumpMap={strapRelief?.bumpMap} bumpScale={0.014} roughnessMap={strapRelief?.roughnessMap} color={leatherTone} roughness={0.72} metalness={0.04} side={THREE.DoubleSide} />
      ) : leather ? (
        <meshStandardMaterial color={leatherTone} roughness={0.78} metalness={0.02} side={THREE.DoubleSide} />
      ) : (
        <meshStandardMaterial color={metal} roughness={0.46} metalness={0.55} side={THREE.DoubleSide} />
      )}
    </mesh>
  );
}

function BandMaterial({ url, metal }: { url: string; metal: string }) {
  const map = useTexture(url);
  const [baked, setBaked] = useState<THREE.CanvasTexture | null>(null);
  useLayoutEffect(() => {
    const image = map.image as { width?: number; height?: number } | undefined;
    if (!image?.width || !image?.height) return;
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = metal;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image as CanvasImageSource, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    setBaked(texture);
    return () => texture.dispose();
  }, [map, metal]);
  return (
    <meshStandardMaterial
      map={baked ?? undefined}
      color={baked ? "#ffffff" : metal}
      roughness={0.4}
      metalness={0.45}
      side={THREE.DoubleSide}
    />
  );
}

function bandGeometry(dir: 1 | -1, mouth: { rx: number; ry: number }, width: number, rounded = false, reach = 1, snugMouth = false) {
  const lip = mouth.ry;
  const far = 0.16 + reach * 1.04;
  const mouthZ = snugMouth ? -0.012 : -0.01;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, dir * (lip + (snugMouth ? 0.01 : 0.02)), mouthZ),
    new THREE.Vector3(0, dir * (lip + far * 0.22), snugMouth ? 0.004 : 0.008),
    new THREE.Vector3(0, dir * (lip + far * 0.62), 0),
    new THREE.Vector3(0, dir * (lip + far), -0.05 * reach),
  ]);
  const steps = reach < 0.45 ? 6 : rounded ? 36 : 22;
  const halfW = width / 2;
  const halfT = rounded ? (snugMouth ? 0.056 : 0.07) : 0.055;
  const outline: [number, number][] = rounded
    ? [
        [-1, 0.15],
        [-0.82, 0.72],
        [-0.45, 1],
        [0.45, 1],
        [0.82, 0.72],
        [1, 0.15],
        [1, -0.15],
        [0.82, -0.72],
        [0.45, -1],
        [-0.45, -1],
        [-0.82, -0.72],
        [-1, -0.15],
      ]
    : [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const frames: { p: THREE.Vector3; side: THREE.Vector3; normal: THREE.Vector3 }[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const tangent = curve.getTangent(t).normalize();
    const side = new THREE.Vector3(1, 0, 0).addScaledVector(tangent, -tangent.x);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const normal = new THREE.Vector3().crossVectors(side, tangent).normalize();
    if (frames.length > 0 && normal.dot(frames[frames.length - 1].normal) < 0) {
      normal.negate();
      side.negate();
    } else if (frames.length === 0 && normal.z < 0) {
      normal.negate();
      side.negate();
    }
    frames.push({ p: curve.getPoint(t), side, normal });
  }

  const corners = outline.length;
  const lugInset = snugMouth ? 0.03 : 0.12;
  const caseEdge = (x: number) => {
    const nx = x / Math.max(mouth.rx, 0.001);
    const along = mouth.ry * Math.sqrt(Math.max(0, 1 - nx * nx));
    return dir * (along - lugInset);
  };
  for (let i = 0; i <= steps; i++) {
    const frame = frames[i];
    const v = dir === 1 ? 1 - i / steps : i / steps;
    for (const [s, n] of outline) {
      if (i <= 1) {
        const widthScale = snugMouth ? (i === 0 ? 0.99 : 0.97) : i === 0 ? 1.04 : 0.98;
        const x = s * halfW * widthScale;
        const y = caseEdge(x) + dir * (i === 0 ? (snugMouth ? -0.008 : -0.02) : snugMouth ? 0.03 : 0.06);
        const z0 = snugMouth ? -0.02 : -0.05;
        const zStep = snugMouth ? 0.016 : 0.03;
        positions.push(x, y, z0 + i * zStep + n * halfT * (snugMouth ? 0.16 : 0.25));
      } else {
        const point = frame.p
          .clone()
          .addScaledVector(frame.side, s * halfW)
          .addScaledVector(frame.normal, n * halfT);
        positions.push(point.x, point.y, point.z);
      }
      uvs.push(s < 0 ? 0 : 1, v);
    }
  }

  for (let i = 0; i < steps; i++) {
    const a = i * corners;
    const b = a + corners;
    for (let u = 0; u < corners; u++) {
      const v = (u + 1) % corners;
      indices.push(a + u, b + u, b + v, a + u, b + v, a + v);
    }
  }
  for (let u = 1; u < corners - 1; u++) indices.push(0, u + 1, u);
  const end = steps * corners;
  for (let u = 1; u < corners - 1; u++) indices.push(end, end + u, end + u + 1);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
