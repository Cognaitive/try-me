import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ToolJsonLd } from "@/components/JsonLd";
import { ToolDetail } from "@/components/ToolDetail";
import { getTool, serviceTools } from "@/data/tools";
import { createPageMetadata } from "@/lib/seo";

export const generateStaticParams = () => serviceTools.map((t) => ({ slug: t.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool || tool.category !== "service") return {};
  return createPageMetadata({
    title: tool.seoTitle,
    description: tool.seoDescription,
    path: `/services/${tool.slug}`,
    keywords: tool.seoKeywords,
  });
}

export default async function ServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool || tool.category !== "service") notFound();
  return (
    <>
      <ToolJsonLd tool={tool} />
      <ToolDetail tool={tool} />
    </>
  );
}
