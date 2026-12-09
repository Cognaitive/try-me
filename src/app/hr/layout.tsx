import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HrWarmup } from "@/components/hr/HrWarmup";

export const metadata: Metadata = {
  title: {
    default: "HR portal",
    template: "%s · HR · Cogn'AI'tive",
  },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function HrLayout({ children }: { children: ReactNode }) {
  return <HrWarmup>{children}</HrWarmup>;
}
