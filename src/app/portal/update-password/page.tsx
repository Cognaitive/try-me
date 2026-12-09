import type { Metadata } from "next";
import { UpdatePasswordClient } from "@/components/portal/UpdatePasswordClient";

export const metadata: Metadata = {
  title: "Set new portal password",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PortalUpdatePasswordPage() {
  return <UpdatePasswordClient />;
}
