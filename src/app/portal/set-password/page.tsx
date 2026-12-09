import type { Metadata } from "next";
import { SetPasswordClient } from "@/components/portal/SetPasswordClient";

export const metadata: Metadata = {
  title: "Set portal password",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = { searchParams: Promise<{ t?: string }> };

export default async function SetPasswordPage({ searchParams }: Props) {
  const sp = await searchParams;
  const token = typeof sp.t === "string" && /^[0-9a-f]{64}$/i.test(sp.t) ? sp.t.toLowerCase() : "";
  if (!token) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-sm text-white/70">
        Missing or invalid invite token. Open the link from your Cognaitive email, or ask HR to resend a portal invite.
      </div>
    );
  }
  return <SetPasswordClient token={token} />;
}
