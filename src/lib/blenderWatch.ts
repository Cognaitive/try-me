import { spawn } from "child_process";
import { existsSync } from "fs";
import { mkdir, readdir, rm, writeFile } from "fs/promises";
import path from "path";

const KINDS = new Set(["round", "square", "oval", "chrono"]);
const CLASPS = new Set(["tang", "deployant", "butterfly", "safety", "hook"]);

export type BlenderJob = {
  kind: string;
  aspect: number;
  depth: number;
  metal: string;
  dialColor: string;
  bandColor: string;
  centerColor: string;
  crownColor: string;
  claspColor: string;
  clasp: string;
  leather: string | null;
  bracelet: { columns: number; centerFrac: number; pitch?: number; rails?: boolean } | null;
  dialImage: string | null;
  casebackImage: string | null;
  claspImage: string | null;
  accent: string | null;
  full: boolean;
};

function blenderExecutable(): string | null {
  const fromEnv = process.env.BLENDER_BIN;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const local = process.env.LOCALAPPDATA;
  const candidates = [
    "C:\\Program Files\\Blender Foundation\\Blender 4.5\\blender.exe",
    "C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe",
    local ? path.join(local, "Programs", "Blender", "blender-4.5.10-windows-x64", "blender.exe") : "",
  ].filter(Boolean);
  return candidates.find((file) => existsSync(file)) ?? null;
}

function hex(value: unknown, fallback: string) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function numberIn(value: unknown, min: number, max: number, fallback: number) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function readBlenderJob(body: unknown): BlenderJob | null {
  if (!body || typeof body !== "object") return null;
  const source = body as Record<string, unknown>;
  const kind = typeof source.kind === "string" && KINDS.has(source.kind) ? source.kind : "round";
  const clasp = typeof source.clasp === "string" && CLASPS.has(source.clasp) ? source.clasp : "deployant";
  let bracelet: BlenderJob["bracelet"] = null;
  if (source.bracelet && typeof source.bracelet === "object") {
    const band = source.bracelet as Record<string, unknown>;
    const columns = band.columns === 5 ? 5 : band.columns === 3 ? 3 : 1;
    bracelet = {
      columns,
      centerFrac: numberIn(band.centerFrac, 0.2, 0.8, 0.4),
      pitch: band.pitch == null ? undefined : numberIn(band.pitch, 0.04, 0.5, 0.12),
      rails: Boolean(band.rails),
    };
  }
  const image = (value: unknown) => (typeof value === "string" && value.startsWith("data:image/png;base64,") ? value : null);
  return {
    kind,
    aspect: numberIn(source.aspect, 0.7, 1.8, 1),
    depth: numberIn(source.depth, 0.6, 1.6, 1),
    metal: hex(source.metal, "#c5c9cf"),
    dialColor: hex(source.dialColor, "#d7e4ea"),
    bandColor: hex(source.bandColor, "#c5c9cf"),
    centerColor: hex(source.centerColor, "#c5c9cf"),
    crownColor: hex(source.crownColor, "#c5c9cf"),
    claspColor: hex(source.claspColor, "#c5c9cf"),
    clasp,
    leather: hex(source.leather, "") || null,
    bracelet,
    dialImage: image(source.dialImage),
    casebackImage: image(source.casebackImage),
    claspImage: image(source.claspImage),
    accent: hex(source.accent, "") || null,
    full: source.full === true,
  };
}

async function writePng(dataUrl: string | null, file: string) {
  if (!dataUrl) return null;
  const payload = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const bytes = Buffer.from(payload, "base64");
  if (bytes.length < 32 || bytes.length > 2_500_000) return null;
  await writeFile(file, bytes);
  return file;
}

function runBlender(exe: string, script: string, specPath: string, outPath: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(exe, ["--background", "--python", script, "--", specPath, outPath], { windowsHide: true });
    let log = "";
    const take = (chunk: Buffer) => {
      log = (log + chunk.toString()).slice(-4000);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Blender took too long to build the watch."));
    }, 90_000);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 && log.includes("BLENDER_OK")) resolve();
      else reject(new Error(log || `Blender exited ${code}`));
    });
  });
}

export async function buildWatchGlb(job: BlenderJob): Promise<string> {
  const exe = blenderExecutable();
  if (!exe) throw new Error("Blender is not installed on this machine yet.");
  const script = path.join(process.cwd(), "tools", "blender", "build_watch.py");
  if (!existsSync(script)) throw new Error("The Blender watch builder is missing.");

  const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const work = path.join(process.cwd(), ".local-backups", "blender", stamp);
  const pub = path.join(process.cwd(), "public", "models", "generated");
  await mkdir(work, { recursive: true });
  await mkdir(pub, { recursive: true });

  const dial = await writePng(job.dialImage, path.join(work, "dial.png"));
  const caseback = await writePng(job.casebackImage, path.join(work, "caseback.png"));
  const clasp = await writePng(job.claspImage, path.join(work, "clasp.png"));
  const spec = {
    ...job,
    dialImage: dial,
    casebackImage: caseback,
    claspImage: clasp,
  };
  const specPath = path.join(work, "spec.json");
  const outName = `watch-${stamp}.glb`;
  const outPath = path.join(pub, outName);
  await writeFile(specPath, JSON.stringify(spec));
  try {
    await runBlender(exe, script, specPath, outPath);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  if (!existsSync(outPath)) throw new Error("Blender did not write a watch model.");

  const older = (await readdir(pub)).filter((name) => name.endsWith(".glb") && name !== outName);
  await Promise.all(older.slice(0, Math.max(0, older.length - 4)).map((name) => rm(path.join(pub, name), { force: true })));
  return `/models/generated/${outName}`;
}
