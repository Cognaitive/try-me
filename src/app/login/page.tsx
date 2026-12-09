import type { Metadata } from "next";
import { CandidateLoginPage } from "@/components/CandidateLoginPage";

export const metadata: Metadata = {
  title: "Candidate login",
  description: "Open your Cogn'AI'tive application with your private link and email.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = { searchParams: Promise<{ token?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const sp = await searchParams;
  const initial = typeof sp.token === "string" && /^[0-9a-f]{64}$/i.test(sp.token) ? sp.token.toLowerCase() : "";
  return <CandidateLoginPage initialToken={initial} />;
}
