import {
  SITE_NAME,
  VERIFIED_CONTACT_EMAIL,
  VERIFIED_LOGO_PATH,
  VERIFIED_SOCIAL_PROFILES,
} from "../site.ts";
import type { Discipline, SelectedProject } from "../../types/homepage.ts";

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function buildOrganizationSchema(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name: SITE_NAME,
    url: siteUrl,
    logo: {
      "@type": "ImageObject",
      url: `${siteUrl}${VERIFIED_LOGO_PATH}`,
    },
    email: VERIFIED_CONTACT_EMAIL,
    sameAs: [...VERIFIED_SOCIAL_PROFILES],
    description:
      "ÖTZI is a social media management, creative production, and AI automation agency serving brands with strategic direction, content production, paid campaigns, Google Business Profile management, and SEO.",
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer service",
      email: VERIFIED_CONTACT_EMAIL,
      url: `${siteUrl}/contact`,
    },
  };
}

export function buildWebSiteSchema(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name: SITE_NAME,
    url: siteUrl,
    description: "ÖTZI — Social Media Management & Creative Production",
    publisher: {
      "@id": `${siteUrl}/#organization`,
    },
  };
}

export function buildBreadcrumbSchema(siteUrl: string, items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: item.path === "/" ? siteUrl : `${siteUrl}${item.path}`,
    })),
  };
}

export function buildServicesCatalogSchema(
  siteUrl: string,
  disciplines: Pick<Discipline, "id" | "title" | "description" | "deliverables">[]
) {
  return {
    "@context": "https://schema.org",
    "@type": "OfferCatalog",
    "@id": `${siteUrl}/services#catalog`,
    name: "ÖTZI Core Agency Services",
    url: `${siteUrl}/services`,
    provider: {
      "@id": `${siteUrl}/#organization`,
    },
    itemListElement: disciplines.map((d, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      item: {
        "@type": "Service",
        "@id": `${siteUrl}/services#${d.id}`,
        name: d.title,
        description: d.description,
        serviceType: d.deliverables.join(", "),
        provider: {
          "@id": `${siteUrl}/#organization`,
        },
        url: `${siteUrl}/services#${d.id}`,
      },
    })),
  };
}

export function buildCreativeWorkSchema(
  siteUrl: string,
  project: Pick<
    SelectedProject,
    "slug" | "title" | "summary" | "discipline" | "year" | "assetType" | "platform"
  >
) {
  const projectUrl = `${siteUrl}/work/${project.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    "@id": `${projectUrl}#work`,
    name: project.title,
    url: projectUrl,
    description:
      project.summary ||
      `${project.title} — ÖTZI ${project.assetType} production for ${project.platform}.`,
    genre: project.discipline || "Creative Production",
    dateCreated: project.year,
    creator: {
      "@id": `${siteUrl}/#organization`,
    },
  };
}
