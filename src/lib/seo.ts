import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";

const ogImage = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "cogn·ai·tive | AI software & services | cognaitive.in",
};

export function createPageMetadata({
  title,
  description,
  path = "",
  keywords,
}: {
  title: string;
  description: string;
  path?: string;
  keywords?: string[];
}): Metadata {
  const url = `${siteConfig.url}${path}`;
  const fullTitle = path ? `${title} | ${siteConfig.name}` : title;

  return {
    ...(path === "" ? { title: { absolute: title } } : { title }),
    description,
    keywords: keywords ? [...keywords, ...siteConfig.keywords] : [...siteConfig.keywords],
    alternates: { canonical: url },
    openGraph: {
      title: fullTitle,
      description,
      url,
      siteName: siteConfig.name,
      locale: "en_IN",
      type: "website",
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [ogImage.url],
    },
    robots: { index: true, follow: true },
  };
}

export const rootMetadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: "cogn·ai·tive | AI software & services | cognaitive.in",
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  keywords: [...siteConfig.keywords],
  alternates: { canonical: siteConfig.url },
  openGraph: {
    title: "cogn·ai·tive | AI software & services | cognaitive.in",
    description: siteConfig.description,
    url: siteConfig.url,
    siteName: siteConfig.name,
    locale: "en_IN",
    type: "website",
    images: [ogImage],
  },
  twitter: {
    card: "summary_large_image",
    title: "cogn·ai·tive | AI software & services | cognaitive.in",
    description: siteConfig.description,
    images: [ogImage.url],
  },
  robots: { index: true, follow: true },
};
