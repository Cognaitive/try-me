const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jfif: "image/jpeg",
  pjpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  bmp: "image/bmp",
  heic: "image/heic",
  heif: "image/heif",
};

const ACCEPTED_MIMES = new Set(Object.values(EXT_TO_MIME));

export const WATCH_PHOTO_ACCEPT =
  "image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp,.heic,.heif";

export function guessWatchPhotoMime(file: Pick<File, "name" | "type">): string | null {
  const type = file.type.trim().toLowerCase();
  if (type && ACCEPTED_MIMES.has(type)) return type;
  if (type === "image/jpg") return "image/jpeg";
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_MIME[ext] ?? null;
}

export function isAcceptedWatchPhoto(file: Pick<File, "name" | "type">): boolean {
  return guessWatchPhotoMime(file) !== null;
}

export function tripoUploadKind(mime: string): "png" | "jpeg" {
  return mime === "image/png" || mime === "image/webp" || mime === "image/gif" ? "png" : "jpeg";
}