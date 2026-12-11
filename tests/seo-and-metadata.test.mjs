import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  getSiteUrl,
  isPreviewDeployment,
  isNonIndexableEnvironment,
  VERIFIED_PRODUCTION_URL,
  VERIFIED_CONTACT_EMAIL,
  VERIFIED_SOCIAL_PROFILES,
} from "../lib/site.ts";
import {
  serializeJsonLd,
  buildOrganizationSchema,
  buildWebSiteSchema,
  buildBreadcrumbSchema,
  buildServicesCatalogSchema,
  buildCreativeWorkSchema,
} from "../lib/seo/structuredData.ts";

function withEnv(vars, fn) {
  const keys = [
    "NEXT_PUBLIC_SITE_URL",
    "NEXT_PUBLIC_APP_URL",
    "VERCEL_PROJECT_PRODUCTION_URL",
    "VERCEL_URL",
    "VERCEL_ENV",
    "ALLOW_STAGING_ENV",
    "NEXT_PUBLIC_SITE_NOINDEX",
    "NEXT_PUBLIC_SUPABASE_URL",
  ];
  const backup = {};
  for (const k of keys) {
    backup[k] = process.env[k];
    delete process.env[k];
  }
  for (const [k, v] of Object.entries(vars)) {
    if (v !== undefined) process.env[k] = v;
  }
  try {
    return fn();
  } finally {
    for (const k of keys) {
      if (backup[k] === undefined) delete process.env[k];
      else process.env[k] = backup[k];
    }
  }
}

test("getSiteUrl: defaults to verified otzimarketing.in fallback, normalizes URLs, enforces precedence, and ignores stale/preview hosts", () => {
  const defaultUrl = withEnv({}, () => getSiteUrl());
  assert.equal(defaultUrl, VERIFIED_PRODUCTION_URL);
  assert.equal(defaultUrl, "https://otzimarketing.in");
  assert.equal(defaultUrl.includes("otzi-coral"), false);
  assert.equal(defaultUrl.includes("otzi-vvtt"), false);

  // Stale Vercel production/deployment URLs must fall back to https://otzimarketing.in
  const staleProdUrl = withEnv(
    {
      VERCEL_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "otzi-vvtt.vercel.app",
      VERCEL_URL: "otzi-coral.vercel.app",
    },
    () => getSiteUrl()
  );
  assert.equal(staleProdUrl, "https://otzimarketing.in");

  // Preview ignores VERCEL_URL and VERCEL_PROJECT_PRODUCTION_URL
  const previewUrl = withEnv(
    {
      VERCEL_ENV: "preview",
      VERCEL_PROJECT_PRODUCTION_URL: "otzimarketing.in",
      VERCEL_URL: "otzi-git-preview-123.vercel.app",
    },
    () => ({ url: getSiteUrl(), preview: isPreviewDeployment(), nonIndexable: isNonIndexableEnvironment() })
  );
  assert.equal(previewUrl.preview, true);
  assert.equal(previewUrl.nonIndexable, true);
  assert.equal(previewUrl.url, "https://otzimarketing.in");

  // Precedence & URL normalization (trailing slashes, whitespace, missing scheme)
  const appFallback = withEnv(
    {
      NEXT_PUBLIC_APP_URL: "  otzimarketing.in///  ",
      VERCEL_PROJECT_PRODUCTION_URL: "ignored.example.com",
    },
    () => getSiteUrl()
  );
  assert.equal(appFallback, "https://otzimarketing.in");

  const customUrl = withEnv(
    {
      NEXT_PUBLIC_SITE_URL: "https://otzimarketing.in///",
      NEXT_PUBLIC_APP_URL: "https://secondary.example.com",
      VERCEL_URL: "ignored.vercel.app",
    },
    () => getSiteUrl()
  );
  assert.equal(customUrl, "https://otzimarketing.in");
});

test("isNonIndexableEnvironment: blocks preview, local staging flags, and staging Supabase ref while allowing production", () => {
  assert.equal(
    withEnv({ VERCEL_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "https://hlcwthrcglwzoeqjdctc.supabase.co" }, () =>
      isNonIndexableEnvironment()
    ),
    false
  );
  assert.equal(withEnv({ VERCEL_ENV: "preview" }, () => isNonIndexableEnvironment()), true);
  assert.equal(withEnv({ ALLOW_STAGING_ENV: "1" }, () => isNonIndexableEnvironment()), true);
  assert.equal(withEnv({ NEXT_PUBLIC_SITE_NOINDEX: "true" }, () => isNonIndexableEnvironment()), true);
  assert.equal(
    withEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://tvfrwnwplifgwlysxkot.supabase.co" }, () =>
      isNonIndexableEnvironment()
    ),
    true
  );
});

test("structuredData builders: produce valid JSON-LD grounded in verified facts without fabricated claims", () => {
  const siteUrl = "https://otzimarketing.in";
  const org = buildOrganizationSchema(siteUrl);
  assert.equal(org["@type"], "Organization");
  assert.equal(org["@id"], "https://otzimarketing.in/#organization");
  assert.equal(org.url, "https://otzimarketing.in");
  assert.equal(org.logo.url, "https://otzimarketing.in/logo.png");
  assert.equal(org.contactPoint.url, "https://otzimarketing.in/contact");
  assert.equal(org.email, VERIFIED_CONTACT_EMAIL);
  assert.deepEqual(org.sameAs, [...VERIFIED_SOCIAL_PROFILES]);
  assert.equal("aggregateRating" in org, false);
  assert.equal("address" in org, false);

  const website = buildWebSiteSchema(siteUrl);
  assert.equal(website["@type"], "WebSite");
  assert.equal(website["@id"], "https://otzimarketing.in/#website");
  assert.equal(website.publisher["@id"], `${siteUrl}/#organization`);

  const crumbs = buildBreadcrumbSchema(siteUrl, [
    { name: "Home", path: "/" },
    { name: "Services", path: "/services" },
  ]);
  assert.equal(crumbs["@type"], "BreadcrumbList");
  assert.equal(crumbs.itemListElement.length, 2);
  assert.equal(crumbs.itemListElement[1].item, `${siteUrl}/services`);

  const catalog = buildServicesCatalogSchema(siteUrl, [
    {
      id: "discipline-01",
      title: "SOCIAL MEDIA MANAGEMENT & MARKETING",
      description: "We manage your social presence.",
      deliverables: ["SOCIAL MEDIA MANAGEMENT"],
    },
  ]);
  assert.equal(catalog["@type"], "OfferCatalog");
  assert.equal(catalog["@id"], "https://otzimarketing.in/services#catalog");
  assert.equal(catalog.itemListElement[0].item["@type"], "Service");

  const work = buildCreativeWorkSchema(siteUrl, {
    slug: "sample-reel",
    title: "Sample <Reel>",
    summary: "Short summary",
    discipline: "Creative Production",
    year: "2026",
    assetType: "REEL",
    platform: "INSTAGRAM",
  });
  assert.equal(work["@type"], "CreativeWork");
  assert.equal(work["@id"], "https://otzimarketing.in/work/sample-reel#work");
  assert.equal("image" in work, false, "Must not embed expiring signed media URLs");

  const serialized = serializeJsonLd(work);
  assert.equal(serialized.includes("<"), false, "Must escape '<' to prevent script injection");
});

test("robots.ts, layout.tsx, sitemap.ts, and next.config.ts enforce non-indexable staging/preview and canonical siteUrl", () => {
  const robotsSrc = fs.readFileSync(path.resolve("app/robots.ts"), "utf-8");
  assert.ok(robotsSrc.includes("isNonIndexableEnvironment()"));
  assert.ok(robotsSrc.includes('"/admin/"'));
  assert.ok(robotsSrc.includes('"/auth/"'));
  assert.ok(robotsSrc.includes("`${baseUrl}/sitemap.xml`"));

  const layoutSrc = fs.readFileSync(path.resolve("app/layout.tsx"), "utf-8");
  assert.ok(layoutSrc.includes("isNonIndexableEnvironment()"));
  assert.ok(layoutSrc.includes("metadataBase: new URL(siteUrl)"));
  assert.ok(layoutSrc.includes("DEFAULT_OG_IMAGE_PATH"));

  const sitemapSrc = fs.readFileSync(path.resolve("app/sitemap.ts"), "utf-8");
  assert.ok(sitemapSrc.includes("getSiteUrl()"));

  const nextConfigSrc = fs.readFileSync(path.resolve("next.config.ts"), "utf-8");
  assert.ok(nextConfigSrc.includes("ALLOW_STAGING_ENV"));
  assert.ok(nextConfigSrc.includes("tvfrwnwplifgwlysxkot"));
  assert.ok(nextConfigSrc.includes("X-Robots-Tag"));
});
