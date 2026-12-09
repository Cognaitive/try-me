import type { Metadata } from "next";
import { HrWorkspaceClient } from "@/components/hr/HrWorkspaceClient";

export const metadata: Metadata = { title: "Workspace" };

export default function HrWorkspacePage() {
  return <HrWorkspaceClient />;
}
