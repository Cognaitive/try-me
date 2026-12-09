import type { Metadata } from "next";
import { HrEmailsClient } from "@/components/hr/HrEmailsClient";

export const metadata: Metadata = { title: "Emails" };

export default function HrEmailsPage() {
  return <HrEmailsClient />;
}
