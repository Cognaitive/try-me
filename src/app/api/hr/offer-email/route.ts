import { NextResponse } from "next/server";
import { adminAuthorized, adminClientFromRequest } from "@/lib/admin-api";
import { offerLetterEmail } from "@/lib/candidate-emails";
import { sendCandidateEmail } from "@/lib/mailer";
import { siteConfig } from "@/lib/site-config";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Admin: email offer notice (stipend + application / portal links). */
export async function POST(req: Request) {
  if (!(await adminAuthorized(req))) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const supabase = adminClientFromRequest(req);
  if (!supabase) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const body = (await req.json().catch(() => null)) as {
    applicationId?: unknown;
    includePortalInvite?: unknown;
  } | null;
  const id = typeof body?.applicationId === "string" ? body.applicationId : "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Bad request." }, { status: 400 });

  const { data: detail, error } = await supabase.rpc("site_admin_application_detail", { p_id: id });
  if (error || !detail) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const app = (detail as {
    application: {
      id: string;
      name: string;
      email: string;
      jobTitle: string;
      stipendInr?: number | null;
      status: string;
    };
  }).application;

  // Enrich stipend from admin data if detail payload lags.
  const { data: adminData } = await supabase.rpc("site_admin_data");
  const live = ((adminData as { applications?: { id: string; stipendInr?: number | null }[] })?.applications ?? []).find(
    (a) => a.id === id,
  );
  const stipend = live?.stipendInr ?? app.stipendInr ?? null;
  if (stipend == null || stipend <= 0) {
    return NextResponse.json({ error: "Save a stipend on the offer before emailing." }, { status: 400 });
  }

  let portalInviteUrl: string | null = null;
  if (body?.includePortalInvite) {
    const { data: inv, error: invErr } = await supabase.rpc("site_admin_create_portal_invite", { p_id: id });
    if (!invErr && inv) {
      portalInviteUrl = `${siteConfig.url}/portal/set-password?t=${(inv as { token: string }).token}`;
    }
  }

  // Tracking URL is not in admin detail; candidates already have welcome email. Point to login.
  const applicationUrl = `${siteConfig.url}/login`;

  const sent = await sendCandidateEmail(app.id, app.email, (unsub) =>
    offerLetterEmail({
      name: app.name,
      jobTitle: app.jobTitle,
      stipendInr: stipend,
      applicationUrl,
      portalInviteUrl,
      unsubscribeUrl: unsub,
    }),
  );

  return NextResponse.json({ sent });
}
