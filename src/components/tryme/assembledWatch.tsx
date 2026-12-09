"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RoundedBox, useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { requestBlenderWatch } from "@/components/tryme/requestBlenderWatch";
import { emptyDesign, readWatchDesign, WATCH_JOIN, type BraceletBuild, type ClaspKind, type LugStyle, type WatchDesign } from "@/components/tryme/watchDesign";
import { BAND_MEET, CASE_SIDE, CHRONO_SIDE, CLASP_CLEARANCE, CLASP_LOCK, CLASP_MEET, CLASP_PLATE_Z, FACE_JOIN, FLUTE, MESH_PLATE, MESH_WEAVE, OVAL_MEET, SIMPLE_LOCK_Z, SQUARE_BAND, TONE_ROW } from "@/components/tryme/watchPhases";
import type { WatchReferenceId } from "@/components/tryme/watchProfiles";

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
};

export function AssembledWatch({ parts, referenceId = null }: { parts: WatchParts; referenceId?: WatchReferenceId | null }) {
  const group = useRef<THREE.Group>(null);
  const design = useWatchDesign(parts.front, parts.back, parts.side, parts.strip, referenceId);
  const chrono = design.kind === "chrono";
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
  const lugStyle = president && (design.lugStyle === "hooded" || design.lugStyle === "tapered") ? "tapered" : design.lugStyle;
  const custom = Boolean(design.outline && design.outline.length >= 12);
  const square = !round && !oval;
  const squareH = Math.max(1.2, Math.min(1.85, CASE_W * Math.max(1, design.aspect)));
  const ceramicBand = ceramicCenter(design.centerColor, design.bandColor) && design.bracelet?.columns === 3;
  const calvinKleinTwoTone =
    design.kind === "round" &&
    design.date &&
    design.lugStyle === "integrated" &&
    Boolean(design.bracelet && design.bracelet.columns === 3) &&
    warmMetal(design.centerColor) &&
    !warmMetal(design.bandColor) &&
    !warmMetal(design.caseColor) &&
    isBlueDial(design.dialColor);
  const photoBand = design.strapFrac > 0.5 && design.strapFrac < 0.9 ? CASE_R * 2 * design.strapFrac : 0;
  const bandWidth = photoBand || (square ? CASE_W * SQUARE_BAND.width : lugStyle === "integrated" ? join.bandWidth * (ceramicBand ? 1 : 1.2) : join.bandWidth);
  const outlineHalf = custom && design.outline ? outlineReach(design.outline) * (CASE_W / 2) : 0.74;
  const mouth = custom
    ? { rx: CASE_W / 2, ry: Math.max(0.42, outlineHalf) }
    : oval
      ? { rx: 0.62, ry: 0.62 * Math.max(design.aspect, 1.35) }
      : round
        ? { rx: 0.74, ry: 0.74 }
        : { rx: squareH / 2, ry: squareH / 2 };
  const [fixUrl, setFixUrl] = useState<string | null>(null);
  const [fixReady, setFixReady] = useState(false);

  useEffect(() => {
    const meshSquare = square && !design.bracelet && !design.leather;
    // Completed watches stay on the approved builder. Blender only keeps their rules for learning.
    if (completedWatch(design) || !square || meshSquare) {
      setFixUrl(null);
      setFixReady(false);
      return;
    }
    let cancel = false;
    setFixReady(false);
    requestBlenderWatch(design)
      .then((url) => {
        if (!cancel) setFixUrl(url);
      })
      .catch(() => {
        if (!cancel) setFixUrl(null);
      });
    return () => {
      cancel = true;
    };
  }, [square, design]);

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
      const scale = TARGET_SIZE / maxAxis;
      node.scale.setScalar(scale);
      node.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
    };
    fit();
    const id = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(id);
  }, [parts.front, parts.back, parts.side, parts.strip, design.kind, design.depth, design.aspect, fixReady]);

  return (
      <group ref={group}>
        <group rotation={oval ? [0.08, -0.28, 0] : round ? [0.32, -0.46, 0] : [0.2, -0.4, 0]}>
        {custom ? (
          <SilhouetteCase design={design} />
        ) : round ? (
          <RoundCase design={design} lugStyle={lugStyle} compactLugs={president || jubilee} meshBand={!design.bracelet && !design.leather} bandWidth={chrono && design.leather ? join.bandWidth : bandWidth} shortLugs={chrono && Boolean(design.leather)} calvinKlein={calvinKleinTwoTone} />
        ) : oval ? (
          <OvalCase design={design} />
        ) : (
          <SquareCase parts={parts} design={design} hideBack={fixReady} />
        )}
        {fixUrl ? (
          <Suspense fallback={null}>
            <BlenderFix url={fixUrl} onReady={() => setFixReady(true)} />
          </Suspense>
        ) : null}
        {fixReady ? null : design.bracelet ? (
          <>
            <LinkBracelet
              dir={1}
              mouth={mouth}
              width={bandWidth}
              metal={design.bandColor}
              center={design.centerColor}
              build={design.bracelet}
              clasp={design.clasp}
              hasClaspFace={Boolean(design.claspFace)}
              lugStyle={lugStyle}
              hugCase={oval}
              flatCase={square}
            />
            <LinkBracelet
              dir={-1}
              mouth={mouth}
              width={bandWidth}
              metal={design.bandColor}
              center={design.centerColor}
              build={design.bracelet}
              clasp={design.clasp}
              hasClaspFace={Boolean(design.claspFace)}
              lugStyle={lugStyle}
              hugCase={oval}
              flatCase={square}
            />
            <StrapJoin
              metal={design.claspColor}
              width={square || lugStyle === "integrated" ? bandWidth : join.bandWidth}
              from={braceletCurve(1, mouth.ry, design.bracelet.columns, square, Boolean(design.bracelet.rails)).getPointAt(0.98)}
              to={braceletCurve(-1, mouth.ry, design.bracelet.columns, square, Boolean(design.bracelet.rails)).getPointAt(0.98)}
              cover={[...linkCover(1, mouth.ry, design.bracelet.columns, square, Boolean(design.bracelet.rails)), ...linkCover(-1, mouth.ry, design.bracelet.columns, square, Boolean(design.bracelet.rails))]}
              kind={joinKind(design.clasp)}
              face={design.claspFace}
              pushers={design.claspPushers}
              leather={design.leather}
              integratedTwoTone={calvinKleinTwoTone}
              closureMetal={design.bandColor}
            />
          </>
        ) : (
          <ClosedLoop
            mouth={mouth}
            width={square ? CASE_W * 0.98 : join.bandWidth}
            metal={design.bandColor}
            claspColor={design.claspColor}
            leather={design.leather}
            innerLeather={design.innerLeather}
            build={null}
            clasp={design.clasp}
            pushers={design.claspPushers}
            face={design.claspFace}
            strap={design.strap}
            meetCase={square}
          />
        )}
      </group>
    </group>
  );
}

function useWatchDesign(front: string | null, back: string | null, side: string | null, strip: string | null, referenceId: WatchReferenceId | null) {
  const [design, setDesign] = useState<WatchDesign>(emptyDesign);
  useEffect(() => {
    let cancel = false;
    readWatchDesign(front, back, side, strip, referenceId)
      .then((next) => {
        if (!cancel) {
          console.info(
            "STRAP",
            JSON.stringify({
              kind: next.kind,
              bezel: next.bezel,
              frac: next.bezelFrac,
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
            }),
          );
          setDesign(next);
        }
      })
      .catch(() => {
        if (!cancel) setDesign(emptyDesign());
      });
    return () => {
      cancel = true;
    };
  }, [front, back, side, strip, referenceId]);
  return design;
}

function joinKind(clasp: ClaspKind): "mesh" | "links" | "buckle" | "butterfly" | "hook" {
  if (clasp === "tang") return "buckle";
  if (clasp === "safety") return "mesh";
  if (clasp === "butterfly") return "butterfly";
  if (clasp === "hook") return "hook";
  return "links";
}

function OvalCase({ design }: { design: WatchDesign }) {
  const rx = 0.62;
  const ry = rx * Math.max(design.aspect, 1.35);
  const depth = 0.14;
  const holeX = rx * Math.min(0.84, Math.max(0.54, design.ovalDialRx));
  const holeY = ry * Math.min(0.82, Math.max(0.48, design.ovalDialRy));
  const shell = useMemo(() => ovalShell(rx, ry, holeX, holeY, depth), [rx, ry, holeX, holeY, depth]);
  const casebackMap = useCanvasMap(design.caseback);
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
          [bezelMidX * 0.94, holeY * 0.42],
          [bezelMidX * 0.94, -holeY * 0.42],
        ]
      : [];
  const dialR = 0.62;
  return (
    <group>
      <mesh geometry={shell.body}>
        <meshStandardMaterial color={design.metal} metalness={0.9} roughness={0.12} envMapIntensity={0.55} />
      </mesh>
      <mesh geometry={shell.lip}>
        <meshStandardMaterial color={design.metal} metalness={0.9} roughness={0.12} envMapIntensity={0.55} />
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
            <meshBasicMaterial map={casebackMap} toneMapped={false} side={THREE.DoubleSide} />
          </mesh>
        ) : null}
      </group>
      {stones.map(([x, y]) => (
        <group key={`${x}-${y}`} position={[x, y, 0.066]}>
          <mesh>
            <boxGeometry args={[0.04, 0.04, 0.01]} />
            <meshStandardMaterial color="#8c929c" roughness={0.28} metalness={0.7} />
          </mesh>
          <mesh position={[0, 0, 0.004]}>
            <boxGeometry args={[0.028, 0.028, 0.01]} />
            <meshStandardMaterial color="#f5f8fc" roughness={0.04} metalness={0.25} envMapIntensity={0.9} />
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
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
    curveSegments: 56,
  });
}

function ovalShell(rx: number, ry: number, holeX: number, holeY: number, depth = 0.14) {
  const clip = ovalClip(rx, ry, WATCH_JOIN.oval.bandWidth);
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
  bandWidth,
  shortLugs = false,
  calvinKlein = false,
}: {
  design: WatchDesign;
  lugStyle?: LugStyle;
  compactLugs?: boolean;
  meshBand?: boolean;
  bandWidth?: number;
  shortLugs?: boolean;
  calvinKlein?: boolean;
}) {
  const depth = design.depth;
  const polished = design.bezel === "smooth";
  const chrono = design.kind === "chrono";
  const outerR = CASE_R;
  const innerR = Math.min(0.71, Math.max(0.49, outerR * design.bezelFrac));
  const accentOuterR = design.accent ? Math.min(outerR - 0.025, innerR + (design.accentWide ? 0.058 : 0.034)) : innerR;
  const caseGeo = useMemo(() => latheProfile(caseProfile(polished, chrono, outerR)), [polished, chrono, outerR]);
  const crystalGeo = useMemo(() => latheProfile(crystalProfile(depth, innerR)), [depth, innerR]);
  const bezelGeo = useMemo(
    () =>
      polished
        ? slopedSmoothBezel(accentOuterR, outerR, chrono)
        : slopedFlutedBezel(innerR, outerR + 0.008),
    [polished, chrono, innerR, accentOuterR, outerR],
  );
  const accentGeo = useMemo(
    () => (design.accent ? slopedAccentRing(innerR, accentOuterR, design.accentWide) : null),
    [design.accent, innerR, accentOuterR, design.accentWide],
  );
  const casebackMap = useCanvasMap(design.caseback);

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
      {accentGeo && design.accent ? (
        <mesh geometry={accentGeo} position={[0, 0, lip + (design.accentWide ? 0.012 : 0.016)]}>
          <Polished color={design.accent} />
        </mesh>
      ) : null}
      <group position={[0, 0, lip + 0.02]}>
        <BuiltDial design={design} radius={Math.max(0.45, innerR - 0.012)} />
      </group>
      {/* Subtle inner rehaut wall connecting dial edge to crystal seat */}
      <mesh position={[0, 0, lip + 0.034]}>
        <ringGeometry args={[innerR - 0.004, innerR + 0.005, 80]} />
        <meshStandardMaterial color={design.accent ?? design.metal} roughness={0.32} metalness={0.45} />
      </mesh>
      <mesh geometry={crystalGeo} position={[0, 0, lip + 0.044]} rotation={[Math.PI / 2, 0, 0]} renderOrder={3}>
        <meshStandardMaterial
          color="#ffffff"
          transparent
          opacity={0.035}
          roughness={0.08}
          metalness={0}
          depthWrite={false}
          envMapIntensity={0.45}
        />
      </mesh>
      {calvinKlein ? <CalvinKleinBezelScrews z={lip + 0.035} /> : null}
      {casebackMap ? (
        <group position={[0, 0, CASE_SIDE.back + CASE_SIDE.casebackLift]}>
          <mesh>
            <circleGeometry args={[CASE_SIDE.backRim, 72]} />
            <meshStandardMaterial
              color={tintedMetal(design.metal) ? "#d8dde3" : design.metal}
              metalness={0.78}
              roughness={0.2}
              envMapIntensity={0.28}
            />
          </mesh>
          <mesh position={[0, 0, -0.001]} rotation={[0, Math.PI, 0]}>
            <circleGeometry args={[CASE_SIDE.caseback, 96]} />
            <meshBasicMaterial map={casebackMap} toneMapped={false} />
          </mesh>
        </group>
      ) : (
        <mesh position={[0, 0, CASE_SIDE.back + CASE_SIDE.casebackLift]} renderOrder={2}>
          <circleGeometry args={[outerR * CASE_SIDE.flank, 72]} />
          <meshStandardMaterial color={design.metal} metalness={0.78} roughness={0.22} envMapIntensity={0.28} side={THREE.DoubleSide} />
        </mesh>
      )}
      <RoundLugs
        style={lugStyle ?? design.lugStyle}
        metal={design.metal}
        bandWidth={bandWidth ?? WATCH_JOIN[design.kind].bandWidth}
        compact={compactLugs}
        reach={meshBand}
        short={shortLugs}
        ceramicBand={lugStyle === "integrated" && ceramicCenter(design.centerColor, design.bandColor) && design.bracelet?.columns === 3}
      />
      {chrono ? (
        <ChronoSide color={design.crownColor} face={design.crownFace} />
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

function CalvinKleinBezelScrews({ z }: { z: number }) {
  const positions: [number, number][] = [
    [-0.49, 0.56], [0.49, 0.56], [-0.49, -0.56], [0.49, -0.56],
  ];
  return (
    <group>
      {positions.map(([x, y], index) => (
        <group key={index} position={[x, y, z]} rotation={[0, 0, (index % 2 ? 1 : -1) * 0.68]}>
          <mesh>
            <circleGeometry args={[0.021, 20]} />
            <meshStandardMaterial color="#bfc3c8" metalness={0.88} roughness={0.25} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0, 0.005]}>
            <boxGeometry args={[0.025, 0.003, 0.002]} />
            <meshStandardMaterial color="#62666b" metalness={0.5} roughness={0.45} />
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

function caseProfile(polished: boolean, _chrono = false, outerR = 0.745) {
  const back = CASE_SIDE.back;
  const flank = CASE_SIDE.flank;
  const lip = polished ? 0.94 : 0.92;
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

function slopedSmoothBezel(innerR: number, outerR: number, chrono: boolean) {
  const span = Math.max(0.02, outerR - innerR);
  const points = chrono
    ? [
        new THREE.Vector2(innerR, 0.018),
        new THREE.Vector2(innerR, 0.038),
        new THREE.Vector2(innerR + span * 0.25, 0.036),
        new THREE.Vector2(outerR, 0.01),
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

/** The fed watches. Blender stores their fit and does not build them again. */
function completedWatch(design: WatchDesign) {
  const cols = design.bracelet?.columns ?? 0;
  const leather = Boolean(design.leather);
  const band = design.bandColor;
  const center = design.centerColor;
  const shell = design.caseColor;
  const blueMesh = tintedMetal(band) || tintedMetal(shell);
  if (design.kind === "oval" && !leather) return true;
  if (design.kind === "chrono" && leather) return true;
  if (design.kind === "square" && !design.bracelet && warmMetal(shell)) return true;
  if (design.kind === "round" && !design.bracelet && !leather && design.bezel === "fluted" && blueMesh) return true;
  if (design.kind === "round" && !design.bracelet && !leather && warmMetal(band)) return true;
  if (design.kind === "round" && design.bezel === "fluted" && cols === 3 && design.lugStyle === "tapered" && !warmMetal(band)) return true;
  if (design.kind === "round" && cols === 5 && Boolean(design.bracelet?.rails)) return true;
  if (design.kind === "round" && design.bezel === "fluted" && cols === 3 && warmMetal(band) && warmMetal(shell)) return true;
  if (ceramicCenter(center, band) && cols === 3) return true;
  if (design.kind === "round" && design.lugStyle === "integrated" && cols === 3 && warmMetal(center) && !warmMetal(band) && !warmMetal(shell)) return true;
  if (design.kind === "round" && cols === 5 && !design.bracelet?.rails && design.lugStyle === "tapered") return true;
  return false;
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
  return blue > red * 1.22 && blue > green * 1.08;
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
  return (
    <meshStandardMaterial
      color={color}
      metalness={tinted ? 0.5 : 0.7}
      roughness={tinted ? 0.36 : 0.4}
      envMapIntensity={tinted ? 0.1 : 0.28}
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

function weaveTexture(_color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // Roughness: pale gaps stay matte, dark wires stay polished. The metal color is the band itself.
  ctx.fillStyle = "#c8c8c8";
  ctx.fillRect(0, 0, 128, 128);
  const pitch = MESH_WEAVE.pitch;
  ctx.lineWidth = 1.15;
  ctx.lineCap = "butt";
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
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.repeat.set(MESH_WEAVE.repeatX, MESH_WEAVE.repeatY);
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

function ChronoSide({ color, face }: { color: string; face: HTMLCanvasElement | null }) {
  const z = 0.012;
  const seat = CASE_R - 0.012;
  return (
    <group position={[0, 0, z]}>
      {CHRONO_SIDE.guards ? (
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
      <mesh position={[0.02, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[0.018, 0.02, 0.026, 20]} />
        <Polished color={color} />
      </mesh>
      <mesh position={[0.036, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[0.022, 0.018, 0.01, 20]} />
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
}: {
  style: LugStyle;
  metal: string;
  bandWidth: number;
  compact?: boolean;
  reach?: boolean;
  short?: boolean;
  ceramicBand?: boolean;
}) {
  const half = bandWidth / 2;
  const taperedGeo = useMemo(() => {
    const lugDepth = short ? 0.12 : compact ? 0.16 : 0.21;
    const shape = new THREE.Shape();
    if (short) {
      shape.moveTo(0, 0.52);
      shape.lineTo(0.042, 0.58);
      shape.quadraticCurveTo(0.036, 0.66, 0.012, 0.72);
      shape.quadraticCurveTo(0.004, 0.73, 0, 0.68);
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
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    geo.translate(0, 0, short ? -0.26 : -lugDepth);
    geo.computeVertexNormals();
    return geo;
  }, [compact, short]);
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
            position={[side * (short ? half * 0.98 : half * (compact ? 0.8 : 0.92)), 0, 0]}
            scale={[side, dir, 1]}
            rotation={[dir * -0.04, 0, 0]}
          >
            <mesh geometry={taperedGeo}>
              {short ? <Polished color={metal} /> : <Brushed color={metal} />}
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

function BlenderFix({ url, onReady }: { url: string; onReady: () => void }) {
  const { scene } = useGLTF(url);
  const model = useMemo(() => scene.clone(true), [scene]);
  useLayoutEffect(() => {
    onReady();
  }, [onReady, model]);
  return <primitive object={model} />;
}

function outlineReach(points: number[]) {
  let reach = 0;
  for (let i = 1; i < points.length; i += 2) reach = Math.max(reach, Math.abs(points[i]));
  return reach;
}

function SilhouetteCase({ design }: { design: WatchDesign }) {
  const dialMap = useCanvasMap(design.dial);
  const casebackMap = useCanvasMap(design.caseback);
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
      {casebackMap ? (
        <mesh position={[0, 0, -(CASE_D / 2 + 0.01)]} rotation={[0, Math.PI, 0]}>
          <circleGeometry args={[dialR * 0.92, 64]} />
          <meshBasicMaterial map={casebackMap} toneMapped={false} />
        </mesh>
      ) : null}
      <RoundCrown x={crownX - 0.02} color={design.crownColor || color} accent={null} cabochon={design.cabochon} plain={design.crownStyle === "plain"} />
    </>
  );
}

function SquareCase({ design, hideBack = false }: { parts: WatchParts; design: WatchDesign; hideBack?: boolean }) {
  const caseH = Math.max(1.2, Math.min(1.85, CASE_W * Math.max(1, design.aspect)));
  const dialMap = useCanvasMap(design.dial);
  const casebackMap = useCanvasMap(design.caseback);
  const roundDial = design.bezelFrac > 0.35 && design.bezelFrac < 0.84;
  const dialR = (Math.min(CASE_W, caseH) / 2) * (roundDial ? design.bezelFrac : 0.7);
  return (
    <>
      <RoundedBox args={[CASE_W, caseH, CASE_D]} radius={0.09} smoothness={4} creaseAngle={0.4}>
        <Polished color={design.metal} />
      </RoundedBox>
      {roundDial ? null : <Bezel color={design.metal} caseH={caseH} />}
      <mesh position={[0, 0, CASE_D / 2 + 0.02]}>
        {roundDial ? <circleGeometry args={[dialR, 72]} /> : <planeGeometry args={[CASE_W * 0.72, caseH * 0.74]} />}
        {dialMap ? (
          <meshBasicMaterial map={dialMap} toneMapped={false} />
        ) : (
          <meshStandardMaterial color={design.dialColor} roughness={0.42} metalness={0.04} />
        )}
      </mesh>
      <mesh position={[0, 0, CASE_D / 2 + 0.045]}>
        {roundDial ? <circleGeometry args={[dialR, 72]} /> : <planeGeometry args={[CASE_W * 0.72, caseH * 0.74]} />}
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
      {hideBack ? null : casebackMap ? (
        <mesh position={[0, 0, -(CASE_D / 2 + 0.014)]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[CASE_W * 0.76, caseH * 0.76]} />
          <meshBasicMaterial map={casebackMap} toneMapped={false} />
        </mesh>
      ) : (
        <PlainFace z={-(CASE_D / 2 + 0.012)} color={design.metal} flip w={CASE_W * 0.78} h={caseH * 0.78} />
      )}
      <Crown color={design.crownColor || design.metal} />
    </>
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
  const chrono = design.kind === "chrono";
  useLayoutEffect(() => {
    if (!dialMap) return;
    dialMap.generateMipmaps = false;
    dialMap.minFilter = THREE.LinearFilter;
    dialMap.magFilter = THREE.LinearFilter;
    dialMap.anisotropy = 16;
    dialMap.needsUpdate = true;
  }, [dialMap]);
  if (dialMap) {
    return (
      <mesh renderOrder={2}>
        <circleGeometry args={[radius, 96]} />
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

function wristCurve(ry: number, dir: 1 | -1, tuck = 0, reach = 0, z0 = -0.12, hugEdge = false, close = false, leather = false) {
  // Start behind the bezel/dial rim at the lug join so the band never crosses the dial or bezel.
  // A square case starts on its own edge. The 0.75 floor is the round-watch lug line.
  // Leather leaves between the lugs. A step past the rim lays the strap across the bezel.
  const entry = (hugEdge ? ry * 0.99 : Math.max(0.75, ry * 1.01)) - tuck;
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

function halfCurve(ry: number, dir: 1 | -1, tuck = 0, z0 = -0.12, hugEdge = false, close = false, leather = false) {
  return wristCurve(ry, dir, tuck, 0, z0, hugEdge, close, leather);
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
  /** Square mesh. The band leaves the case edge instead of floating behind it. */
  meetCase?: boolean;
}) {
  const strapMap = useCanvasMap(strap);
  useLayoutEffect(() => {
    if (!strapMap) return;
    strapMap.wrapS = THREE.RepeatWrapping;
    strapMap.wrapT = THREE.RepeatWrapping;
    strapMap.repeat.set(2, 7);
    strapMap.needsUpdate = true;
  }, [strapMap]);
  const meshBand = !build && !leather;
  const tuck = meetCase ? 0.012 : leather ? 0.22 : meshBand ? 0.25 : 0;
  const z0 = meetCase ? 0.02 : leather ? -0.16 : meshBand ? -0.24 : -0.12;
  const upper = useMemo(() => halfCurve(mouth.ry, 1, tuck, z0, meetCase, Boolean(leather) || meshBand, Boolean(leather)), [mouth.ry, tuck, z0, meetCase, leather, meshBand]);
  const lower = useMemo(() => halfCurve(mouth.ry, -1, tuck, z0, meetCase, Boolean(leather) || meshBand, Boolean(leather)), [mouth.ry, tuck, z0, meetCase, leather, meshBand]);
  const endT = leather ? (clasp === "tang" ? 0.998 : 0.985) : clasp === "safety" ? 0.978 : clasp === "deployant" ? 0.955 : clasp === "hook" ? 0.97 : 0.995;
  const ribbons = useMemo(
    () => (build ? [] : [loopGeometry(upper, width, Boolean(leather), endT), loopGeometry(lower, width, Boolean(leather), endT)]),
    [upper, lower, width, leather, build, endT],
  );
  const liningRibbons = useMemo(() => {
    if (build || !leather || !innerLeather) return [];
    return [upper, lower].map((curve) => loopGeometry(offsetTowardCenter(curve, 0.08), width * 0.9, true, endT));
  }, [build, leather, innerLeather, upper, lower, width, endT]);
  const ends = useMemo(
    () => [bandGeometry(1, mouth, width * (build ? 0.96 : 1), Boolean(leather), build ? 0.12 : 0.16), bandGeometry(-1, mouth, width * (build ? 0.96 : 1), Boolean(leather), build ? 0.12 : 0.16)],
    [mouth, width, leather, build],
  );
  const fitR = Math.min(mouth.rx, CASE_R);
  const leatherOuterEnds = useMemo(
    () =>
      leather && !build
        ? ([1, -1] as const).map((dir) => ({
            dir,
            geo: endSegmentGeometry(-width * 0.5, width * 0.5, 0.18, fitR, -0.22, -0.28, 0.22),
          }))
        : [],
    [leather, build, width, fitR],
  );
  const leatherInnerEnds = useMemo(
    () =>
      leather && !build
        ? ([1, -1] as const).map((dir) => ({
            dir,
            geo: endSegmentGeometry(-width * 0.46, width * 0.46, 0.12, fitR, -0.18, -0.26, 0.14),
          }))
        : [],
    [leather, build, width, fitR],
  );
  const leatherMats = useMemo(
    () =>
      leather && innerLeather
        ? [
            new THREE.MeshStandardMaterial({
              color: leather,
              map: strapMap ?? undefined,
              roughness: 0.8,
              metalness: 0.03,
              envMapIntensity: 0.05,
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
    [leather, innerLeather, strapMap],
  );
  const chain = useMemo(() => (build ? braceletChain(upper, width, build) : null), [upper, width, build]);
  const weave = useWeave(!build && !leather ? metal : null);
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
      {build
        ? ends.map((end, index) => (
            <mesh key={index} geometry={end}>
              <meshStandardMaterial
                color={leather ?? metal}
                roughness={leather ? 0.72 : 0.32}
                metalness={leather ? 0.04 : 0.78}
                side={THREE.DoubleSide}
              />
            </mesh>
          ))
        : leatherOuterEnds.map((item) => (
            <group key={`leather-end-${item.dir}`} scale={[1, item.dir, 1]}>
              <mesh geometry={item.geo}>
                <meshStandardMaterial
                  map={strapMap ?? undefined}
                  color={strapMap ? "#ffffff" : (leather ?? metal)}
                  roughness={0.8}
                  metalness={0.03}
                  envMapIntensity={0.05}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          ))}
      {leatherInnerEnds.map((item) => (
        <group key={`leather-inner-${item.dir}`} scale={[1, item.dir, 1]}>
          <mesh geometry={item.geo}>
            <meshStandardMaterial
              color={innerLeather ?? leather ?? metal}
              roughness={0.76}
              metalness={0.02}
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
              roughnessMap={!strapMap && weave ? weave : undefined}
              color={strapMap ? "#ffffff" : (leather ?? metal)}
              roughness={leather ? 0.8 : weave ? (warmMetal(metal) ? 0.36 : 0.78) : 0.4}
              metalness={leather ? 0.03 : weave ? (warmMetal(metal) ? 0.74 : 0.58) : 0.4}
              envMapIntensity={leather ? 0.05 : weave ? (warmMetal(metal) ? 0.28 : 0.14) : 0.08}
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
      {leather && innerLeather
        ? [upper, lower].map((curve, index) => <LiningStitch key={index} curve={curve} width={width} endT={endT} />)
        : null}
      {build || ribbons.length < 2 ? null : (
        <StrapJoin
          metal={claspColor ?? metal}
          width={width}
          from={ribbons[0].tip}
          to={ribbons[1].tip}
          cover={[...ribbons[0].face, ...ribbons[1].face]}
          kind={joinKind(clasp)}
          face={face}
          pushers={pushers}
          leather={leather}
          innerLeather={innerLeather}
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

function loopGeometry(curve: THREE.CatmullRomCurve3, width: number, rounded: boolean, endT = 0.995) {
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
  return sweepOutline(curve, steps, halfW, halfT, outline, 0, endT, rounded);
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

function sweepOutline(curve: THREE.CatmullRomCurve3, steps: number, halfW: number, halfT: number, outline: [number, number][], offset: number, endT = 0.999, twoTone = false) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const outerIndices: number[] = [];
  const innerIndices: number[] = [];
  const frames: { p: THREE.Vector3; side: THREE.Vector3; normal: THREE.Vector3 }[] = [];
  const loopCenter = new THREE.Vector3(0, 0, -0.78);
  let carried = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i <= steps; i++) {
    const t = Math.min(endT, Math.max(0.001, (i / steps) * endT));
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
          <meshBasicMaterial map={map} toneMapped={false} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        ) : (
          <meshStandardMaterial map={map} transparent depthWrite={false} metalness={0.28} roughness={0.38} envMapIntensity={0.24} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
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

function FoldLock({
  width,
  height,
  metal,
  map,
  plateZ,
  frameOnly = false,
  meetStrap = false,
}: {
  width: number;
  height: number;
  metal: string;
  map: THREE.Texture | null;
  plateZ: number;
  frameOnly?: boolean;
  /** Mesh lock. The plate runs the full opening so the band meets both ends. */
  meetStrap?: boolean;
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
        ))}
        {brushed && !map ? (
          <mesh position={[0, 0, faceZ + 0.001]}>
            <planeGeometry args={[coverW * 0.96, coverH * 0.88]} />
            <meshStandardMaterial map={brushed} color="#ffffff" metalness={0.5} roughness={0.38} envMapIntensity={0.32} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
          </mesh>
        ) : null}
        {map ? <ClaspPhoto map={map} width={coverW * 0.96} height={coverH * 0.9} z={faceZ + 0.004} arch={0} spin={0} outerOnly crisp /> : null}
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
  leather = null,
  innerLeather = null,
  opening = 0,
}: {
  kind: "mesh" | "links" | "buckle" | "butterfly" | "hook";
  width: number;
  metal: string;
  face?: HTMLCanvasElement | null;
  pushers?: boolean;
  leather?: string | null;
  innerLeather?: string | null;
  /** Distance between the two strap ends. The mesh plate fills it. */
  opening?: number;
}) {
  const claspMap = useCanvasMap(face ?? null);
  const warm = warmMetal(metal);
  const finish = warm
    ? { color: metal, metalness: 0.52, roughness: 0.26, envMapIntensity: 0.16 }
    : { color: metal, metalness: 0.48, roughness: 0.28, envMapIntensity: 0.14 };
  const innerFinish = warm
    ? { color: metal, metalness: 0.56, roughness: 0.28, envMapIntensity: 0.16 }
    : { color: metal, metalness: 0.54, roughness: 0.28, envMapIntensity: 0.14 };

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

  if (kind === "mesh") {
    const plateW = width * 0.92;
    const photoAspect = face && face.width > 8 ? face.width / Math.max(1, face.height) : 1.45;
    const plateH = Math.min(0.5, Math.max(0.34, plateW / Math.min(1.8, Math.max(1.05, photoAspect))));
    return (
      <group>
        <FoldLock width={plateW} height={plateH} metal={metal} map={claspMap} plateZ={CLASP_PLATE_Z.mesh} meetStrap />
      </group>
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
      {pushers && !claspMap ? (
        <group position={[0, 0, leather ? 0.028 : 0]}>
          <SidePushers x={plateW * 0.51} finish={finish} />
        </group>
      ) : null}
      {!leather && !claspMap ? (
        <group position={[0, 0, bridgeZ]}>
          <FoldLock width={plateW} height={plateH} metal={metal} map={null} plateZ={0} frameOnly />
        </group>
      ) : null}
      {!claspMap ? (
        <group position={[0, 0, leather ? -0.058 : -0.044]}>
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

/** Low profile three-row folding link that matches the CK gold center link. */
function CalvinKleinClosure({ width, metal, gold }: { width: number; metal: string; gold: string }) {
  const centerWidth = width * 0.36;
  const railWidth = (width - centerWidth - width * 0.04) / 2;
  const railX = centerWidth / 2 + width * 0.02 + railWidth / 2;
  const length = 0.34;
  return (
    <group>
      <RoundedBox args={[centerWidth, length, 0.024]} radius={0.012} smoothness={3}>
        <meshStandardMaterial color={gold} metalness={0.82} roughness={0.2} envMapIntensity={0.4} />
      </RoundedBox>
      {[-1, 1].map((side) => (
        <RoundedBox key={side} args={[railWidth, length * 0.92, 0.02]} radius={0.008} smoothness={2} position={[side * railX, 0, -0.002]}>
          <meshStandardMaterial color={metal} metalness={0.88} roughness={0.22} envMapIntensity={0.42} />
        </RoundedBox>
      ))}
      {[-1, 1].map((end) => (
        <mesh key={end} position={[0, end * (length * 0.36), 0.014]}>
          <boxGeometry args={[width * 0.94, 0.008, 0.003]} />
          <meshStandardMaterial color="#6d6250" metalness={0.6} roughness={0.38} />
        </mesh>
      ))}
      <RoundedBox args={[centerWidth * 0.56, length * 0.16, 0.006]} radius={0.003} smoothness={2} position={[0, 0, 0.016]}>
        <meshStandardMaterial color={gold} metalness={0.72} roughness={0.28} envMapIntensity={0.35} />
      </RoundedBox>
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
  closureMetal = metal,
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
  closureMetal?: string;
}) {
  // Orient local +Z outward (-Z in watch space) and local +Y upright (+Y) with +1 determinant.
  const outwardTurn = useMemo(
    () => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)),
    [],
  );
  if (cover && cover.length > 0 && kind !== "buckle" && !leather) {
    const box = new THREE.Box3().setFromPoints(cover);
    box.expandByScalar(0.02);
    const center = box.getCenter(new THREE.Vector3());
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
    const xAxis = new THREE.Vector3().crossVectors(along, outward).normalize();
    const zAxis = new THREE.Vector3().crossVectors(xAxis, along).normalize();
    const turn =
      kind === "hook"
        ? outwardTurn
        : new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, along, zAxis));
    return (
      <group position={[center.x, center.y, center.z]} quaternion={turn}>
        {integratedTwoTone ? (
          <CalvinKleinClosure width={width} metal={closureMetal} gold={metal} />
        ) : (
          <ClaspShape kind={kind} width={width} metal={metal} face={face} pushers={pushers} leather={leather} innerLeather={innerLeather} opening={from.distanceTo(to)} />
        )}
      </group>
    );
  }
  const mid = from.clone().add(to).multiplyScalar(0.5);
  return (
    <group position={[mid.x, mid.y, mid.z]} quaternion={outwardTurn}>
      <ClaspShape kind={kind} width={width} metal={metal} face={face} pushers={pushers} leather={leather} innerLeather={innerLeather} opening={from.distanceTo(to)} />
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
}) {
  const ceramic = ceramicCenter(center, metal);
  const twoTone = !ceramic && warmMetal(center) && !warmMetal(metal);
  const fitted = lugStyle === "integrated" && build.columns === 3 && !ceramic && !twoTone && !warmMetal(center) && !warmMetal(metal);
  const flushJoin = lugStyle === "tapered" && !flatCase;
  const endOuter = flushJoin ? (build.columns === 5 ? BAND_MEET.y : 0.72) : 0;
  const links = useMemo(
    () => buildLinkChain(dir, mouth, width, build, clasp, hasClaspFace, ceramic, twoTone, endOuter, hugCase, lugStyle === "integrated", flatCase, fitted),
    [dir, mouth.rx, mouth.ry, width, build, clasp, hasClaspFace, ceramic, twoTone, endOuter, hugCase, lugStyle, flatCase, fitted],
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
        const domed = false;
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
                metalness={jubilee ? (satin ? 0.62 : 0.78) : toneRails ? 0.88 : president ? (brushedOuter && !isCenter ? 0.68 : 0.86) : pill ? 0.8 : satin ? 0.42 : ceramic && isCenter ? 0.18 : ceramic ? 0.94 : 0.78}
                roughness={jubilee ? (satin ? 0.42 : 0.2) : toneRails ? 0.12 : president ? (brushedOuter && !isCenter ? 0.42 : 0.16) : pill ? 0.16 : satin ? 0.58 : ceramic && isCenter ? 0.14 : ceramic ? 0.06 : 0.18}
                envMapIntensity={jubilee ? 0.35 : toneRails ? 0.42 : pill ? 0.32 : ceramic && isCenter ? 0.42 : ceramic ? 0.7 : 0.08}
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

function CurvedEndRow({
  dir,
  width,
  metal,
  center,
  columns,
  centerFrac,
  ceramic,
}: {
  dir: 1 | -1;
  width: number;
  metal: string;
  center: string;
  columns: 1 | 3 | 5;
  centerFrac: number;
  ceramic: boolean;
}) {
  const parts = useMemo(() => {
    const height = columns === 5 ? 0.178 : 0.14;
    const seated = columns === 3;
    if (columns !== 3) {
      return [{ geo: endSegmentGeometry(-width * 0.5, width * 0.5, height, CASE_R, columns === 5 ? -0.02 : 0.014, -0.12), satin: true, color: metal, ceramic: false }];
    }
    const gap = width * 0.012;
    let centerW = width * Math.min(0.5, Math.max(0.36, centerFrac));
    let outerW = (width * 1.06 - centerW - gap * 2) / 2;
    if (outerW < width * 0.16) {
      outerW = width * 0.26;
      centerW = width * 1.06 - outerW * 2 - gap * 2;
    }
    const goldCenter = !ceramic && warmMetal(center) && !warmMetal(metal);
    const brushedOuter = !ceramic && !goldCenter && center.toLowerCase() !== metal.toLowerCase();
    const span = outerW * 2 + centerW + gap * 2;
    const left = -span / 2;
    const c0 = left + outerW + gap;
    const c1 = c0 + centerW;
    const right = c1 + gap;
    return [
      { geo: endSegmentGeometry(left, left + outerW, height, CASE_R, 0.01, seated ? -0.06 : -0.12, seated ? 0.1 : 0.058), satin: brushedOuter, color: metal, ceramic: false },
      { geo: endSegmentGeometry(c0, c1, height, CASE_R, 0.01, seated ? -0.06 : -0.12, seated ? 0.1 : 0.058), satin: false, color: ceramic || goldCenter ? center : metal, ceramic },
      { geo: endSegmentGeometry(right, right + outerW, height, CASE_R, 0.01, seated ? -0.06 : -0.12, seated ? 0.1 : 0.058), satin: brushedOuter, color: metal, ceramic: false },
    ];
  }, [width, columns, centerFrac, ceramic, metal, center]);
  useEffect(() => () => parts.forEach((part) => part.geo.dispose()), [parts]);
  return (
    <group rotation={[0, 0, dir === 1 ? 0 : Math.PI]}>
      {columns === 3 ? (
        <mesh position={[0, CASE_R + 0.015, -0.02]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.012, 0.012, width * 0.9, 12]} />
          <meshStandardMaterial color={metal} metalness={0.7} roughness={0.28} />
        </mesh>
      ) : null}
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
              ? CLASP_CLEARANCE.butterfly
              : CLASP_MEET.plain
            : CLASP_CLEARANCE.tang;
  const maxDistance = Math.max(0.4, total - claspTrim);
  const jubileeRow = build.columns === 5 && !twoTone;
  const toneRails = build.columns === 5 && twoTone;
  const toneThree = twoTone && build.columns === 3;
  const fallback = build.columns === 5 ? 0.05 : build.columns === 3 ? 0.11 : 0.046;
  let along = jubileeRow
    ? 0.092
    : toneRails
      ? Math.max(TONE_ROW.along, Math.min(0.34, width * (build.pitch ?? 0.4)))
      : toneThree
        ? integrated && (build.pitch ?? 1) <= 0.22
          ? 0.18
          : Math.min(0.26, Math.max(0.2, width * 0.32))
        : ceramic && build.columns === 3
          ? Math.min(0.38, Math.max(0.28, width * 0.46))
          : build.pitch
            ? Math.min(fitted ? 0.28 : build.columns === 3 && !ceramic ? 0.2 : 0.16, Math.max(fitted ? 0.22 : build.columns === 3 && !ceramic ? 0.15 : 0.03, width * build.pitch * 0.86))
            : fallback;
  let thick = toneRails ? 0.02 : build.columns === 5 ? 0.046 : build.columns === 3 ? (ceramic ? 0.038 : twoTone ? 0.018 : 0.036) : 0.026;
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
  const pitch = flatCase
    ? along * 1.04
    : jubileeRow
      ? along * 1.2
      : toneRails
        ? along * 1.06
        : along * (ceramic ? 1.035 : fitted ? 0.97 : toneRails ? 1.02 : twoTone && build.columns === 3 ? (integrated && (build.pitch ?? 1) <= 0.22 ? 0.98 : 1.045) : build.columns === 3 && !ceramic ? 1.04 : build.pitch && build.pitch > 0.12 ? 1.02 : 1.0);
  const startY = endOuter > 0 ? endOuter : hugCase ? 0 : ceramic ? CASE_R + along * 0.9 : mouth.ry * (twoTone && build.columns === 5 ? 0.9 : twoTone && build.columns === 3 ? 1.0 : 1.08);
  let outerAt = flatCase ? along * 0.5 : 0;
  const length = curve.getLength();
  if (!flatCase) {
    const steps = ceramic ? 240 : 60;
    for (let step = 0; step <= steps; step++) {
      const distance = (length * step) / steps;
      const t = Math.min(0.98, Math.max(0.001, distance / length));
      const point = curve.getPointAt(t);
      if (ceramic) {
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
  while (outerAt < maxDistance && index < 120) {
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
      push(outerAt, center, twoTone ? along * 0.86 : along, 0, true, thick);
      push(outerAt, outer, along, step, false);
    } else {
      push(outerAt, width * 0.86, along, 0, true);
    }
    outerAt += pitch;
    index += 1;
  }
  if (ceramic && build.columns === 3 && !flatCase && links.length >= 3) {
    const gap = width * 0.014;
    const outer = width * 0.125;
    const center = width - outer * 2 - gap * 2;
    const step = center / 2 + outer / 2 + gap;
    const first = links[0];
    const q1 = new THREE.Quaternion(first.qx, first.qy, first.qz, first.qw);
    const t1 = new THREE.Vector3(0, 1, 0).applyQuaternion(q1).normalize();
    const b1 = new THREE.Vector3(first.x, first.y, first.z).addScaledVector(t1, -(first.along * 0.5 + along * 0.032));
    const b0 = new THREE.Vector3(0, dir * (CASE_R - 0.014), -0.044);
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
    links.unshift(
      { x: mid0.x, y: mid0.y, z: mid0.z, qx: turn0.x, qy: turn0.y, qz: turn0.z, qw: turn0.w, across: outer, along: span, thick, offset: -step, brushed: false },
      { x: mid0.x, y: mid0.y, z: mid0.z, qx: turn0.x, qy: turn0.y, qz: turn0.z, qw: turn0.w, across: center, along: span, thick, offset: 0, brushed: true },
      { x: mid0.x, y: mid0.y, z: mid0.z, qx: turn0.x, qy: turn0.y, qz: turn0.z, qw: turn0.w, across: outer, along: span, thick, offset: step, brushed: false },
    );
  }
  if (hugCase && links.length > 0) {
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
  }
  // Integrated bracelet: the end link is the lug. Seat it on the case rim and flare it to the chord in the photo.
  if (integrated && !ceramic && !fitted && build.columns === 3 && links.length >= 3) {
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
  } else if (integrated && !ceramic && build.columns === 3 && !flatCase && links.length >= 3) {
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
  } else if (!ceramic && build.columns === 3 && !flatCase && links.length >= 3) {
    const caseR = 0.745;
    for (let i = 0; i < 3; i++) {
      const link = links[i];
      const sign = Math.sign(link.y || dir);
      const inner = Math.abs(link.y) - link.along / 2;
      const covered = caseR - 0.02;
      if (inner > covered) link.y = sign * (covered + link.along / 2);
      if (link.z < -0.02) link.z = 0.0;
    }
  }
  // Seat the last row on a photo plate. A plain lock already sits on this same curve, so the end links are left on it.
  if (clasp === "butterfly" && hasClaspFace && links.length > 0) {
    let nearest = Infinity;
    for (const link of links) nearest = Math.min(nearest, Math.abs(link.y));
    const edge = CLASP_MEET.butterfly;
    for (const link of links) {
      if (Math.abs(link.y) > nearest + 0.02) continue;
      const turn = new THREE.Quaternion(link.qx, link.qy, link.qz, link.qw);
      const tangent = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
      if (Math.abs(tangent.y) < 0.2) continue;
      const faceY = link.y + tangent.y * (link.along / 2);
      const target = Math.sign(link.y || 1) * edge;
      const delta = Math.max(-0.05, Math.min(0.05, (target - faceY) / tangent.y));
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
        <meshStandardMaterial map={strapMap} color={leatherTone} roughness={0.72} metalness={0.04} side={THREE.DoubleSide} />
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

function bandGeometry(dir: 1 | -1, mouth: { rx: number; ry: number }, width: number, rounded = false, reach = 1) {
  const lip = mouth.ry;
  const far = 0.16 + reach * 1.04;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, dir * (lip + 0.02), -0.01),
    new THREE.Vector3(0, dir * (lip + far * 0.22), 0.008),
    new THREE.Vector3(0, dir * (lip + far * 0.62), 0),
    new THREE.Vector3(0, dir * (lip + far), -0.05 * reach),
  ]);
  const steps = reach < 0.45 ? 6 : rounded ? 36 : 22;
  const halfW = width / 2;
  const halfT = rounded ? 0.07 : 0.055;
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
  const caseEdge = (x: number) => {
    const nx = x / Math.max(mouth.rx, 0.001);
    const along = mouth.ry * Math.sqrt(Math.max(0, 1 - nx * nx));
    return dir * (along - 0.12);
  };
  for (let i = 0; i <= steps; i++) {
    const frame = frames[i];
    const v = dir === 1 ? 1 - i / steps : i / steps;
    for (const [s, n] of outline) {
      if (i <= 1) {
        const x = s * halfW * (i === 0 ? 1.04 : 0.98);
        const y = caseEdge(x) + dir * (i === 0 ? -0.02 : 0.06);
        positions.push(x, y, -0.05 + i * 0.03 + n * halfT * 0.25);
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
