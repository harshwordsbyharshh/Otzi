import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/site";
import { getPublishedProjectSitemapEntries } from "@/lib/supabase/projects";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Stable timestamp for static agency pages so crawlers do not receive synthetic new Date() values per request
const STATIC_ROUTE_LAST_MODIFIED = new Date("2026-12-07T00:00:00.000Z");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteUrl();

  // 1. Static Public Pages
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}`,
      lastModified: STATIC_ROUTE_LAST_MODIFIED,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/work`,
      lastModified: STATIC_ROUTE_LAST_MODIFIED,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/services`,
      lastModified: STATIC_ROUTE_LAST_MODIFIED,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/about`,
      lastModified: STATIC_ROUTE_LAST_MODIFIED,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/contact`,
      lastModified: STATIC_ROUTE_LAST_MODIFIED,
      changeFrequency: "monthly",
      priority: 0.8,
    },
  ];

  // 2. Published Projects Dynamic Routes (lightweight slug + updated_at query, zero media signing)
  let publishedProjectRoutes: MetadataRoute.Sitemap = [];
  try {
    const entries = await getPublishedProjectSitemapEntries();
    publishedProjectRoutes = entries.map((entry) => ({
      url: `${baseUrl}/work/${entry.slug}`,
      lastModified: entry.lastModified,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    }));
  } catch {
    publishedProjectRoutes = [];
  }

  return [...staticRoutes, ...publishedProjectRoutes];
}
