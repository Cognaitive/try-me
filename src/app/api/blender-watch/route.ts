import { NextResponse } from "next/server";
import { buildWatchGlb, readBlenderJob } from "@/lib/blenderWatch";
import { sameOrigin } from "@/lib/request-guard";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "The watch description could not be read." }, { status: 400 });
  }
  const job = readBlenderJob(body);
  if (!job) return NextResponse.json({ error: "The watch description could not be read." }, { status: 400 });

  try {
    const url = await buildWatchGlb(job);
    return NextResponse.json({ url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Blender could not build the watch.";
    console.error("[blender-watch]", message.slice(0, 500));
    const missing = /not installed/i.test(message);
    return NextResponse.json(
      { error: missing ? "Blender is not installed on this machine yet." : "Blender could not build this watch. The photo model is still shown." },
      { status: missing ? 503 : 500 },
    );
  }
}
