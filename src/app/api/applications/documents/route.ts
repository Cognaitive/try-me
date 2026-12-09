import { NextResponse } from "next/server";
import { DOCUMENT_KINDS, DOCUMENT_TYPES, MAX_DOCUMENT_BYTES } from "@/lib/candidate-forms";
import { candidateContext, fail, isToken, rpcFailure } from "@/lib/candidate";
import { purgeQueuedFiles } from "@/lib/file-purge";

const BUCKET = "candidate-documents";
const EXT: Record<string, string> = { pdf: "pdf", jpg: "jpg", jpeg: "jpg", png: "png" };

/** Uploads one verification document (PDF/JPG/PNG, max 4 MB) into a private bucket under a random name. */
export async function POST(req: Request) {
  const ctx = candidateContext(req);
  if (ctx instanceof NextResponse) return ctx;
  if (Number(req.headers.get("content-length") || 0) > MAX_DOCUMENT_BYTES + 64_000) {
    return fail("Files must be 4 MB or smaller.", 413);
  }
  const form = await req.formData().catch(() => null);
  const token = form?.get("token");
  const kind = form?.get("kind");
  const file = form?.get("file");
  if (!isToken(token) || typeof kind !== "string" || !DOCUMENT_KINDS.some((d) => d.kind === kind)) {
    return fail("Invalid request.");
  }
  if (!ctx.session) return rpcFailure("documents", { message: "no_session" });
  if (!(file instanceof File) || file.size === 0) return fail("Choose a file to upload.");
  if (file.size > MAX_DOCUMENT_BYTES) return fail("Files must be 4 MB or smaller.", 413);
  const ext = EXT[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!ext) return fail("Upload a PDF, JPG or PNG file.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!DOCUMENT_TYPES[ext].magic.every((b, i) => bytes[i] === b)) {
    return fail("That file doesn't look like a valid PDF, JPG or PNG.");
  }

  const base = { p_gate: ctx.gate, p_token: token, p_session: ctx.session, p_ip_hash: ctx.ipHash };
  const { data, error } = await ctx.supabase.rpc("site_candidate_document_slot", {
    ...base,
    p_kind: kind,
    p_ext: ext,
    p_size: file.size,
  });
  if (error) return rpcFailure("documents", error);
  const slot = data as { id: string; path: string };

  const { error: upErr } = await ctx.supabase.storage
    .from(BUCKET)
    .upload(slot.path, bytes, { contentType: DOCUMENT_TYPES[ext].mime, upsert: false });
  if (upErr) {
    console.error("[documents] upload failed:", upErr.name);
    await ctx.supabase.rpc("site_candidate_document_delete", { ...base, p_id: slot.id });
    return fail("The upload failed. Please try again.", 502);
  }
  const { error: cErr } = await ctx.supabase.rpc("site_candidate_document_confirm", { ...base, p_id: slot.id });
  if (cErr) return rpcFailure("documents", cErr);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const ctx = candidateContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const body = (await req.json().catch(() => null)) as { token?: unknown; id?: unknown } | null;
  const id = typeof body?.id === "string" && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
  if (!isToken(body?.token) || !id) return fail("Invalid request.");
  if (!ctx.session) return rpcFailure("documents", { message: "no_session" });
  const { error } = await ctx.supabase.rpc("site_candidate_document_delete", {
    p_gate: ctx.gate,
    p_token: body.token,
    p_session: ctx.session,
    p_ip_hash: ctx.ipHash,
    p_id: id,
  });
  if (error) return rpcFailure("documents", error);
  await purgeQueuedFiles(ctx.supabase, ctx.gate).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
