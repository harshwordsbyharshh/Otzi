import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  getSiteUrl,
  isPreviewDeployment,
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

test("getSiteUrl: defaults to verified otzi-vvtt.vercel.app fallback and ignores preview VERCEL_URL", () => {
  const defaultUrl = withEnv({}, () => getSiteUrl());
  assert.equal(defaultUrl, VERIFIED_PRODUCTION_URL);
  assert.equal(defaultUrl, "https://otzi-vvtt.vercel.app");
  assert.equal(defaultUrl.includes("otzi-coral"), false);

  const previewUrl = withEnv(
    {
      VERCEL_ENV: "preview",
      VERCEL_URL: "otzi-git-preview-123.vercel.app",
    },
    () => ({ url: getSiteUrl(), preview: isPreviewDeployment() })
  );
  assert.equal(previewUrl.preview, true);
  assert.equal(previewUrl.url, "https://otzi-vvtt.vercel.app");

  const customUrl = withEnv(
    {
      NEXT_PUBLIC_SITE_URL: "https://otzimarketing.in/",
      VERCEL_URL: "ignored.vercel.app",
    },
    () => getSiteUrl()
  );
  assert.equal(customUrl, "https://otzimarketing.in");
});

test("structuredData builders: produce valid JSON-LD grounded in verified facts without fabricated claims", () => {
  const siteUrl = "https://otzi-vvtt.vercel.app";
  const org = buildOrganizationSchema(siteUrl);
  assert.equal(org["@type"], "Organization");
  assert.equal(org.email, VERIFIED_CONTACT_EMAIL);
  assert.deepEqual(org.sameAs, [...VERIFIED_SOCIAL_PROFILES]);
  assert.equal("aggregateRating" in org, false);
  assert.equal("address" in org, false);

  const website = buildWebSiteSchema(siteUrl);
  assert.equal(website["@type"], "WebSite");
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
  assert.equal("image" in work, false, "Must not embed expiring signed media URLs");

  const serialized = serializeJsonLd(work);
  assert.equal(serialized.includes("<"), false, "Must escape '<' to prevent script injection");
});

test("robots.ts and layout.tsx enforce preview noindex and admin disallow", () => {
  const robotsSrc = fs.readFileSync(path.resolve("app/robots.ts"), "utf-8");
  assert.ok(robotsSrc.includes("isPreviewDeployment()"));
  assert.ok(robotsSrc.includes('"/admin/"'));
  assert.ok(robotsSrc.includes('"/auth/"'));

  const layoutSrc = fs.readFileSync(path.resolve("app/layout.tsx"), "utf-8");
  assert.ok(layoutSrc.includes("isPreviewDeployment()"));
  assert.ok(layoutSrc.includes("DEFAULT_OG_IMAGE_PATH"));
});
