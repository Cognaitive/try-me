import type { Metadata } from "next";
import { HrHubClient } from "@/components/hr/HrHubClient";

export const metadata: Metadata = {
  title: "Overview",
  description: "Cogn'AI'tive employee joining pack and people ops hub.",
};

export default function HrPortalPage() {
  return <HrHubClient />;
}
