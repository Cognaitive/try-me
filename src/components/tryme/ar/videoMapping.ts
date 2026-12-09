import type { Landmark } from "./types";

export interface ObjectCoverLayout {
  scale: number;
  offsetX: number;
  offsetY: number;
}

/** Map a `<video object-cover>` frame into container pixel space. */
export function objectCoverLayout(
  containerW: number,
  containerH: number,
  videoW: number,
  videoH: number,
): ObjectCoverLayout {
  if (videoW <= 0 || videoH <= 0) {
    return { scale: 1, offsetX: 0, offsetY: 0 };
  }
  const scale = Math.max(containerW / videoW, containerH / videoH);
  const drawW = videoW * scale;
  const drawH = videoH * scale;
  return {
    scale,
    offsetX: (containerW - drawW) / 2,
    offsetY: (containerH - drawH) / 2,
  };
}

/**
 * MediaPipe landmark (normalized to the camera frame) → orthographic scene coords.
 * Matches CSS `object-cover` on the preview and optional horizontal mirror.
 */
export function landmarkToScene(
  landmark: Landmark,
  containerW: number,
  containerH: number,
  videoW: number,
  videoH: number,
  mirrorX: boolean,
): { x: number; y: number; z: number } {
  const w = Math.max(containerW, 1);
  const h = Math.max(containerH, 1);
  const { scale, offsetX, offsetY } = objectCoverLayout(w, h, videoW, videoH);

  const nx = mirrorX ? 1 - landmark.x : landmark.x;
  const px = nx * videoW * scale + offsetX;
  const py = landmark.y * videoH * scale + offsetY;

  return {
    x: px - w / 2,
    y: h / 2 - py,
    z: -landmark.z * w,
  };
}
