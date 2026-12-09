import { NextResponse } from "next/server";
import { adminClientFromRequest } from "@/lib/admin-api";
import { portalLoginReadyEmail } from "@/lib/candidate-emails";
import { sendCandidateEmail } from "@/lib/mailer";
import { siteConfig } from "@/lib/site-config";

/**
 * Authenticated employee: email the portal login URL after password set
 * (or when HR re-sends from the emails console with the employee's session... no - admin path separate).
 * Client calls this with the new session Bearer right after site_portal_bind_invite.
 */
export async function POST(req: Request) {
  const supabase = adminClientFromRequest(req);
  if (!supabase) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { data, error } = await supabase.rpc("site_portal_me");
  if (error || !data) {
    return NextResponse.json({ error: "No linked employee profile." }, { status: 403 });
  }

  const me = data as {
    applicationId: string;
    name: string;
    email: string;
    jobTitle: string;
  };

  const loginUrl = `${siteConfig.url}/portal`;
  const sent = await sendCandidateEmail(me.applicationId, me.email, (unsub) =>
    portalLoginReadyEmail({
      name: me.name,
      jobTitle: me.jobTitle || "your role",
      loginUrl,
      unsubscribeUrl: unsub,
    }),
  );

  return NextResponse.json({ sent });
}
