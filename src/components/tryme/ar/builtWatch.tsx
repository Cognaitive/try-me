"use client";

import { createRoot, type RootStore } from "@react-three/fiber";
import * as THREE from "three";
import { AssembledWatch, type WatchParts } from "@/components/tryme/assembledWatch";
import { readWatchDesign } from "@/components/tryme/watchDesign";

function hasPhoto(parts: WatchParts) {
  return Boolean(parts.front || parts.back || parts.side || parts.strip);
}

/** Copy the built watch out of the viewer tilt. Dial faces +Z. The wrist hole runs along +X. */
function seizeWatch(outer: THREE.Object3D) {
  const spun = outer.children[0] ?? outer;
  const clone = spun.clone(true);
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
      if ("map" in next && next.map instanceof THREE.Texture) {
        const map = next.map.clone();
        map.needsUpdate = true;
        next.map = map;
      }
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

/**
 * Build the same watch the 3D view just made from the uploaded photos,
 * and hand back a plain object the wrist renderer can place.
 */
export async function mountBuiltWatch(parts: WatchParts): Promise<THREE.Object3D> {
  if (!hasPhoto(parts)) throw new Error("no watch photos");
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const root = createRoot(canvas);
  let store: RootStore | null = null;
  try {
    await root.configure({
      frameloop: "never",
      size: { width: 32, height: 32, top: 0, left: 0 },
      dpr: 1,
      gl: { antialias: false, alpha: true, powerPreference: "low-power" },
    });
    store = root.render(<AssembledWatch parts={parts} />);
    await readWatchDesign(parts.front, parts.back, parts.side, parts.strip);
    const started = performance.now();
    let ready = false;
    while (performance.now() - started < 4000) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (watchReady(store.getState().scene, parts)) {
        ready = true;
        break;
      }
    }
    if (!ready) throw new Error("watch was not ready");
    const outer = store.getState().scene.children[0];
    if (!outer) throw new Error("watch was not ready");
    return seizeWatch(outer);
  } finally {
    const gl = store?.getState().gl;
    root.unmount();
    gl?.dispose();
  }
}
