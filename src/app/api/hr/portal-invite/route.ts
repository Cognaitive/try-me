import { NextResponse } from "next/server";
import { adminAuthorized, adminClientFromRequest } from "@/lib/admin-api";
import { portalInviteEmail } from "@/lib/candidate-emails";
import { sendCandidateEmail } from "@/lib/mailer";
import { siteConfig } from "@/lib/site-config";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Admin: create portal invite token and email set-password link. */
export async function POST(req: Request) {
  if (!(await adminAuthorized(req))) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const supabase = adminClientFromRequest(req);
  if (!supabase) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { applicationId?: unknown } | null;
  const id = typeof body?.applicationId === "string" ? body.applicationId : "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Bad request." }, { status: 400 });

  const { data, error } = await supabase.rpc("site_admin_create_portal_invite", { p_id: id });
  if (error) {
    console.error("[hr] portal invite rpc:", error.message);
    return NextResponse.json({ error: "Could not create invite." }, { status: 400 });
  }
  const inv = data as {
    token: string;
    expiresAt: string;
    email: string;
    name: string;
    applicationId: string;
  };

  const { data: detail } = await supabase.rpc("site_admin_application_detail", { p_id: id });
  const jobTitle =
    (detail as { application?: { jobTitle?: string } } | null)?.application?.jobTitle ?? "your role";

  const setPasswordUrl = `${siteConfig.url}/portal/set-password?t=${inv.token}`;
  const sent = await sendCandidateEmail(inv.applicationId, inv.email, (unsub) =>
    portalInviteEmail({
      name: inv.name,
      jobTitle,
      setPasswordUrl,
      expiresAt: inv.expiresAt,
      unsubscribeUrl: unsub,
    }),
  );

  return NextResponse.json({ sent, expiresAt: inv.expiresAt });
}
