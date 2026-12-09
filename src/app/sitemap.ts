import type { MetadataRoute } from "next";

export const dynamic = "force-static";
export const revalidate = false;

const BASE_URL = "https://www.cognaitive.in";

type ChangeFrequency = NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;

const routes: {
  path: string;
  priority: number;
  changeFrequency: ChangeFrequency;
}[] = [
  { path: "", priority: 1.0, changeFrequency: "weekly" },
  { path: "/products", priority: 0.8, changeFrequency: "weekly" },
  { path: "/services", priority: 0.8, changeFrequency: "weekly" },
  { path: "/contact", priority: 0.8, changeFrequency: "monthly" },
  { path: "/about", priority: 0.6, changeFrequency: "monthly" },
  { path: "/about/founder", priority: 0.6, changeFrequency: "monthly" },
  { path: "/products/cognivision", priority: 0.7, changeFrequency: "monthly" },
  { path: "/products/try-me", priority: 0.7, changeFrequency: "monthly" },
  { path: "/products/cogneducate", priority: 0.7, changeFrequency: "monthly" },
  { path: "/products/cognafacture", priority: 0.7, changeFrequency: "monthly" },
  { path: "/services/logiflow", priority: 0.7, changeFrequency: "monthly" },
  { path: "/services/cognaloom", priority: 0.7, changeFrequency: "monthly" },
  { path: "/jobs", priority: 0.7, changeFrequency: "weekly" },
  { path: "/jobs/data-engineering-intern", priority: 0.6, changeFrequency: "weekly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return routes.map(({ path, priority, changeFrequency }) => ({
    url: `${BASE_URL}${path}`,
    changeFrequency,
    priority,
  }));
}
