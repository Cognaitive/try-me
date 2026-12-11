"use client";

import { Suspense, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  OrbitControls,
  Environment,
  Float,
  ContactShadows,
  useGLTF,
  useTexture,
} from "@react-three/drei";
import * as THREE from "three";
import { AssembledWatch, type WatchParts } from "@/components/tryme/assembledWatch";
import { orientGeneratedWatch } from "@/components/tryme/orientWatch";

const MODEL_URL = "/models/apple_watch_ultra_2.glb";
// Bump this when watch extraction rules change so an already-open preview
// rebuilds its parsed design instead of keeping the previous useWatchDesign state.
const WATCH_RULESET_REVISION = 47;
const TARGET_SIZE = 2.6;
const PHOTO_HEIGHT = 3.1;

export type WatchViews = {
  front: string;
  left: string;
  back: string;
  right: string;
};

const TURN_LABELS = ["Front", "Right", "Back", "Left"] as const;

function PhotoTurn({
  views,
  onSide,
  turn,
  dragging,
  held,
}: {
  views: WatchViews;
  onSide?: (side: string) => void;
  turn: RefObject<number>;
  dragging: RefObject<boolean>;
  held: RefObject<boolean>;
}) {
  const textures = useTexture([views.front, views.right, views.back, views.left]);
  const group = useRef<THREE.Group>(null);
  const nearMesh = useRef<THREE.Mesh>(null);
  const farMesh = useRef<THREE.Mesh>(null);
  const nearMat = useRef<THREE.MeshBasicMaterial>(null);
  const farMat = useRef<THREE.MeshBasicMaterial>(null);
  const onSideRef = useRef(onSide);
  const lastSide = useRef("");
  onSideRef.current = onSide;

  useLayoutEffect(() => {
    for (const tex of textures) {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
    }
  }, [textures]);

  useFrame((state, delta) => {
    if (!dragging.current && !held.current) turn.current += delta * 0.04;
    let unit = turn.current % 1;
    if (unit < 0) unit += 1;
    const scaled = unit * 4;
    const index = Math.floor(scaled) % 4;
    const next = (index + 1) % 4;
    const fade = scaled - Math.floor(scaled);
    const smooth = fade * fade * (3 - 2 * fade);
    const side = TURN_LABELS[smooth < 0.5 ? index : next];
    if (side !== lastSide.current) {
      lastSide.current = side;
      onSideRef.current?.(side);
    }
    showPhoto(nearMesh.current, nearMat.current, textures[index], 1 - smooth);
    showPhoto(farMesh.current, farMat.current, textures[next], smooth);
    group.current?.lookAt(state.camera.position);
  });

  return (
    <group ref={group}>
      <mesh ref={nearMesh}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial ref={nearMat} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={farMesh} position={[0, 0, 0.02]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial ref={farMat} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

function showPhoto(mesh: THREE.Mesh | null, material: THREE.MeshBasicMaterial | null, texture: THREE.Texture, opacity: number) {
  if (!mesh || !material) return;
  const image = texture.image as { width?: number; height?: number } | undefined;
  const aspect = image?.width && image?.height ? image.width / image.height : 1;
  mesh.scale.set(PHOTO_HEIGHT * aspect, PHOTO_HEIGHT, 1);
  material.map = texture;
  material.opacity = opacity;
  material.needsUpdate = true;
}

function LoadingWatch() {
  return (
    <mesh>
      <torusGeometry args={[0.7, 0.08, 12, 40]} />
      <meshStandardMaterial color="#7ee7ff" wireframe />
    </mesh>
  );
}

function WatchModel({ url, orient }: { url: string; orient: boolean }) {
  const { scene } = useGLTF(url);
  const ref = useRef<THREE.Group>(null);

  // Clone so the cached GLTF scene is never mutated across mounts.
  const model = useMemo(() => scene.clone(true), [scene]);

  // Center and scale every mesh the same way. Generated watches get an extra
  // upright pass first, while detached so the floating parent cannot bias it.
  // The stock sample keeps its authored pose.
  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;

    if (orient) {
      const parent = model.parent;
      parent?.remove(model);
      orientGeneratedWatch(model);
      model.updateMatrixWorld(true);
      const oriented = new THREE.Box3().setFromObject(model);
      const orientedSize = new THREE.Vector3();
      oriented.getSize(orientedSize);
      parent?.add(model);
      const orientedMax = Math.max(orientedSize.x, orientedSize.y, orientedSize.z) || 1;
      group.scale.setScalar(TARGET_SIZE / orientedMax);
      return;
    }

    // Reset before measuring. The effect can run again (Strict Mode, HMR)
    // and a leftover group scale would shrink the watch to a speck.
    group.scale.set(1, 1, 1);
    model.position.set(0, 0, 0);
    model.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxAxis = Math.max(size.x, size.y, size.z) || 1;
    model.position.set(-center.x, -center.y, -center.z);
    group.scale.setScalar(TARGET_SIZE / maxAxis);
  }, [model, orient]);

  return (
    <group ref={ref} rotation={[0.1, 0, 0]}>
      <primitive object={model} />
    </group>
  );
}

useGLTF.preload(MODEL_URL);

function FillWatch({ on }: { on: boolean }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls);

  useLayoutEffect(() => {
    const orbit = controls as { target?: THREE.Vector3; update?: () => void } | null;
    camera.position.set(on ? 0.72 : 0, on ? 0.16 : 0, on ? 4.65 : 5.2);
    camera.lookAt(0, 0, 0);
    orbit?.target?.set(0, 0, 0);
    orbit?.update?.();
  }, [on, camera, controls]);

  return null;
}

export default function WatchScene({
  autoRotate = true,
  modelUrl = MODEL_URL,
  views,
  parts,
  onSide,
  turn,
  dragging,
  held,
}: {
  autoRotate?: boolean;
  modelUrl?: string;
  views?: WatchViews;
  parts?: WatchParts | null;
  onSide?: (side: string) => void;
  turn?: RefObject<number>;
  dragging?: RefObject<boolean>;
  held?: RefObject<boolean>;
}) {
  const custom = modelUrl !== MODEL_URL;
  const photos = Boolean(views) && !parts;
  const orbitWide = Boolean(parts);
  const hasParts = Boolean(parts && (parts.front || parts.back || parts.side || parts.strip));

  return (
    <Canvas className="watch-scene" camera={{ position: [0, 0, 5.2], fov: 36 }} dpr={[1, 2]}>
      <ambientLight intensity={parts ? 0.9 : 0.6} />
      <directionalLight position={[4, 4, 5]} intensity={parts ? 1.55 : 2.2} color={parts ? "#f6f6f4" : "#bfe9ff"} />
      <directionalLight position={[-4, -2, 2]} intensity={parts ? 0.45 : 1.2} color={parts ? "#e8eef4" : "#e879f9"} />
      <FillWatch on={hasParts} />
      <Suspense fallback={<LoadingWatch />}>
        {hasParts && parts ? (
          <>
            <AssembledWatch key={`rules-${WATCH_RULESET_REVISION}`} parts={parts} />
            <ContactShadows position={[0, -1.45, 0]} opacity={0.45} scale={8} blur={2.4} far={4} color="#000000" />
            <Environment files="/hdri/potsdamer_platz_1k.hdr" />
          </>
        ) : views ? (
          <PhotoTurn
            key={`${views.front}|${views.right}|${views.back}|${views.left}`}
            views={views}
            onSide={onSide}
            turn={turn ?? { current: 0 }}
            dragging={dragging ?? { current: false }}
            held={held ?? { current: false }}
          />
        ) : (
          <>
            <Float speed={1.3} rotationIntensity={0.5} floatIntensity={0.9}>
              <WatchModel key={modelUrl} url={modelUrl} orient={custom} />
            </Float>
            <ContactShadows position={[0, -2.1, 0]} opacity={0.5} scale={9} blur={2.6} far={4} color="#000000" />
            <Environment files="/hdri/potsdamer_platz_1k.hdr" />
          </>
        )}
      </Suspense>
      {photos ? null : (
        <OrbitControls
          key={`orbit-${WATCH_RULESET_REVISION}-${orbitWide ? "parts" : "model"}`}
          makeDefault
          enablePan={false}
          enableZoom={custom || orbitWide}
          // Part assemblies need a stable front-facing default. Auto-rotation
          // eventually puts the wide strap in front of the case and hides the
          // dial, making the watch appear to disappear. Keep orbit manual for
          // uploads while preserving the sample model's ambient rotation.
          autoRotate={autoRotate && !orbitWide}
          autoRotateSpeed={parts ? 0.4 : 1.4}
          minDistance={parts ? 2.6 : 2.4}
          maxDistance={9}
          minPolarAngle={orbitWide ? 0.2 : Math.PI / 3}
          maxPolarAngle={orbitWide ? Math.PI - 0.2 : (2 * Math.PI) / 3}
        />
      )}
    </Canvas>
  );
}
