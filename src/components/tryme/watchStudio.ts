import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { USDZExporter } from "three/examples/jsm/exporters/USDZExporter.js";

export type EngravingMaps = {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
};

let cachedBrushedMaps: EngravingMaps | null = null;

/**
 * Shared seamless horizontal hairline-brushed grain for satin stainless steel links,
 * lugs, and mid-cases. Generated once per browser session.
 */
export function getBrushedMetalMaps(): EngravingMaps | null {
  if (typeof document === "undefined") return null;
  if (cachedBrushedMaps) return cachedBrushedMaps;

  const size = 256;
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bumpCtx = bumpCanvas.getContext("2d");

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext("2d");

  if (!bumpCtx || !roughCtx) return null;

  const bumpData = bumpCtx.createImageData(size, size);
  const roughData = roughCtx.createImageData(size, size);

  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < size; y++) {
    const rowBias = (nextRand() - 0.5) * 34;
    for (let x = 0; x < size; x++) {
      const fine = Math.sin((x / size) * Math.PI * 6 + y * 0.4) * 8 + (nextRand() - 0.5) * 14;
      const b = Math.max(0, Math.min(255, Math.round(132 + rowBias + fine)));
      const r = Math.max(40, Math.min(220, Math.round(108 - rowBias * 0.65 - fine * 0.4)));
      const idx = (y * size + x) * 4;
      bumpData.data[idx] = b;
      bumpData.data[idx + 1] = b;
      bumpData.data[idx + 2] = b;
      bumpData.data[idx + 3] = 255;

      roughData.data[idx] = r;
      roughData.data[idx + 1] = r;
      roughData.data[idx + 2] = r;
      roughData.data[idx + 3] = 255;
    }
  }

  bumpCtx.putImageData(bumpData, 0, 0);
  roughCtx.putImageData(roughData, 0, 0);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  cachedBrushedMaps = { bumpMap, roughnessMap };
  return cachedBrushedMaps;
}

/**
 * Derive physical bump and roughness maps from a cropped metal or strap texture
 * so etched inscriptions, diver scales, and leather grain catch light realistically.
 */
export function createEngravingMaps(
  source: HTMLCanvasElement,
  repeat?: [number, number],
): EngravingMaps | null {
  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(source.width || 1, source.height || 1));
  const width = Math.max(16, Math.round((source.width || 64) * scale));
  const height = Math.max(16, Math.round((source.height || 64) * scale));

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext("2d", { willReadFrequently: true });

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext("2d", { willReadFrequently: true });

  if (!bumpCtx || !roughCtx) return null;

  bumpCtx.drawImage(source, 0, 0, width, height);
  const srcImg = bumpCtx.getImageData(0, 0, width, height);
  const src = srcImg.data;
  const lumas: number[] = [];
  for (let i = 0; i < src.length; i += 16) {
    lumas.push((src[i] + src[i + 1] + src[i + 2]) / 3);
  }
  lumas.sort((a, b) => a - b);
  const median = lumas[Math.floor(lumas.length * 0.55)] ?? 170;

  const bumpOut = bumpCtx.createImageData(width, height);
  const roughOut = roughCtx.createImageData(width, height);
  const bData = bumpOut.data;
  const rData = roughOut.data;

  for (let i = 0; i < src.length; i += 4) {
    const luma = (src[i] + src[i + 1] + src[i + 2]) / 3;
    // Etched dark strokes sink into the surface and become matte.
    const drop = Math.max(0, Math.min(1, (median - luma) / 72));
    const groove = Math.round(224 - drop * 196);
    const rough = Math.round(78 + drop * 155);

    bData[i] = groove;
    bData[i + 1] = groove;
    bData[i + 2] = groove;
    bData[i + 3] = 255;

    rData[i] = rough;
    rData[i + 1] = rough;
    rData[i + 2] = rough;
    rData[i + 3] = 255;
  }

  bumpCtx.putImageData(bumpOut, 0, 0);
  roughCtx.putImageData(roughOut, 0, 0);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  if (repeat) {
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(repeat[0], repeat[1]);
  }
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  if (repeat) {
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(repeat[0], repeat[1]);
  }
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  return { bumpMap, roughnessMap };
}

/**
 * Serialize the assembled Three.js watch hierarchy into a portable binary glTF 2.0 (.glb) asset
 * compatible with Google <model-viewer>, Three.js useGLTF, Blender, and mobile AR Quick Look.
 */
export async function exportWatchToGlb(root: THREE.Object3D): Promise<Blob> {
  root.updateMatrixWorld(true);
  const exporter = new GLTFExporter();
  const result = await exporter.parseAsync(root, {
    binary: true,
    onlyVisible: true,
    includeCustomExtensions: false,
  });
  if (!(result instanceof ArrayBuffer)) {
    throw new Error("Expected binary ArrayBuffer from GLTFExporter");
  }
  return new Blob([result], { type: "model/gltf-binary" });
}

/** iOS Quick Look and retail-style AR viewers (pairs with exportWatchToGlb). */
export async function exportWatchToUsdz(root: THREE.Object3D): Promise<Blob> {
  root.updateMatrixWorld(true);
  const exporter = new USDZExporter();
  const buffer = await exporter.parseAsync(root);
  return new Blob([buffer], { type: "model/vnd.usdz+zip" });
}

export type WatchSceneExport = {
  glb: () => Promise<Blob>;
  usdz: () => Promise<Blob>;
};

export function watchSceneExport(root: THREE.Object3D): WatchSceneExport {
  return {
    glb: () => exportWatchToGlb(root),
    usdz: () => exportWatchToUsdz(root),
  };
}
