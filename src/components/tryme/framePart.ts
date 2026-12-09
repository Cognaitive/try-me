const MAX_SIDE = 1024;
const WHITE = 246;

/**
 * Photos are already on a white sheet. Drop only that sheet so the part
 * can sit on the watch. The pale band stays, because it is not white.
 */
export async function framePart(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const sheet = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (red >= WHITE && green >= WHITE && blue >= WHITE && spread < 14) sheet[y * width + x] = 1;
    }
  }
  // Only the sheet that touches the photo edge. A white dial is enclosed by the case, so it stays.
  const drop = new Uint8Array(width * height);
  const stack: number[] = [];
  const seed = (x: number, y: number) => {
    const cell = y * width + x;
    if (!sheet[cell] || drop[cell]) return;
    drop[cell] = 1;
    stack.push(cell);
  };
  for (let x = 0; x < width; x++) {
    seed(x, 0);
    seed(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    seed(0, y);
    seed(width - 1, y);
  }
  while (stack.length) {
    const cell = stack.pop() as number;
    const x = cell % width;
    const y = (cell - x) / width;
    if (x > 0) seed(x - 1, y);
    if (x + 1 < width) seed(x + 1, y);
    if (y > 0) seed(x, y - 1);
    if (y + 1 < height) seed(x, y + 1);
  }
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let kept = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      if (drop[y * width + x]) {
        data[index + 3] = 0;
        continue;
      }
      data[index + 3] = 255;
      kept++;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (kept < 24 || maxX < minX || maxY < minY) return file;

  const pad = Math.round(Math.max(width, height) * 0.03);
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  const out = document.createElement("canvas");
  out.width = cropW;
  out.height = cropH;
  const outCtx = out.getContext("2d");
  if (!outCtx) return file;
  ctx.putImageData(image, 0, 0);
  outCtx.drawImage(canvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/png"));
  if (!blob) return file;
  const base = file.name.replace(/\.[^.]+$/, "") || "watch";
  return new File([blob], `${base}.png`, { type: "image/png" });
}
