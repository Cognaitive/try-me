import type { Metadata } from "next";
import { HrPayrollClient } from "@/components/hr/HrPayrollClient";

export const metadata: Metadata = {
  title: "Payroll",
};

export default function HrPayrollPage() {
  return <HrPayrollClient />;
}
