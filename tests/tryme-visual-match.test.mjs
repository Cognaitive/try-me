import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "zlib";
import { crc32 } from "zlib";
import {
  bezelDrawnHalfway,
  bezelIsCompleteCircle,
  bezelTextureIsCompleteCircle,
  dialHasGhostRing,
  dialLeavesBezelGap,
  dialOuterChapterCut,
  dialTextureIncludesBezel,
  hasDiveBezelRing,
  matchWatchVisual,
  renderHasGhostCircleOnFace,
} from "../src/lib/trymeVisualMatch.ts";
import { decodePngDataUrl } from "../src/lib/pngRgba.ts";

function makeImage(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y, width, height);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function seikoPhoto(width = 80) {
  const cx = width / 2;
  const cy = width / 2;
  const radius = width * 0.38;
  return makeImage(width, width, (x, y) => {
    const d = Math.hypot(x - cx, y - cy) / radius;
    if (d < 0.68) return [230, 90, 30];
    if (d < 0.9) return [12, 12, 12];
    if (d < 1.05) return [170, 175, 180];
    if (y > cy + radius * 1.1 && Math.abs(x - cx) < radius * 0.55) {
      const brick = Math.floor(x / 4) % 2;
      return brick ? [150, 155, 160] : [200, 205, 210];
    }
    return [255, 255, 255];
  });
}

function pastedDial(width = 64) {
  const cx = width / 2;
  const cy = width / 2;
  const radius = width / 2 - 1;
  return makeImage(width, width, (x, y) => {
    const d = Math.hypot(x - cx, y - cy) / radius;
    if (d < 0.7) return [230, 90, 30];
    return [12, 12, 12];
  });
}

function innerDialOnly(width = 64) {
  const cx = width / 2;
  const cy = width / 2;
  const radius = width / 2 - 1;
  return makeImage(width, width, (x, y) => {
    const d = Math.hypot(x - cx, y - cy) / radius;
    if (d < 1) return [230, 90, 30];
    return [230, 90, 30];
  });
}

function ghostOverlayDial(width = 64) {
  const cx = width / 2;
  const cy = width / 2;
  const radius = width / 2 - 1;
  return makeImage(width, width, (x, y) => {
    const d = Math.hypot(x - cx, y - cy) / radius;
    if (d > 0.62 && d < 0.74) return [18, 18, 18];
    return [230, 90, 30];
  });
}

function ghostOverlayRender(width = 80) {
  const cx = width / 2;
  const cy = width / 2;
  const radius = width * 0.38;
  return makeImage(width, width, (x, y) => {
    const d = Math.hypot(x - cx, y - cy) / radius;
    if (d > 0.48 && d < 0.54) return [20, 20, 20];
    if (d < 0.68) return [230, 90, 30];
    if (d < 0.9) return [12, 12, 12];
    if (d < 1.05) return [170, 175, 180];
    return [255, 255, 255];
  });
}

const seikoDesign = {
  kind: "round",
  bezel: "smooth",
  bezelFrac: 0.64,
  lugStyle: "tapered",
  depth: 1.12,
  outline: false,
  braceletColumns: 3,
  braceletPitch: 0.14,
  dialColor: "#e65a1e",
  caseColor: "#aaafb4",
  bandColor: "#aaafb4",
  crownColor: "#c9a24a",
  date: true,
  diveBezel: true,
};

test("flags a dial crop that still contains the black dive bezel", () => {
  assert.equal(dialTextureIncludesBezel(pastedDial()), true);
  assert.equal(dialTextureIncludesBezel(innerDialOnly()), false);
});

test("fails when the inner chapter on the dial is cropped off", () => {
  const cutChapter = makeImage(64, 64, (x, y, width) => {
    const cx = width / 2;
    const cy = width / 2;
    const d = Math.hypot(x - cx, y - cy) / (width / 2 - 1);
    if (d < 0.7) return [230, 90, 30];
    if (d < 0.84) return [240, 230, 210];
    return [18, 18, 18];
  });
  assert.equal(dialOuterChapterCut(cutChapter), true);
  assert.equal(dialOuterChapterCut(innerDialOnly()), false);
  const result = matchWatchVisual({
    photo: seikoPhoto(),
    dial: cutChapter,
    design: seikoDesign,
  });
  assert.equal(result.ok, false);
  assert.equal(result.faults.some((fault) => fault.issue.includes("inner circle")), true);
});

test("fails a ghost circle on the orange face", () => {
  assert.equal(dialHasGhostRing(ghostOverlayDial()), true);
  assert.equal(dialHasGhostRing(innerDialOnly()), false);
  assert.equal(renderHasGhostCircleOnFace(ghostOverlayRender()), true);
  const result = matchWatchVisual({
    photo: seikoPhoto(),
    render: ghostOverlayRender(),
    dial: innerDialOnly(),
    design: seikoDesign,
  });
  assert.equal(result.ok, false);
  assert.equal(result.faults.some((fault) => fault.id === "dial"), true);
});

test("fails when the 3D dial leaves a dark gutter inside the bezel", () => {
  const gutterRender = makeImage(80, 80, (x, y, width) => {
    const cx = width / 2;
    const cy = width / 2;
    const radius = width * 0.38;
    const d = Math.hypot(x - cx, y - cy) / radius;
    if (d < 0.5) return [230, 90, 30];
    if (d < 0.68) return [28, 28, 28];
    if (d < 0.9) return [12, 12, 12];
    if (d < 1.05) return [170, 175, 180];
    return [255, 255, 255];
  });
  assert.equal(dialLeavesBezelGap(seikoPhoto(), gutterRender), true);
  assert.equal(dialLeavesBezelGap(seikoPhoto(), seikoPhoto()), false);
  const result = matchWatchVisual({
    photo: seikoPhoto(),
    render: gutterRender,
    dial: innerDialOnly(),
    design: seikoDesign,
  });
  assert.equal(result.ok, false);
  assert.equal(
    result.faults.some((fault) => fault.issue.includes("fill the bezel opening")),
    true,
  );
});

test("fails when the black dive bezel is only drawn halfway", () => {
  const halfBezel = makeImage(80, 80, (x, y, width) => {
    const cx = width / 2;
    const cy = width / 2;
    const radius = width * 0.38;
    const d = Math.hypot(x - cx, y - cy) / radius;
    if (d < 0.68) return [230, 90, 30];
    if (d < 0.9) return x < cx ? [12, 12, 12] : [170, 175, 180];
    if (d < 1.05) return [170, 175, 180];
    return [255, 255, 255];
  });
  const completeRing = makeImage(64, 64, (x, y, width) => {
    const cx = width / 2;
    const cy = width / 2;
    const d = Math.hypot(x - cx, y - cy) / (width / 2 - 1);
    if (d < 0.7) return [12, 12, 12];
    if (d <= 1) return [12, 12, 12];
    return [12, 12, 12];
  });
  const halfRing = makeImage(64, 64, (x, y, width) => {
    const cx = width / 2;
    const cy = width / 2;
    const d = Math.hypot(x - cx, y - cy) / (width / 2 - 1);
    if (d < 0.7) return [230, 90, 30];
    if (d <= 1 && x < cx) return [12, 12, 12];
    return [230, 90, 30];
  });
  assert.equal(bezelIsCompleteCircle(seikoPhoto()), true);
  assert.equal(bezelDrawnHalfway(seikoPhoto(), seikoPhoto()), false);
  assert.equal(bezelDrawnHalfway(seikoPhoto(), halfBezel), true);
  assert.equal(bezelTextureIsCompleteCircle(completeRing), true);
  assert.equal(bezelTextureIsCompleteCircle(halfRing), false);
  const result = matchWatchVisual({
    photo: seikoPhoto(),
    render: halfBezel,
    dial: innerDialOnly(),
    design: seikoDesign,
  });
  assert.equal(result.ok, false);
  assert.equal(
    result.faults.some((fault) => fault.issue.includes("complete circle")),
    true,
  );
});

test("reads a dive bezel from the product photo", () => {
  assert.equal(hasDiveBezelRing(seikoPhoto()), true);
});

test("does not pass a brick 3-link read when the photo is a dive watch", () => {
  const result = matchWatchVisual({
    photo: seikoPhoto(),
    dial: pastedDial(),
    design: {
      kind: "round",
      bezel: "smooth",
      bezelFrac: 0.86,
      lugStyle: "integrated",
      depth: 0.9,
      outline: true,
      braceletColumns: 3,
      braceletPitch: 0.22,
      dialColor: "#1a4aa8",
      caseColor: "#c9a24a",
      bandColor: "#c9a24a",
      crownColor: "#c9a24a",
      date: true,
      diveBezel: false,
    },
  });
  assert.equal(result.ok, false);
  const parts = result.faults.map((fault) => fault.id);
  assert.equal(parts.includes("dial"), true);
  assert.equal(parts.includes("bezel"), true);
  assert.equal(parts.includes("lugs"), true);
});

test("passes an inner-only dial with tapered lugs and slim pitch", () => {
  const result = matchWatchVisual({
    photo: seikoPhoto(),
    dial: innerDialOnly(),
    design: {
      kind: "round",
      bezel: "smooth",
      bezelFrac: 0.64,
      lugStyle: "tapered",
      depth: 1.12,
      outline: false,
      braceletColumns: 3,
      braceletPitch: 0.14,
      dialColor: "#e65a1e",
      caseColor: "#aaafb4",
      bandColor: "#aaafb4",
      crownColor: "#c9a24a",
      date: true,
      diveBezel: true,
    },
  });
  assert.equal(result.ok, true);
});

test("fails when the built dial colour does not match the photo", () => {
  const result = matchWatchVisual({
    photo: seikoPhoto(),
    dial: innerDialOnly(),
    design: {
      kind: "round",
      bezel: "smooth",
      bezelFrac: 0.64,
      lugStyle: "tapered",
      depth: 1.12,
      outline: false,
      braceletColumns: 3,
      braceletPitch: 0.14,
      dialColor: "#1a4aa8",
      caseColor: "#aaafb4",
      bandColor: "#aaafb4",
      crownColor: "#c9a24a",
      date: true,
      diveBezel: true,
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.faults.some((fault) => fault.id === "dial"), true);
});

function crc(buf) {
  return crc32(buf);
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc(Buffer.concat([typeBuf, data])));
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

test("fails when mesh case and band share one colour but the photo shows two metals", () => {
  const photo = makeImage(80, 80, (x, y, width) => {
    const cx = width / 2;
    const cy = width / 2;
    const d = Math.hypot(x - cx, y - cy) / (width * 0.38);
    if (d < 0.62) return [28, 62, 118];
    if (d < 1.02) return [120, 168, 210];
    if (y > cy + width * 0.38 && Math.abs(x - cx) < width * 0.28) return [168, 172, 176];
    return [250, 250, 250];
  });
  const result = matchWatchVisual({
    photo,
    render: photo,
    design: {
      kind: "round",
      bezel: "smooth",
      bezelFrac: 0.88,
      lugStyle: "hooded",
      depth: 1,
      outline: false,
      braceletColumns: 0,
      braceletPitch: 0.22,
      dialColor: "#1a3e76",
      caseColor: "#a8acb0",
      bandColor: "#a6aaae",
      crownColor: "#a8acb0",
      date: false,
      diveBezel: false,
      meshBand: true,
      caseBandSplit: true,
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.faults.some((fault) => fault.id === "bracelet"), true);
});

test("decodes an 8-bit RGBA PNG data URL", () => {
  const width = 4;
  const height = 4;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const o = y * (width * 4 + 1) + 1 + x * 4;
      raw[o] = 230;
      raw[o + 1] = 90;
      raw[o + 2] = 30;
      raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  const url = `data:image/png;base64,${png.toString("base64")}`;
  const image = decodePngDataUrl(url);
  assert.ok(image);
  assert.equal(image.width, 4);
  assert.equal(image.height, 4);
  assert.equal(image.data[0], 230);
  assert.equal(image.data[1], 90);
  assert.equal(image.data[2], 30);
});
