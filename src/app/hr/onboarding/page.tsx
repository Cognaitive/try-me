import type { Metadata } from "next";
import { HrOnboardingClient } from "@/components/hr/HrOnboardingClient";

export const metadata: Metadata = {
  title: "Onboarding",
};

export default function HrOnboardingPage() {
  return <HrOnboardingClient />;
}
