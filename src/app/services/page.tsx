import type { Metadata } from "next";
import { CategoryOverview } from "@/components/CategoryOverview";
import { GradientText } from "@/components/ui";
import { serviceTools } from "@/data/tools";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Services",
  description:
    "Bespoke AI service-as-a-service platforms by Cogn'AI'tive, including LogiFlow courier aggregator and freight management, and Cognaloom offline-first AI ERP for apparel manufacturing.",
  path: "/services",
  keywords: [
    "courier aggregator",
    "logistics platform",
    "freight management",
    "shipment tracking",
  ],
});

export default function ServicesPage() {
  return (
    <CategoryOverview
      eyebrow="Service as a Service"
      title={<>Systems built <GradientText>around you</GradientText></>}
      subtitle="Bespoke platforms engineered around your operation, from courier aggregation and freight management to an offline-first ERP for apparel manufacturing."
      items={serviceTools}
    />
  );
}
