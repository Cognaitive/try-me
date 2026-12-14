/**
 * Photo vs 3D match. Field testers only read extracted labels (kind, 3 columns,
 * a colour exists). This module reads pixels from the front photo, the dial
 * crop, and a 3D snapshot. A mismatch cannot pass.
 */

export type RgbaImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type DesignSnapshot = {
  kind: string;
  bezel: string;
  bezelFrac: number;
  lugStyle: string;
  depth: number;
  outline: boolean;
  braceletColumns: number;
  braceletPitch: number;
  dialColor: string;
  caseColor: string;
  bandColor: string;
  crownColor: string;
  date: boolean;
  diveBezel: boolean;
  meshBand?: boolean;
  caseBandSplit?: boolean;
};

export type VisualFault = {
  id: "case" | "bezel" | "dial" | "crown" | "lugs" | "bracelet";
  issue: string;
};

export type VisualMatchResult = {
  ok: boolean;
  faults: VisualFault[];
  /** Report only. The first extract is not rebuilt from this flag. */
  keepExtract?: boolean;
  photo: {
    diveBezel: boolean;
    lugs: boolean;
    oysterLinks: boolean;
  };
};

type Ring = { luma: number; chroma: number; n: number };

function lumaAt(data: Uint8ClampedArray, index: number) {
  return (data[index] + data[index + 1] + data[index + 2]) / 3;
}

function chromaAt(data: Uint8ClampedArray, index: number) {
  return Math.max(data[index], data[index + 1], data[index + 2]) - Math.min(data[index], data[index + 1], data[index + 2]);
}

function sample(img: RgbaImage, x: number, y: number) {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= img.width || py >= img.height) return null;
  const index = (py * img.width + px) * 4;
  if (img.data[index + 3] < 16) return null;
  return index;
}

function ringStats(img: RgbaImage, cx: number, cy: number, radius: number, inner: number, outer: number): Ring {
  let luma = 0;
  let chroma = 0;
  let n = 0;
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2;
    for (const t of [inner, (inner + outer) / 2, outer]) {
      const index = sample(img, cx + Math.cos(angle) * radius * t, cy + Math.sin(angle) * radius * t);
      if (index == null) continue;
      luma += lumaAt(img.data, index);
      chroma += chromaAt(img.data, index);
      n += 1;
    }
  }
  if (!n) return { luma: 0, chroma: 0, n: 0 };
  return { luma: luma / n, chroma: chroma / n, n };
}

/**
 * Soft studio contact shadow: gray, low texture, and a luma ramp toward the
 * sheet. Steel, mesh, leather, and painted dials stay. Mutates alpha in place.
 */
export function peelContactShadow(img: RgbaImage, sheetLuma = 240) {
  const { width, height, data } = img;
  if (width < 8 || height < 8) return img;
  const luma = (index: number) => (data[index] + data[index + 1] + data[index + 2]) / 3;
  const chroma = (index: number) =>
    Math.max(data[index], data[index + 1], data[index + 2]) - Math.min(data[index], data[index + 1], data[index + 2]);
  const rippleAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    const here = luma(index);
    let sum = 0;
    let n = 0;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [2, 0],
      [0, 2],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = (ny * width + nx) * 4;
      if (data[ni + 3] < 128) continue;
      sum += Math.abs(here - luma(ni));
      n += 1;
    }
    return n ? sum / n : 0;
  };
  const leather = (index: number) => {
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const tone = (red + green + blue) / 3;
    return tone > 28 && tone < 122 && red < 162 && red > green * 1.24 && green > blue + 6;
  };
  const shadow = (index: number) => {
    if (data[index + 3] < 128) return false;
    if (leather(index)) return false;
    const tone = luma(index);
    const spread = chroma(index);
    if (spread > 26) return false;
    const x = (index / 4) % width;
    const y = Math.floor(index / 4 / width);
    if (rippleAt(x, y) > 10) return false;
    if (tone >= 210 && spread < 18) return true;
    let lighter = false;
    let darker = false;
    let trans = 0;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
        trans += 1;
        continue;
      }
      const ni = (ny * width + nx) * 4;
      if (data[ni + 3] < 128) {
        trans += 1;
        continue;
      }
      const other = luma(ni);
      if (other > tone + 6) lighter = true;
      if (other < tone - 6) darker = true;
    }
    const paleHalo = trans > 0 && tone >= 204 && spread < 16;
    if (!lighter && !darker && !paleHalo) return false;
    return tone > 48 && tone < sheetLuma - 14 && spread < 20;
  };
  const visited = new Uint8Array(width * height);
  const queue: number[] = [];
  const push = (at: number) => {
    if (at < 0 || at >= width * height || visited[at]) return;
    queue.push(at);
  };
  for (let x = 0; x < width; x += 1) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    push(y * width);
    push(y * width + width - 1);
  }
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      if (data[(y * width + x) * 4 + 3] < 128) push(y * width + x);
    }
  }
  while (queue.length) {
    const at = queue.pop() as number;
    if (visited[at]) continue;
    visited[at] = 1;
    const index = at * 4;
    const x = at % width;
    const y = (at - x) / width;
    const step = () => {
      if (x > 0) push(at - 1);
      if (x + 1 < width) push(at + 1);
      if (y > 0) push(at - width);
      if (y + 1 < height) push(at + width);
    };
    if (data[index + 3] < 128) {
      step();
      continue;
    }
    if (!shadow(index)) continue;
    data[index + 3] = 0;
    step();
  }
  return img;
}

/** Largest foreground disc. White sheets and dark 3D backdrops are ignored. */
export function findWatchDisc(img: RgbaImage) {
  const { width, height, data } = img;
  let sx = 0;
  let sy = 0;
  let n = 0;
  const fg: number[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      if (data[index + 3] < 16) continue;
      const luma = lumaAt(data, index);
      const chroma = chromaAt(data, index);
      const whiteSheet = luma > 236 && chroma < 14;
      const darkStage = luma < 18 && chroma < 10;
      if (whiteSheet || darkStage) continue;
      sx += x;
      sy += y;
      n += 1;
      fg.push(x, y);
    }
  }
  if (n < 40) return { cx: width / 2, cy: height / 2, radius: Math.min(width, height) * 0.28 };
  const cx = sx / n;
  const cy = sy / n;
  const distances: number[] = [];
  for (let i = 0; i < fg.length; i += 2) {
    distances.push(Math.hypot(fg[i] - cx, fg[i + 1] - cy));
  }
  distances.sort((a, b) => a - b);
  const radius = distances[Math.floor(distances.length * 0.72)] ?? Math.min(width, height) * 0.28;
  return { cx, cy, radius: Math.max(8, radius) };
}

function bezelSectorHit(img: RgbaImage, cx: number, cy: number, radius: number, angle: number, inner: number, outer: number) {
  let dark = 0;
  let gold = 0;
  let n = 0;
  for (let t = inner; t <= outer; t += 0.04) {
    const index = sample(img, cx + Math.cos(angle) * radius * t, cy + Math.sin(angle) * radius * t);
    if (index == null) continue;
    n += 1;
    const red = img.data[index];
    const green = img.data[index + 1];
    const blue = img.data[index + 2];
    const luma = (red + green + blue) / 3;
    const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
    if (luma < 92 && chroma < 55) dark += 1;
    else if (red > 140 && red > blue + 20 && green > 90 && red - green < 90 && chroma > 36 && luma > 90) gold += 1;
  }
  if (n < 2) return false;
  return dark + gold >= Math.max(2, n * 0.35);
}

/** Share of 24 sectors around the dive bezel that are black or gold insert, not the face paint or empty. */
export function bezelCircleCoverage(img: RgbaImage, disc = findWatchDisc(img), inner = 0.7, outer = 0.88) {
  let hits = 0;
  const sectors = 24;
  for (let i = 0; i < sectors; i++) {
    if (bezelSectorHit(img, disc.cx, disc.cy, disc.radius, (i / sectors) * Math.PI * 2, inner, outer)) hits += 1;
  }
  return hits / sectors;
}

export function bezelIsCompleteCircle(img: RgbaImage, disc = findWatchDisc(img)) {
  return bezelCircleCoverage(img, disc, 0.7, 0.88) >= 0.75;
}

/** Bezel crop canvas: a full ring around the hole, not a 180° or half-width arc. */
export function bezelTextureIsCompleteCircle(img: RgbaImage) {
  const disc = { cx: img.width / 2, cy: img.height / 2, radius: Math.min(img.width, img.height) / 2 - 2 };
  return bezelCircleCoverage(img, disc, 0.76, 0.94) >= 0.75;
}

/** Photo bezel is a full 360° ring; the 3D only has black on part of that circle. */
export function bezelDrawnHalfway(photo: RgbaImage, render: RgbaImage) {
  const photoDisc = findWatchDisc(photo);
  const renderDisc = findWatchDisc(render);
  const photoCover = bezelCircleCoverage(photo, photoDisc, 0.7, 0.88);
  if (photoCover < 0.75) return false;
  const renderCover = bezelCircleCoverage(render, renderDisc, 0.7, 0.88);
  if (renderCover < 0.6 || renderCover < photoCover - 0.22) return true;
  const photoInner = bezelCircleCoverage(photo, photoDisc, 0.68, 0.78);
  const renderInner = bezelCircleCoverage(render, renderDisc, 0.68, 0.78);
  return photoInner >= 0.7 && renderInner < 0.45;
}

/** Circular case/dial in the photo, not a stadium or square head. */
export function hasRoundWatchFace(img: RgbaImage) {
  const { width, height, data } = img;
  const minDim = Math.min(width, height);
  const pixel = (x: number, y: number) => {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= width || py >= height) return "empty";
    const index = (py * width + px) * 4;
    if (data[index + 3] < 16) return "empty";
    const luma = lumaAt(data, index);
    const chroma = chromaAt(data, index);
    if (luma > 236 && chroma < 14) return "empty";
    if (luma < 18 && chroma < 10) return "empty";
    return "metal";
  };
  let best = 0;
  for (let cy = Math.round(height * 0.28); cy <= Math.round(height * 0.72); cy += 4) {
    for (let cx = Math.round(width * 0.22); cx <= Math.round(width * 0.78); cx += 4) {
      for (let r = Math.round(minDim * 0.16); r <= Math.round(minDim * 0.4); r += 3) {
        let inner = 0;
        let edge = 0;
        let n = 0;
        for (let i = 0; i < 24; i++) {
          const angle = (i / 24) * Math.PI * 2;
          const ca = Math.cos(angle);
          const sa = Math.sin(angle);
          n += 1;
          const core = pixel(cx + ca * r * 0.5, cy + sa * r * 0.5);
          if (core === "metal" || sample(img, cx + ca * r * 0.5, cy + sa * r * 0.5) != null) inner += 1;
          const inn = pixel(cx + ca * r * 0.92, cy + sa * r * 0.92);
          const out = pixel(cx + ca * r * 1.16, cy + sa * r * 1.16);
          if (inn === "metal" && out !== "metal") edge += 1;
        }
        if (n < 20 || inner / n < 0.7) continue;
        const score = edge / n;
        if (score > best) best = score;
      }
    }
  }
  return best >= 0.38;
}

/** Dark disc at 12, or slim hands, on a lighter face. A blank gold slab has neither. */
export function photoHasDialMarks(img: RgbaImage, disc = findWatchDisc(img)) {
  for (const scale of [0.68, 0.82, 1]) {
    const r = disc.radius * scale;
    const face = regionMean(img, disc.cx, disc.cy, r, 0.16, 0.4);
    if (face.n < 10 || face.luma < 80) continue;
    for (const t of [0.5, 0.58, 0.66]) {
      const dot = regionMean(img, disc.cx, disc.cy - r * t, r * 0.12, 0.08, 0.95);
      if (dot.n >= 4 && dot.luma < 82 && face.luma - dot.luma > 36) return true;
    }
    let dark = 0;
    let n = 0;
    for (let u = 0.12; u <= 0.62; u += 0.05) {
      for (const angle of [0.35, 0.55, 3.5, 3.7]) {
        const index = sample(img, disc.cx + Math.cos(angle) * r * u, disc.cy + Math.sin(angle) * r * u);
        if (index == null) continue;
        n += 1;
        if (lumaAt(img.data, index) < face.luma - 28) dark += 1;
      }
    }
    if (n >= 10 && dark / n >= 0.22) return true;
  }
  return false;
}

/** 3D face is one flat colour with no markers, hands, or museum disc. */
export function renderFaceIsBlank(img: RgbaImage, disc = findWatchDisc(img)) {
  const inner = ringStats(img, disc.cx, disc.cy, disc.radius, 0.18, 0.48);
  const mid = ringStats(img, disc.cx, disc.cy, disc.radius, 0.5, 0.72);
  if (inner.n < 12 || mid.n < 12) return false;
  if (photoHasDialMarks(img, disc)) return false;
  return Math.abs(inner.luma - mid.luma) < 16 && Math.abs(inner.chroma - mid.chroma) < 14;
}

/** True when the inner face is coloured and a dark ring sits around it (dive bezel). */
export function hasDiveBezelRing(img: RgbaImage, disc = findWatchDisc(img)) {
  const face = ringStats(img, disc.cx, disc.cy, disc.radius, 0.28, 0.48);
  const bezel = ringStats(img, disc.cx, disc.cy, disc.radius, 0.7, 0.86);
  if (face.n < 20 || bezel.n < 20) return false;
  return face.chroma > 28 && face.luma > 70 && bezel.luma < face.luma - 40 && bezel.luma < 90;
}

/** True when the outer chapter / marker ring was cropped off the dial face. */
export function dialOuterChapterCut(img: RgbaImage) {
  const disc = { cx: img.width / 2, cy: img.height / 2, radius: Math.min(img.width, img.height) / 2 - 2 };
  const mid = ringStats(img, disc.cx, disc.cy, disc.radius, 0.72, 0.84);
  const rim = ringStats(img, disc.cx, disc.cy, disc.radius, 0.9, 0.98);
  if (mid.n < 12 || rim.n < 12) return false;
  return mid.luma > 90 && mid.chroma > 20 && rim.luma < mid.luma - 40;
}

/** True when a dial texture still contains that dark outer ring. */
export function dialTextureIncludesBezel(img: RgbaImage) {
  const disc = { cx: img.width / 2, cy: img.height / 2, radius: Math.min(img.width, img.height) / 2 - 2 };
  const face = ringStats(img, disc.cx, disc.cy, disc.radius, 0.28, 0.5);
  const rim = ringStats(img, disc.cx, disc.cy, disc.radius, 0.82, 0.96);
  if (face.n < 16 || rim.n < 16) return false;
  return face.chroma > 24 && rim.luma < face.luma - 36 && rim.luma < 85;
}

/**
 * A second bezel or crop edge drawn on the face. The photo dial is one painted
 * disc; a dark circular seam or a dark-then-light ring is a ghost overlay.
 */
export function dialHasGhostRing(img: RgbaImage) {
  const disc = { cx: img.width / 2, cy: img.height / 2, radius: Math.min(img.width, img.height) / 2 - 2 };
  const inner = ringStats(img, disc.cx, disc.cy, disc.radius, 0.34, 0.5);
  const mid = ringStats(img, disc.cx, disc.cy, disc.radius, 0.62, 0.74);
  const outer = ringStats(img, disc.cx, disc.cy, disc.radius, 0.84, 0.95);
  if (inner.n < 12 || mid.n < 12 || outer.n < 12) return false;
  if (mid.luma < inner.luma - 22 && outer.luma > mid.luma + 10) return true;
  if (outer.luma < inner.luma - 26 && outer.chroma + 8 < inner.chroma) return true;
  return false;
}

/** Photo face still painted where the 3D has a dark gutter inside the bezel. */
export function dialLeavesBezelGap(photo: RgbaImage, render: RgbaImage) {
  if (!hasDiveBezelRing(photo)) return false;
  const photoDisc = findWatchDisc(photo);
  const renderDisc = findWatchDisc(render);
  const photoMid = ringStats(photo, photoDisc.cx, photoDisc.cy, photoDisc.radius, 0.54, 0.66);
  const renderMid = ringStats(render, renderDisc.cx, renderDisc.cy, renderDisc.radius, 0.54, 0.66);
  if (photoMid.n < 12 || renderMid.n < 12) return false;
  return photoMid.chroma > 26 && photoMid.luma > 80 && renderMid.luma < photoMid.luma - 28 && renderMid.chroma < photoMid.chroma - 12;
}

/** Thin circular overlay on the inner face. A real dive dial is one painted disc. */
export function renderHasGhostCircleOnFace(img: RgbaImage) {
  const disc = findWatchDisc(img);
  const lumas: number[] = [];
  for (let r = 0.28; r <= 0.62; r += 0.02) {
    const band = ringStats(img, disc.cx, disc.cy, disc.radius, r, r + 0.02);
    if (band.n >= 8) lumas.push(band.luma);
  }
  if (lumas.length < 8) return false;
  for (let i = 2; i < lumas.length - 2; i++) {
    const left = (lumas[i - 2] + lumas[i - 1]) / 2;
    const right = (lumas[i + 1] + lumas[i + 2]) / 2;
    if (lumas[i] < left - 14 && lumas[i] < right - 14) return true;
  }
  return false;
}

function steelAt(img: RgbaImage, x: number, y: number) {
  const index = sample(img, x, y);
  if (index == null) return false;
  const luma = lumaAt(img.data, index);
  const chroma = chromaAt(img.data, index);
  return luma > 70 && luma < 220 && chroma < 42;
}

export function hasLugHorns(img: RgbaImage, disc = findWatchDisc(img)) {
  let hits = 0;
  for (const dir of [-1, 1]) {
    let steel = 0;
    for (const t of [1.06, 1.12, 1.18, 1.24]) {
      const x = disc.cx;
      const y = disc.cy + dir * disc.radius * t;
      if (steelAt(img, x, y)) steel += 1;
      if (steelAt(img, x - disc.radius * 0.18, y)) steel += 1;
      if (steelAt(img, x + disc.radius * 0.18, y)) steel += 1;
    }
    if (steel >= 3) hits += 1;
  }
  return hits >= 1;
}

/** Count sharp luma steps on a row under the case. Oyster links have many; bricks have few. */
export function braceletEdgeCount(img: RgbaImage, disc = findWatchDisc(img)) {
  const y = Math.round(disc.cy + disc.radius * 1.35);
  if (y < 2 || y >= img.height - 2) return 0;
  const x0 = Math.max(2, Math.round(disc.cx - disc.radius * 0.7));
  const x1 = Math.min(img.width - 3, Math.round(disc.cx + disc.radius * 0.7));
  let edges = 0;
  let prev = -1;
  for (let x = x0; x <= x1; x += 1) {
    const index = sample(img, x, y);
    if (index == null) continue;
    const luma = lumaAt(img.data, index);
    if (prev >= 0 && Math.abs(luma - prev) > 22) edges += 1;
    prev = luma;
  }
  return edges;
}

type RgbMean = { r: number; g: number; b: number; luma: number; chroma: number; n: number };

function regionMean(img: RgbaImage, cx: number, cy: number, radius: number, inner: number, outer: number): RgbMean {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2;
    for (const t of [inner, (inner + outer) / 2, outer]) {
      const index = sample(img, cx + Math.cos(angle) * radius * t, cy + Math.sin(angle) * radius * t);
      if (index == null) continue;
      r += img.data[index];
      g += img.data[index + 1];
      b += img.data[index + 2];
      n += 1;
    }
  }
  if (!n) return { r: 0, g: 0, b: 0, luma: 0, chroma: 0, n: 0 };
  r /= n;
  g /= n;
  b /= n;
  return { r, g, b, luma: (r + g + b) / 3, chroma: Math.max(r, g, b) - Math.min(r, g, b), n };
}

function hexMean(hex: string): RgbMean | null {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  if (!Number.isFinite(value)) return null;
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return { r, g, b, luma: (r + g + b) / 3, chroma: Math.max(r, g, b) - Math.min(r, g, b), n: 1 };
}

function hueDeg(c: RgbMean) {
  if (c.chroma < 18) return null;
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

function hueDelta(a: number, b: number) {
  return Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
}

function isGold(c: RgbMean) {
  return c.r > c.b + 24 && c.r > 140 && c.chroma > 28;
}

function isOrangePaint(c: RgbMean) {
  return c.r > 150 && c.r > c.b + 28 && c.g > 40 && hueDeg(c) != null && hueDelta(hueDeg(c) ?? 0, 24) < 28;
}

/** Paint (dial) or metal (case/band) sampled from the photo must match the built colour. */
export function colorsMatch(photo: RgbMean, built: RgbMean, kind: "paint" | "metal") {
  if (photo.n < 8 || built.n < 1) return false;
  if (isGold(photo) !== isGold(built) && Math.abs(photo.chroma - built.chroma) > 18) return false;
  const photoHue = hueDeg(photo);
  const builtHue = hueDeg(built);
  if (kind === "paint") {
    if (photoHue != null && builtHue != null) return hueDelta(photoHue, builtHue) < 22 && Math.abs(photo.luma - built.luma) < 72;
    return Math.abs(photo.luma - built.luma) < 40 && Math.abs(photo.chroma - built.chroma) < 28;
  }
  if (photoHue != null && builtHue != null && photo.chroma > 28 && built.chroma > 28) {
    return hueDelta(photoHue, builtHue) < 28 && Math.abs(photo.luma - built.luma) < 70;
  }
  return Math.abs(photo.luma - built.luma) < 58 && Math.abs((photo.r - photo.b) - (built.r - built.b)) < 36;
}

function caseSideWidth(img: RgbaImage, disc = findWatchDisc(img)) {
  let width = 0;
  const y = disc.cy;
  for (let t = 0.98; t <= 1.22; t += 0.01) {
    const x = disc.cx + disc.radius * t;
    if (steelAt(img, x, y)) width += 1;
    else if (t > 1.02 && width > 0) break;
  }
  return width / Math.max(1, disc.radius);
}

export function matchWatchVisual(input: {
  photo?: RgbaImage | null;
  render?: RgbaImage | null;
  dial?: RgbaImage | null;
  design?: DesignSnapshot | null;
}): VisualMatchResult {
  const faults: VisualFault[] = [];
  const photoDisc = input.photo ? findWatchDisc(input.photo) : null;
  const photoDive = input.photo && photoDisc ? hasDiveBezelRing(input.photo, photoDisc) : false;
  const photoRound = input.photo ? hasRoundWatchFace(input.photo) : false;
  const photoMarks = input.photo && photoDisc ? photoHasDialMarks(input.photo, photoDisc) : false;
  const photoLugs = input.photo && photoDisc ? hasLugHorns(input.photo, photoDisc) : false;
  const photoEdges = input.photo && photoDisc ? braceletEdgeCount(input.photo, photoDisc) : 0;
  const photoOyster = photoEdges >= 7;

  if (photoRound && input.design?.outline) {
    faults.push({
      id: "case",
      issue: "the 3D case is a photo silhouette. The photo is a round watch",
    });
  }
  if (photoRound && input.design && input.design.kind !== "round" && input.design.kind !== "chrono") {
    faults.push({
      id: "case",
      issue: `the photo is a round watch. The 3D is a ${input.design.kind} case`,
    });
  }
  if (photoMarks && input.design && !input.dial && !input.design.diveBezel) {
    faults.push({
      id: "dial",
      issue: "the photo has a dial with markers or hands. The 3D face is blank",
    });
  }

  if (input.dial && dialOuterChapterCut(input.dial)) {
    faults.push({
      id: "dial",
      issue: "the inner circle on the dial is cut. Hour markers and the chapter must sit fully inside the face",
    });
  } else if (input.dial && (dialTextureIncludesBezel(input.dial) || dialHasGhostRing(input.dial))) {
    faults.push({
      id: "dial",
      issue: "the dial is not the face in the photo. It still has a bezel ring or a ghost circle on the face",
    });
    faults.push({
      id: "bezel",
      issue: "the dive bezel was pasted onto the dial instead of being a separate ring on the case",
    });
  } else if (photoDive && input.design && input.design.bezelFrac > 0.74) {
    faults.push({
      id: "bezel",
      issue: "the photo has a dark dive bezel around an inner dial. The 3D still treats the whole front as the face",
    });
    faults.push({
      id: "dial",
      issue: "dial width still covers the bezel. Crop only the inner face",
    });
  }

  if (photoLugs && input.design?.lugStyle === "integrated") {
    faults.push({
      id: "lugs",
      issue: "the photo has lug horns the bracelet meets. The 3D read them as an integrated case",
    });
  }

  if (photoOyster && input.design && input.design.braceletColumns === 3 && input.design.braceletPitch > 0.18) {
    faults.push({
      id: "bracelet",
      issue: "the photo is a slim oyster 3-link. The 3D links are bricks",
    });
  }

  if (input.design?.outline && photoDive) {
    faults.push({
      id: "case",
      issue: "the case is a photo silhouette disc. The photo is a thick sports case with lugs",
    });
  }

  if (input.photo && photoDisc && input.design) {
    const photoDial = regionMean(input.photo, photoDisc.cx, photoDisc.cy, photoDisc.radius, 0.28, 0.5);
    const photoBezel = regionMean(input.photo, photoDisc.cx, photoDisc.cy, photoDisc.radius, 0.72, 0.86);
    const photoCase = regionMean(input.photo, photoDisc.cx, photoDisc.cy, photoDisc.radius, 0.92, 1.02);
    const photoBand = regionMean(input.photo, photoDisc.cx, photoDisc.cy + photoDisc.radius * 1.32, photoDisc.radius * 0.55, 0.2, 0.85);
    const photoCrown = regionMean(input.photo, photoDisc.cx + photoDisc.radius * 1.12, photoDisc.cy, photoDisc.radius * 0.22, 0.2, 0.9);
    const dialHex = hexMean(input.design.dialColor);
    const caseHex = hexMean(input.design.caseColor);
    const bandHex = hexMean(input.design.bandColor);
    const crownHex = hexMean(input.design.crownColor);
    if (photoDial.n >= 16 && dialHex && !colorsMatch(photoDial, dialHex, "paint")) {
      faults.push({
        id: "dial",
        issue: `dial colour ${input.design.dialColor} does not match the face in the photo`,
      });
    }
    if (photoDive && photoBezel.n >= 16 && photoDial.n >= 16 && !(photoBezel.luma < photoDial.luma - 28 && photoBezel.luma < 100)) {
      faults.push({
        id: "bezel",
        issue: "the photo dive bezel is a dark ring. The built bezel colour does not match that ring",
      });
    }
    if (photoCase.n >= 16 && caseHex && !colorsMatch(photoCase, caseHex, "metal")) {
      faults.push({
        id: "case",
        issue: `case colour ${input.design.caseColor} does not match the metal in the photo`,
      });
    }
    const bandFromPhoto = input.design.meshBand || input.design.braceletColumns > 0;
    if (bandFromPhoto && photoBand.n >= 12 && bandHex && !colorsMatch(photoBand, bandHex, "metal")) {
      faults.push({
        id: "bracelet",
        issue: `bracelet colour ${input.design.bandColor} does not match the band in the photo`,
      });
    }
    if (
      input.design.caseBandSplit &&
      caseHex &&
      bandHex &&
      Math.hypot(caseHex.r - bandHex.r, caseHex.g - bandHex.g, caseHex.b - bandHex.b) < 28
    ) {
      faults.push({
        id: "bracelet",
        issue: `case and band colours are the same (${input.design.caseColor}). The photo shows two metals`,
      });
      faults.push({
        id: "case",
        issue: `case metal matches the mesh band. The photo shows a separate case colour`,
      });
    }
    if (
      input.design.meshBand &&
      photoCase.n >= 16 &&
      photoBand.n >= 12 &&
      caseHex &&
      bandHex &&
      Math.hypot(photoCase.r - photoBand.r, photoCase.g - photoBand.g, photoCase.b - photoBand.b) > 36 &&
      Math.hypot(caseHex.r - bandHex.r, caseHex.g - bandHex.g, caseHex.b - bandHex.b) < 32
    ) {
      faults.push({
        id: "bracelet",
        issue: `mesh band colour ${input.design.bandColor} does not match the band wire in the photo`,
      });
    }
    if (photoCrown.n >= 10 && crownHex && (isGold(photoCrown) || photoCrown.chroma > 22) && !colorsMatch(photoCrown, crownHex, "metal")) {
      faults.push({
        id: "crown",
        issue: `crown colour ${input.design.crownColor} does not match the crown in the photo`,
      });
    }
  }

  if (input.render && input.photo && photoDisc) {
    const renderDisc = findWatchDisc(input.render);
    const renderEdges = braceletEdgeCount(input.render, renderDisc);
    const renderLugs = hasLugHorns(input.render, renderDisc);
    const side = caseSideWidth(input.render, renderDisc);
    const renderDial = regionMean(input.render, renderDisc.cx, renderDisc.cy, renderDisc.radius, 0.28, 0.5);
    const photoDial = regionMean(input.photo, photoDisc.cx, photoDisc.cy, photoDisc.radius, 0.28, 0.5);
    if (photoOyster && renderEdges > 0 && renderEdges <= 4) {
      faults.push({
        id: "bracelet",
        issue: "the 3D bracelet is a few large bricks. The photo shows many slim links meeting the case",
      });
    }
    if (photoLugs && !renderLugs) {
      faults.push({
        id: "lugs",
        issue: "the 3D has no lug horns. The photo shows steel lugs at 12 and 6 that the bracelet meets",
      });
    }
    if (photoDive && side < 0.03) {
      faults.push({
        id: "case",
        issue: "the 3D case is a thin disc. The photo is a thick sports case with a dive bezel",
      });
    }
    if (photoDial.n >= 16 && renderDial.n >= 16 && !colorsMatch(photoDial, renderDial, "paint")) {
      faults.push({
        id: "dial",
        issue: "the 3D dial colour does not match the dial in the photo",
      });
    }
    if (input.design?.caseBandSplit && input.design?.meshBand) {
      const renderCase = regionMean(input.render, renderDisc.cx, renderDisc.cy, renderDisc.radius, 0.9, 1.04);
      const renderBand = regionMean(
        input.render,
        renderDisc.cx,
        renderDisc.cy + renderDisc.radius * 1.28,
        renderDisc.radius * 0.5,
        0.22,
        0.82,
      );
      if (
        renderCase.n >= 12 &&
        renderBand.n >= 12 &&
        Math.hypot(renderCase.r - renderBand.r, renderCase.g - renderBand.g, renderCase.b - renderBand.b) < 34
      ) {
        faults.push({
          id: "bracelet",
          issue: "the 3D case and mesh band render as one colour. The photo shows two metals",
        });
      }
    }
    if (photoMarks && renderFaceIsBlank(input.render, renderDisc)) {
      faults.push({
        id: "dial",
        issue: "the photo dial has a marker disc and hands. The 3D face is a blank slab",
      });
    }
    const renderFace = ringStats(input.render, renderDisc.cx, renderDisc.cy, renderDisc.radius, 0.32, 0.44);
    const renderSeam = ringStats(input.render, renderDisc.cx, renderDisc.cy, renderDisc.radius, 0.5, 0.58);
    if (
      (renderFace.n >= 12 && renderSeam.n >= 12 && renderSeam.luma < renderFace.luma - 20) ||
      renderHasGhostCircleOnFace(input.render)
    ) {
      faults.push({
        id: "dial",
        issue: "the 3D dial has a ghost circle on the face. The photo dial is a single disc",
      });
    }
    if (dialLeavesBezelGap(input.photo, input.render)) {
      faults.push({
        id: "dial",
        issue: "the 3D dial does not fill the bezel opening. The photo face goes to the inner bezel",
      });
    }
    if (photoDive) {
      const renderBezel = regionMean(input.render, renderDisc.cx, renderDisc.cy, renderDisc.radius, 0.7, 0.86);
      if (renderBezel.n >= 12 && photoDial.n >= 16 && renderBezel.luma > 80 && colorsMatch(photoDial, renderBezel, "paint")) {
        faults.push({
          id: "bezel",
          issue: "the 3D bezel is the dial colour. The photo is a dark dive bezel around the face",
        });
      }
      if (bezelDrawnHalfway(input.photo, input.render)) {
        faults.push({
          id: "bezel",
          issue: "the black dive bezel is a complete circle in the photo. The 3D only draws it halfway",
        });
      }
    }
  }

  if (!input.photo) {
    faults.push({ id: "case", issue: "front photo was not sent, so the 3D cannot be matched part by part" });
  }

  const unique: VisualFault[] = [];
  const seen = new Set<string>();
  for (const fault of faults) {
    const key = `${fault.id}:${fault.issue}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(fault);
  }

  return {
    ok: unique.length === 0,
    faults: unique,
    photo: { diveBezel: photoDive, lugs: photoLugs, oysterLinks: photoOyster },
  };
}

export function snapshotFromDesign(design: {
  kind: string;
  bezel: string;
  bezelFrac: number;
  lugStyle: string;
  depth: number;
  outline: number[] | null;
  bracelet: { columns: number; pitch?: number } | null;
  dialColor: string;
  caseColor: string;
  bandColor: string;
  crownColor: string;
  date: boolean;
  diveBezel?: boolean;
}): DesignSnapshot {
  return {
    kind: design.kind,
    bezel: design.bezel,
    bezelFrac: design.bezelFrac,
    lugStyle: design.lugStyle,
    depth: design.depth,
    outline: Boolean(design.outline && design.outline.length >= 12),
    braceletColumns: design.bracelet?.columns ?? 0,
    braceletPitch: design.bracelet?.pitch ?? 0.22,
    dialColor: design.dialColor,
    caseColor: design.caseColor,
    bandColor: design.bandColor,
    crownColor: design.crownColor,
    date: design.date,
    diveBezel: Boolean(design.diveBezel),
  };
}
