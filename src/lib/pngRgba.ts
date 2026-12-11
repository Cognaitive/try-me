import { inflateSync } from "zlib";
import type { RgbaImage } from "@/lib/trymeVisualMatch";

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function readChunk(buf: Buffer, offset: number) {
  const length = buf.readUInt32BE(offset);
  const type = buf.toString("ascii", offset + 4, offset + 8);
  const data = buf.subarray(offset + 8, offset + 8 + length);
  return { length, type, data, next: offset + 12 + length };
}

/** Decode an 8-bit RGB or RGBA PNG data URL into raw pixels. */
export function decodePngDataUrl(dataUrl: string): RgbaImage | null {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/png;base64,")) return null;
  const raw = Buffer.from(dataUrl.slice("data:image/png;base64,".length), "base64");
  if (raw.length < 24 || !raw.subarray(0, 8).equals(PNG_SIG)) return null;
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset + 12 <= raw.length) {
    const chunk = readChunk(raw, offset);
    if (chunk.type === "IHDR") {
      width = chunk.data.readUInt32BE(0);
      height = chunk.data.readUInt32BE(4);
      bitDepth = chunk.data[8];
      colorType = chunk.data[9];
    } else if (chunk.type === "IDAT") {
      idat.push(Buffer.from(chunk.data));
    } else if (chunk.type === "IEND") {
      break;
    }
    offset = chunk.next;
  }
  if (width < 4 || height < 4 || width > 2048 || height > 2048) return null;
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) return null;
  const bpp = colorType === 6 ? 4 : 3;
  let inflated: Buffer;
  try {
    inflated = inflateSync(Buffer.concat(idat));
  } catch {
    return null;
  }
  const stride = width * bpp;
  const recon = Buffer.alloc(height * stride);
  let src = 0;
  for (let y = 0; y < height; y++) {
    const filter = inflated[src++];
    const row = inflated.subarray(src, src + stride);
    src += stride;
    const dest = y * stride;
    const prev = y === 0 ? null : recon.subarray(dest - stride, dest);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? recon[dest + i - bpp] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= bpp ? prev[i - bpp] : 0;
      let value = row[i];
      if (filter === 1) value = (value + a) & 255;
      else if (filter === 2) value = (value + b) & 255;
      else if (filter === 3) value = (value + ((a + b) >> 1)) & 255;
      else if (filter === 4) value = (value + paeth(a, b, c)) & 255;
      else if (filter !== 0) return null;
      recon[dest + i] = value;
    }
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++) {
    data[p++] = recon[i * bpp];
    data[p++] = recon[i * bpp + 1];
    data[p++] = recon[i * bpp + 2];
    data[p++] = bpp === 4 ? recon[i * bpp + 3] : 255;
  }
  return { width, height, data };
}
