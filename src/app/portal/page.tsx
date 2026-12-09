import type { Metadata } from "next";
import { PortalClient } from "@/components/portal/PortalClient";

export const metadata: Metadata = {
  title: "My portal",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PortalPage() {
  return <PortalClient />;
}
