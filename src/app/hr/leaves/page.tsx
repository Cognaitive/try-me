import type { Metadata } from "next";
import { HrLeavesClient } from "@/components/hr/HrLeavesClient";

export const metadata: Metadata = { title: "Leave requests" };

export default function HrLeavesPage() {
  return <HrLeavesClient />;
}
