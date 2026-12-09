import { NextRequest, NextResponse } from "next/server";
import { sameOrigin } from "@/lib/request-guard";

const VISION_HINTS = ["vision", "llava", "moondream", "bakllava", "minicpm-v"];

function ollamaHost() {
  return (process.env.OLLAMA_HOST ?? "http://localhost:11434").replace(/\/$/, "");
}

async function pickVisionModel(host: string): Promise<string | null> {
  const configured = process.env.OLLAMA_VISION_MODEL?.trim();
  if (configured) return configured;

  try {
    const res = await fetch(`${host}/api/tags`, { cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as { models?: { name: string }[] };
    const names = (json.models ?? []).map((m) => m.name);
    for (const hint of VISION_HINTS) {
      const match = names.find((n) => n.toLowerCase().includes(hint));
      if (match) return match;
    }
    return null;
  } catch {
    return null;
  }
}

function parseCalibration(raw: string): { offsetX: number; offsetY: number } | null {
  const trimmed = raw.trim();
  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[0]) as { offsetX?: unknown; offsetY?: unknown };
    const offsetX = Number(parsed.offsetX);
    const offsetY = Number(parsed.offsetY);
    if (!Number.isFinite(offsetX) || !Number.isFinite(offsetY)) return null;
    return {
      offsetX: Math.max(-120, Math.min(120, offsetX)),
      offsetY: Math.max(-120, Math.min(120, offsetY)),
    };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const host = ollamaHost();
  const model = await pickVisionModel(host);
  if (!model) {
    return NextResponse.json({ error: "Ollama vision model not available" }, { status: 503 });
  }

  const form = await req.formData();
  const image = form.get("image");
  if (!(image instanceof Blob)) {
    return NextResponse.json({ error: "Missing image" }, { status: 400 });
  }
  if (image.size > 3 * 1024 * 1024) {
    return NextResponse.json({ error: "Image too large" }, { status: 413 });
  }

  const handedness = String(form.get("handedness") ?? "unknown");
  const backOfHandFacing = form.get("backOfHandFacing") === "true";
  const view = backOfHandFacing ? "back of hand" : "palm facing camera";

  const bytes = Buffer.from(await image.arrayBuffer());
  const base64 = bytes.toString("base64");

  const dorsalHint = backOfHandFacing
    ? `Dorsal wrist (back of hand): center the watch face on the flat top of the wrist crease, the narrow groove between the hand and forearm. It must sit ON the skin, not floating in front of the arm and not slid down the forearm toward the elbow.`
    : `Palm / inner wrist: center the band on the inner wrist crease, not on knuckles or the palm base.`;

  const prompt = `This is an AR watch try-on screenshot (${handedness} hand, ${view}).
${dorsalHint}
Compare the current watch overlay to the correct wrist-crease position.
Return JSON only with pixel offsets to move the watch overlay: {"offsetX": number, "offsetY": number}
- offsetX: pixels to move right (+) or left (-)
- offsetY: pixels to move down (+) or up (-)
Use small values (typically -40 to +40). If placement looks correct, return {"offsetX": 0, "offsetY": 0}.`;

  try {
    const res = await fetch(`${host}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt, images: [base64] }],
        stream: false,
        format: "json",
      }),
      cache: "no-store",
    });

    if (!res.ok) {
      return NextResponse.json({ error: "Ollama request failed" }, { status: 502 });
    }

    const json = (await res.json()) as { message?: { content?: string } };
    const content = json.message?.content ?? "";
    const offsets = parseCalibration(content);
    if (!offsets) {
      return NextResponse.json({ error: "Could not parse calibration" }, { status: 502 });
    }

    return NextResponse.json({ ...offsets, model });
  } catch (err) {
    console.error("[calibrate-wrist] failed:", err);
    return NextResponse.json({ error: "Ollama unavailable" }, { status: 503 });
  }
}
