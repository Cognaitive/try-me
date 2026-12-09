import type { Metadata } from "next";
import { HrGoalsClient } from "@/components/hr/HrGoalsClient";

export const metadata: Metadata = { title: "Goals" };

export default function HrGoalsPage() {
  return <HrGoalsClient />;
}
