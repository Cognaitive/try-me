import type { Metadata } from "next";
import { CategoryOverview } from "@/components/CategoryOverview";
import { GradientText } from "@/components/ui";
import { productTools } from "@/data/tools";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Products",
  description:
    "AI software-as-a-service products by Cogn'AI'tive, including Cognivision, Cogneducate, Cognafacture, and Try Me virtual try-on.",
  path: "/products",
  keywords: [
    "YouTube video analysis",
    "video summarization",
    "virtual try-on",
    "AR try-on",
    "watch try-on",
    "Cogneducate",
    "campus SaaS",
    "school management software",
    "AI manufacturing analytics",
    "CRM",
    "ERP",
  ],
});

export default function ProductsPage() {
  return (
    <CategoryOverview
      eyebrow="Software as a Service"
      title={<>Products you can <GradientText>use today</GradientText></>}
      subtitle="Self-serve AI tools with real depth, from YouTube video analysis and campus ops to factory intelligence and virtual try-on."
      items={productTools}
    />
  );
}
