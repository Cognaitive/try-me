import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { GlassCard, GradientText, NeonButton, SectionHeading } from "@/components/ui";
import { unsubscribeSecret, verifyUnsubscribe } from "@/lib/email-unsubscribe";
import { siteConfig } from "@/lib/site-config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Email preferences",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// Viewing this page never changes anything; only the button's POST (or a mail client's one-click POST) does.
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const t = typeof sp.t === "string" ? sp.t : "";
  const status = typeof sp.status === "string" ? sp.status : "";
  const secret = unsubscribeSecret();
  const valid = !!secret && !!verifyUnsubscribe(t, secret);

  let title: string;
  let body: ReactNode;
  if (!valid || status === "invalid") {
    title = "This link doesn't work";
    body = (
      <p>
        This unsubscribe link is incomplete or not valid. To stop emails, write to{" "}
        <a className="text-cyan hover:underline" href={`mailto:${siteConfig.email}?subject=unsubscribe`}>{siteConfig.email}</a>{" "}
        with the subject “unsubscribe” from the address you applied with.
      </p>
    );
  } else if (status === "done") {
    title = "You're unsubscribed";
    body = (
      <p>
        We won&apos;t send you any more emails about your applications. Your data is still deleted on the schedule in
        our <Link className="text-cyan hover:underline" href="/privacy">privacy notice</Link>, just without a reminder.
      </p>
    );
  } else if (status === "gone") {
    title = "Nothing to unsubscribe from";
    body = <p>We no longer hold the application this link belongs to, so we won&apos;t email you about it.</p>;
  } else {
    title = "Stop emails from Cognaitive?";
    body = (
      <>
        {status === "error" && <p className="mb-4 text-red-400">Something went wrong. Please try again.</p>}
        <p>
          We email candidates to confirm an application and once before their data is deleted. If you unsubscribe, we
          won&apos;t send either. Your data is still deleted on schedule; see our{" "}
          <Link className="text-cyan hover:underline" href="/privacy">privacy notice</Link>.
        </p>
        <form method="post" action={`/api/email/unsubscribe?t=${encodeURIComponent(t)}`} className="mt-6">
          <input type="hidden" name="source" value="page" />
          <NeonButton type="submit" className="px-5 py-2.5">Unsubscribe</NeonButton>
        </form>
      </>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-5 py-16 sm:px-6">
      <SectionHeading eyebrow="Emails" title={<GradientText>{title}</GradientText>} />
      <GlassCard className="mt-8 p-6 text-sm leading-relaxed text-white/70 sm:p-8">
        {body}
        <p className="mt-6 text-white/50">
          Questions or a data request: <a className="text-cyan hover:underline" href={`mailto:${siteConfig.grievanceEmail}`}>{siteConfig.grievanceEmail}</a>
        </p>
      </GlassCard>
    </div>
  );
}
