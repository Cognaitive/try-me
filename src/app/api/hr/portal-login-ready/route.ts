import { NextResponse } from "next/server";
import { adminAuthorized, adminClientFromRequest } from "@/lib/admin-api";
import { portalLoginReadyEmail } from "@/lib/candidate-emails";
import { sendCandidateEmail } from "@/lib/mailer";
import { siteConfig } from "@/lib/site-config";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Admin: re-send employee portal login email for a linked account. */
export async function POST(req: Request) {
  if (!(await adminAuthorized(req))) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const supabase = adminClientFromRequest(req);
  if (!supabase) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { applicationId?: unknown } | null;
  const id = typeof body?.applicationId === "string" ? body.applicationId : "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Bad request." }, { status: 400 });

  const { data: adminData, error } = await supabase.rpc("site_admin_data");
  if (error || !adminData) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const apps = (adminData as {
    applications?: {
      id: string;
      name: string;
      email: string;
      jobTitle?: string;
      authUserId?: string | null;
    }[];
  }).applications ?? [];
  const app = apps.find((a) => a.id === id);
  if (!app) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!app.authUserId) {
    return NextResponse.json({ error: "Account not linked yet. Send a portal invite first." }, { status: 400 });
  }

  const loginUrl = `${siteConfig.url}/portal`;
  const sent = await sendCandidateEmail(app.id, app.email, (unsub) =>
    portalLoginReadyEmail({
      name: app.name,
      jobTitle: app.jobTitle || "your role",
      loginUrl,
      unsubscribeUrl: unsub,
    }),
  );

  return NextResponse.json({ sent });
}
