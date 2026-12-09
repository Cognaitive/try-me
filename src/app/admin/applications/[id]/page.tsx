import type { Metadata } from "next";
import { AdminApplicationPage } from "@/components/admin/AdminApplicationPage";

export const metadata: Metadata = {
  title: "Candidate",
  robots: { index: false, follow: false },
};

export default function AdminApplicationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <AdminApplicationPage params={params} />;
}
