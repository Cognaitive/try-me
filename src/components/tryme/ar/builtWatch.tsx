"use client";

import { createRoot, type RootStore } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AssembledWatch, type WatchParts } from "@/components/tryme/assembledWatch";
import { readWatchDesign } from "@/components/tryme/watchDesign";
import { WATCH_RULESET_REVISION } from "@/components/tryme/watchPhases";

function hasPhoto(parts: WatchParts) {
  return Boolean(parts.front || parts.back || parts.side || parts.strip);
}

function BakeStudioLights() {
  return (
    <>
      <ambientLight intensity={0.85} />
      <directionalLight position={[4, 5, 6]} intensity={1.5} color="#ffffff" />
      <directionalLight position={[-5, 2, 4]} intensity={0.75} color="#f0f4fa" />
      <directionalLight position={[0, -4, -6]} intensity={0.7} color="#dce8f4" />
      <hemisphereLight intensity={0.45} color="#ffffff" groundColor="#6a7280" />
    </>
  );
}

function stampBakeEnvironment(scene: THREE.Scene, gl: THREE.WebGLRenderer) {
  if (scene.environment) return;
  const pmrem = new THREE.PMREMGenerator(gl);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
}

function refreshCanvasTexture(texture: THREE.Texture) {
  const source = texture.image as HTMLCanvasElement | HTMLImageElement | undefined;
  if (source instanceof HTMLCanvasElement) {
    const next = new THREE.CanvasTexture(source);
    next.colorSpace = texture.colorSpace;
    next.flipY = texture.flipY;
    next.needsUpdate = true;
    return next;
  }
  const clone = texture.clone();
  clone.needsUpdate = true;
  return clone;
}

/** Copy the built watch out of the viewer tilt. Dial faces +Z. The wrist hole runs along +X. */
function seizeWatch(outer: THREE.Object3D) {
  const clone = outer.clone(true);
  clone.rotation.set(0, 0, 0);
  clone.position.set(0, 0, 0);
  clone.scale.set(1, 1, 1);
  clone.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry = mesh.geometry.clone();
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = list.map((material) => {
      const next = material.clone();
      if ("envMap" in next) next.envMap = null;
      if ("lightMap" in next) (next as THREE.MeshStandardMaterial).lightMap = null;
      if ("map" in next && next.map instanceof THREE.Texture) next.map = refreshCanvasTexture(next.map);
      if ("bumpMap" in next && next.bumpMap instanceof THREE.Texture) next.bumpMap = refreshCanvasTexture(next.bumpMap);
      if ("roughnessMap" in next && next.roughnessMap instanceof THREE.Texture) {
        next.roughnessMap = refreshCanvasTexture(next.roughnessMap);
      }
      next.needsUpdate = true;
      return next;
    });
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
  });
  clone.updateMatrixWorld(true);
  return clone;
}

function watchReady(scene: THREE.Scene, parts: WatchParts) {
  let meshes = 0;
  let photo = false;
  scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes += 1;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (list.some((material) => "map" in material && material.map instanceof THREE.Texture)) photo = true;
  });
  if (meshes < 4) return false;
  if (parts.front && !photo) return false;
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  return Math.max(size.x, size.y, size.z) > 0.4;
}

function findWatchRoot(scene: THREE.Scene) {
  let best: THREE.Object3D | null = null;
  let bestMeshes = 0;
  for (const child of scene.children) {
    let count = 0;
    child.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) count += 1;
    });
    if (count > bestMeshes) {
      bestMeshes = count;
      best = child;
    }
  }
  return best;
}

/**
 * Build the same watch the 3D view just made from the uploaded photos,
 * and hand back a plain object the wrist renderer can place.
 */
export async function mountBuiltWatch(parts: WatchParts): Promise<THREE.Object3D> {
  if (!hasPhoto(parts)) throw new Error("no watch photos");
  const design = await readWatchDesign(parts.front, parts.back, parts.side, parts.strip);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const root = createRoot(canvas);
  let store: RootStore | null = null;
  try {
    await root.configure({
      frameloop: "never",
      size: { width: 256, height: 256, top: 0, left: 0 },
      dpr: 1,
      gl: { antialias: true, alpha: true, powerPreference: "high-performance" },
    });
    store = root.render(
      <>
        <BakeStudioLights />
        <AssembledWatch key={`ar-bake-${WATCH_RULESET_REVISION}`} parts={parts} initialDesign={design} />
      </>,
    );
    let envStamped = false;
    const started = performance.now();
    let ready = false;
    while (performance.now() - started < 6000) {
      const state = store.getState();
      if (!envStamped) {
        stampBakeEnvironment(state.scene, state.gl);
        envStamped = true;
      }
      state.advance(performance.now());
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (watchReady(state.scene, parts)) {
        ready = true;
        break;
      }
    }
    if (!ready) throw new Error("watch was not ready");
    const outer = findWatchRoot(store.getState().scene);
    if (!outer) throw new Error("watch was not ready");
    return seizeWatch(outer);
  } finally {
    const gl = store?.getState().gl;
    root.unmount();
    gl?.dispose();
  }
}