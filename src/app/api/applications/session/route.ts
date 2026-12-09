import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_SECONDS, candidateContext, fail, isToken, rpcFailure } from "@/lib/candidate";

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
};

/** Confirms the email the candidate applied with and starts a 2-hour session for stage 2/3. */
export async function POST(req: Request) {
  const ctx = candidateContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const body = (await req.json().catch(() => null)) as { token?: unknown; email?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().slice(0, 320) : "";
  if (!isToken(body?.token) || !email) return fail("Enter the email you applied with.");

  const { data, error } = await ctx.supabase.rpc("site_candidate_login", {
    p_gate: ctx.gate,
    p_token: body.token,
    p_email: email,
    p_ip_hash: ctx.ipHash,
  });
  if (error) return rpcFailure("candidate-session", error);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, String(data), { ...cookieOptions, maxAge: SESSION_SECONDS });
  return res;
}

export async function DELETE(req: Request) {
  const ctx = candidateContext(req);
  if (ctx instanceof NextResponse) return ctx;
  if (ctx.session) await ctx.supabase.rpc("site_candidate_logout", { p_gate: ctx.gate, p_session: ctx.session });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  return res;
}
