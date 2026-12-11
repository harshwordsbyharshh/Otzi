import test from "node:test";
import assert from "node:assert/strict";

import {
  LEGACY_PRODUCTION_HOST,
  PRIMARY_PRODUCTION_ORIGIN,
  resolveLegacyDomainRedirect,
} from "../lib/security/legacyRedirect.ts";

test("legacy domain redirects public routes from otzi-vvtt.vercel.app to https://otzimarketing.in", () => {
  const cases = [
    ["/", "", `${PRIMARY_PRODUCTION_ORIGIN}/`],
    ["/services", "", `${PRIMARY_PRODUCTION_ORIGIN}/services`],
    ["/about", "", `${PRIMARY_PRODUCTION_ORIGIN}/about`],
    ["/contact", "", `${PRIMARY_PRODUCTION_ORIGIN}/contact`],
    ["/work", "", `${PRIMARY_PRODUCTION_ORIGIN}/work`],
    [
      "/work/beyond-the-smile-kotalwar-dental",
      "",
      `${PRIMARY_PRODUCTION_ORIGIN}/work/beyond-the-smile-kotalwar-dental`,
    ],
    [
      "/work/dental-awareness-dr-rani-jadhav",
      "?utm_source=instagram&ref=bio",
      `${PRIMARY_PRODUCTION_ORIGIN}/work/dental-awareness-dr-rani-jadhav?utm_source=instagram&ref=bio`,
    ],
    ["/", "?fbclid=abc123", `${PRIMARY_PRODUCTION_ORIGIN}/?fbclid=abc123`],
    ["/case-studies", "", `${PRIMARY_PRODUCTION_ORIGIN}/case-studies`],
  ];

  for (const [pathname, search, expected] of cases) {
    assert.equal(
      resolveLegacyDomainRedirect({
        hostHeader: LEGACY_PRODUCTION_HOST,
        method: "GET",
        pathname,
        search,
      }),
      expected,
      `GET ${pathname}${search} should redirect to ${expected}`
    );
    assert.equal(
      resolveLegacyDomainRedirect({
        hostHeader: `${LEGACY_PRODUCTION_HOST}:443`,
        method: "HEAD",
        pathname,
        search,
      }),
      expected,
      `HEAD ${pathname}${search} should redirect to ${expected}`
    );
  }
});

test("legacy domain excludes admin, auth, api, _next, static assets, robots.txt, and sitemap.xml", () => {
  const excludedPaths = [
    "/admin",
    "/admin/login",
    "/admin/dashboard",
    "/admin/leads",
    "/admin/leads?lead=123",
    "/admin/projects/new",
    "/auth",
    "/auth/callback",
    "/api/health",
    "/_next/static/chunk.js",
    "/_next/data/build-id/work.json",
    "/images/otzi-hero.png",
    "/favicon.ico",
    "/robots.txt",
    "/sitemap.xml",
    "//evil.com",
    "/work/nested/extra",
  ];

  for (const pathname of excludedPaths) {
    assert.equal(
      resolveLegacyDomainRedirect({
        hostHeader: LEGACY_PRODUCTION_HOST,
        method: "GET",
        pathname,
      }),
      null,
      `Expected ${pathname} to be excluded from legacy domain redirect`
    );
  }
});

test("legacy domain never redirects non-GET/HEAD requests or Server Action requests", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
    assert.equal(
      resolveLegacyDomainRedirect({
        hostHeader: LEGACY_PRODUCTION_HOST,
        method,
        pathname: "/contact",
      }),
      null,
      `Method ${method} must not be redirected`
    );
  }

  assert.equal(
    resolveLegacyDomainRedirect({
      hostHeader: LEGACY_PRODUCTION_HOST,
      method: "GET",
      pathname: "/contact",
      hasNextActionHeader: true,
    }),
    null,
    "Server Action requests must not be redirected"
  );
});

test("primary domain, www, localhost, staging, and preview hosts never redirect", () => {
  const nonLegacyHosts = [
    "otzimarketing.in",
    "www.otzimarketing.in",
    "localhost:3000",
    "localhost:3001",
    "127.0.0.1:3001",
    "otzi-vvtt-9nspd5mcm-otzi1.vercel.app",
    "otzi-vvtt-git-feat-legacy-domain-redirects-otzi1.vercel.app",
    "",
  ];

  for (const hostHeader of nonLegacyHosts) {
    assert.equal(
      resolveLegacyDomainRedirect({
        hostHeader,
        method: "GET",
        pathname: "/services",
        search: "?a=1",
      }),
      null,
      `Host ${hostHeader || "<empty>"} must not redirect`
    );
  }
});
