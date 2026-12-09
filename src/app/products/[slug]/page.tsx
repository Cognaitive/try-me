import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ToolJsonLd } from "@/components/JsonLd";
import { ToolDetail } from "@/components/ToolDetail";
import { getTool, productTools } from "@/data/tools";
import { createPageMetadata } from "@/lib/seo";

export const generateStaticParams = () => productTools.map((t) => ({ slug: t.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool || tool.category !== "product") return {};
  return createPageMetadata({
    title: tool.seoTitle,
    description: tool.seoDescription,
    path: `/products/${tool.slug}`,
    keywords: tool.seoKeywords,
  });
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool || tool.category !== "product") notFound();
  return (
    <>
      <ToolJsonLd tool={tool} />
      <ToolDetail tool={tool} />
    </>
  );
}
