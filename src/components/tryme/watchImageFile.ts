import { guessWatchPhotoMime, isAcceptedWatchPhoto, WATCH_PHOTO_ACCEPT } from "@/lib/watchImageTypes";

export { isAcceptedWatchPhoto, WATCH_PHOTO_ACCEPT };

type Canvas2d = CanvasRenderingContext2D & { colorSpace?: string };

function canvas2d(canvas: HTMLCanvasElement, frequent: boolean): Canvas2d | null {
  return canvas.getContext("2d", {
    willReadFrequently: frequent,
    colorSpace: "srgb",
  } as CanvasRenderingContext2DSettings) as Canvas2d | null;
}

/** Decode any accepted watch photo through one sRGB canvas path so strap colour reads stay stable across JPEG, PNG, and WebP. */
export async function decodeWatchPhotoToCanvas(file: File): Promise<HTMLCanvasElement> {
  const mime = guessWatchPhotoMime(file);
  if (!mime) throw new Error("unsupported watch photo type");
  const blob = file.type === mime ? file : new File([file], file.name, { type: mime });

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, {
      colorSpaceConversion: "default",
      premultiplyAlpha: "none",
    });
  } catch {
    bitmap = await createImageBitmap(blob);
  }

  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas2d(canvas, true);
  if (!ctx) {
    bitmap.close();
    throw new Error("canvas unavailable");
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}

export async function canvasToPngFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("png export failed");
  const base = name.replace(/\.[^.]+$/, "") || "watch";
  return new File([blob], `${base}.png`, { type: "image/png" });
}

/** Lossless PNG so later colour sampling does not depend on the upload format. */
export async function normalizeWatchPhotoFile(file: File): Promise<File> {
  const canvas = await decodeWatchPhotoToCanvas(file);
  return canvasToPngFile(canvas, file.name);
}