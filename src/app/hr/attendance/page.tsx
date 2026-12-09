import type { Metadata } from "next";
import { HrAttendanceClient } from "@/components/hr/HrAttendanceClient";

export const metadata: Metadata = {
  title: "Attendance",
};

export default function HrAttendancePage() {
  return <HrAttendanceClient />;
}
