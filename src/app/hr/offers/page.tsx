import type { Metadata } from "next";
import { HrOffersClient } from "@/components/hr/HrOffersClient";

export const metadata: Metadata = { title: "Offers" };

export default function HrOffersPage() {
  return <HrOffersClient />;
}
