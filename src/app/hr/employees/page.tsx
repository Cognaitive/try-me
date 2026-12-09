import type { Metadata } from "next";
import { HrEmployeesClient } from "@/components/hr/HrEmployeesClient";

export const metadata: Metadata = {
  title: "People",
};

export default function HrEmployeesPage() {
  return <HrEmployeesClient />;
}
