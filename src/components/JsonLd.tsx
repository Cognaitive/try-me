import type { Tool } from "@/data/tools";
import { siteConfig } from "@/lib/site-config";

const sameAs = siteConfig.socials
  .map((s) => s.href)
  .filter((href) => href.startsWith("http"));

export function JsonLd() {
  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: siteConfig.name,
    alternateName: [...siteConfig.alternateNames],
    url: siteConfig.url,
    logo: `${siteConfig.url}/brand/logo-dark.png`,
    description: siteConfig.description,
    email: siteConfig.email,
    telephone: siteConfig.phone,
    sameAs,
  };

  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteConfig.name,
    alternateName: [...siteConfig.alternateNames],
    url: siteConfig.url,
    description: siteConfig.description,
    publisher: { "@type": "Organization", name: siteConfig.name, url: siteConfig.url },
    potentialAction: {
      "@type": "ReadAction",
      target: siteConfig.url,
    },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organization) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website) }} />
    </>
  );
}

export function ToolJsonLd({ tool }: { tool: Tool }) {
  const pageUrl = `${siteConfig.url}/${tool.category === "product" ? "products" : "services"}/${tool.slug}`;
  const availability =
    tool.status === "live"
      ? "https://schema.org/InStock"
      : tool.status === "beta"
        ? "https://schema.org/LimitedAvailability"
        : "https://schema.org/PreOrder";

  const provider = { "@type": "Organization" as const, name: siteConfig.name, url: siteConfig.url };

  const schema =
    tool.category === "product"
      ? {
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: tool.name,
          description: tool.summary,
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          url: tool.url ?? pageUrl,
          offers: { "@type": "Offer", availability },
          provider,
        }
      : {
          "@context": "https://schema.org",
          "@type": "Service",
          name: tool.name,
          description: tool.summary,
          serviceType: tool.name,
          url: tool.url ?? pageUrl,
          provider,
        };

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />;
}
