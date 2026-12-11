import { NextRequest, NextResponse } from "next/server";
import { existsSync } from "fs";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { sameOrigin } from "@/lib/request-guard";
import { guessWatchPhotoMime, tripoUploadKind } from "@/lib/watchImageTypes";

// Image-to-3D via the Tripo3D API (https://platform.tripo3d.ai).
// POST: upload 4 watch photos (front, left, back, right) -> Tripo task id.
// GET ?id=... : poll the task; on success the GLB is saved under
// public/models/generated/ and its URL returned.

const API = "https://api.tripo3d.ai/v2/openapi";
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function noKey() {
  return NextResponse.json(
    { error: "3D generation isn't configured yet. Set TRIPO_API_KEY (free key at https://platform.tripo3d.ai) and restart the server." },
    { status: 503 },
  );
}

function failureText(err: unknown): string {
  const message = err instanceof Error ? err.message : "request failed";
  return message.replace(/tsk_[A-Za-z0-9_-]+/g, "[redacted]");
}

function logFailure(err: unknown) {
  console.error("[generate-model] failed:", failureText(err));
}

function publicError(err: unknown): string {
  if (/credit/i.test(failureText(err))) {
    return "This Tripo key has no credits left. Add credits at platform.tripo3d.ai, then try again.";
  }
  return "3D generation failed to start. Please try again.";
}

export async function POST(req: NextRequest) {
  const key = process.env.TRIPO_API_KEY;
  if (!key) return noKey();

  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const images = (await req.formData()).getAll("images").filter((f): f is File => f instanceof File);
  if (images.length !== 4) {
    return NextResponse.json(
      { error: "Upload all 4 photos in order: front, left, back, and right." },
      { status: 400 },
    );
  }
  const totalBytes = images.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > MAX_IMAGE_BYTES || images.some((f) => !guessWatchPhotoMime(f))) {
    return NextResponse.json({ error: "Photos must be a supported image type, up to 4 MB in total." }, { status: 400 });
  }

  try {
    // Multiview slots are exactly [front, left, back, right], in that order.
    const tokens = await Promise.all(
      images.map(async (file) => {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch(`${API}/upload/sts`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body });
        const json = await res.json();
        if (json.code !== 0) throw new Error(json.message ?? "Image upload failed.");
        const mime = guessWatchPhotoMime(file) ?? "image/jpeg";
        return { type: tripoUploadKind(mime), file_token: json.data.image_token as string };
      }),
    );

    const task = await fetch(`${API}/task`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "multiview_to_model", files: tokens, texture: true }),
    }).then((r) => r.json());
    if (task.code !== 0) throw new Error(task.message ?? "Could not start generation.");

    return NextResponse.json({ taskId: task.data.task_id });
  } catch (err) {
    logFailure(err);
    return NextResponse.json({ error: publicError(err) }, { status: 502 });
  }
}

export async function GET(req: NextRequest) {
  const key = process.env.TRIPO_API_KEY;
  if (!key) return noKey();

  const id = req.nextUrl.searchParams.get("id");
  if (!id || !/^[\w-]+$/.test(id)) {
    return NextResponse.json({ error: "Missing or invalid task id." }, { status: 400 });
  }

  const res = await fetch(`${API}/task/${id}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" }).then((r) => r.json());
  const { status = "unknown", progress = 0, output } = res.data ?? {};
  if (status !== "success") return NextResponse.json({ status, progress });

  const remote = output?.pbr_model ?? output?.model;
  try {
    // Persist under public/ so the model URL is same-origin and permanent.
    const dir = path.join(process.cwd(), "public", "models", "generated");
    const file = path.join(dir, `${id}.glb`);
    if (!existsSync(file)) {
      await mkdir(dir, { recursive: true });
      await writeFile(file, Buffer.from(await (await fetch(remote)).arrayBuffer()));
    }
    return NextResponse.json({ status, progress: 100, url: `/models/generated/${id}.glb` });
  } catch {
    // Read-only filesystem (e.g. Vercel): fall back to Tripo's hosted URL.
    return NextResponse.json({ status, progress: 100, url: remote });
  }
}
