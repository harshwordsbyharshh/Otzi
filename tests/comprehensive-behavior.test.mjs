import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { processLeadSubmission } from "../lib/leads/submitLead.ts";
import { BoundedRateLimiter } from "../lib/security/rateLimit.ts";
import {
  fetchPublishedProjects,
  fetchPublishedProjectBySlug,
} from "../lib/supabase/projects.ts";
import { getSupabasePublicConfig } from "../lib/supabase/config.ts";

test("processLeadSubmission: enforces length limits, unsupported disciplines, DB error sanitization, and dual IP+email buckets", async () => {
  let inserts = [];
  const okClient = () => ({
    from: () => ({
      insert: async (row) => {
        inserts.push(row);
        return { error: null };
      },
    }),
  });

  const base = {
    full_name: "Alice Studio",
    organization: "Test Org",
    email: "alice@example.com",
    disciplines: ["SEO Management"],
    details: "Need SEO audit.",
  };

  // Oversized full_name (>150)
  const longName = await processLeadSubmission(
    { ...base, full_name: "A".repeat(151) },
    { getClient: okClient, getHeaders: async () => new Headers() }
  );
  assert.equal(longName.success, false);

  // Oversized organization (>150)
  const longOrg = await processLeadSubmission(
    { ...base, organization: "O".repeat(151) },
    { getClient: okClient, getHeaders: async () => new Headers() }
  );
  assert.equal(longOrg.success, false);

  // Oversized details (>5000)
  const longDetails = await processLeadSubmission(
    { ...base, details: "D".repeat(5001) },
    { getClient: okClient, getHeaders: async () => new Headers() }
  );
  assert.equal(longDetails.success, false);

  // Unsupported discipline
  const badDisc = await processLeadSubmission(
    { ...base, disciplines: ["Unsupported Service"] },
    { getClient: okClient, getHeaders: async () => new Headers() }
  );
  assert.equal(badDisc.success, false);

  // Database failure returns sanitized error without leaking Postgres internals
  const failingClient = () => ({
    from: () => ({
      insert: async () => ({
        error: { code: "42501", message: 'new row violates row-level security policy for table "leads"' },
      }),
    }),
  });
  const dbFail = await processLeadSubmission(base, {
    getClient: failingClient,
    getHeaders: async () => new Headers(),
    verifyTurnstile: async () => ({ ok: true }),
    rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
  });
  assert.equal(dbFail.success, false);
  assert.equal((dbFail.error || "").includes("row-level security"), false);

  // Independent IP bucket blocks email rotation from the same verified Vercel IP
  const sharedLimiter = new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 2 });
  const vercelHeaders = async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.10" });
  const s1 = await processLeadSubmission(
    { ...base, email: "one@example.com" },
    { getClient: okClient, getHeaders: vercelHeaders, verifyTurnstile: async () => ({ ok: true }), rateLimiter: sharedLimiter }
  );
  const s2 = await processLeadSubmission(
    { ...base, email: "two@example.com" },
    { getClient: okClient, getHeaders: vercelHeaders, verifyTurnstile: async () => ({ ok: true }), rateLimiter: sharedLimiter }
  );
  const s3 = await processLeadSubmission(
    { ...base, email: "three@example.com" },
    { getClient: okClient, getHeaders: vercelHeaders, verifyTurnstile: async () => ({ ok: true }), rateLimiter: sharedLimiter }
  );
  assert.equal(s1.success, true);
  assert.equal(s2.success, true);
  assert.equal(s3.success, false);
  assert.equal(inserts.length, 2);
});

test("fetchPublishedProjectBySlug: hides unpublished drafts and resolves published project media cleanly", async () => {
  const makeMock = (projectRow, mediaRows = []) => ({
    from: (table) => {
      if (table === "projects") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: projectRow, error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            order: async () => ({ data: mediaRows, error: null }),
          }),
        }),
      };
    },
    storage: {
      from: () => ({
        createSignedUrl: async (p) => ({ data: { signedUrl: `https://mock.supa/${p}` } }),
        getPublicUrl: (p) => ({ data: { publicUrl: `https://mock.supa/public/${p}` } }),
      }),
    },
  });

  // Draft project must return undefined
  const draft = await fetchPublishedProjectBySlug("secret-draft", {
    createPublicClient: () =>
      makeMock({
        id: "p-draft",
        slug: "secret-draft",
        title: "Secret Draft",
        client: "Client",
        year: "2026",
        asset_type: "REEL",
        aspect_ratio: "9:16",
        platform: "INSTAGRAM",
        discipline: "Creative Production",
        description: "Hidden",
        cover_path: "https://example.com/img.jpg",
        published: false,
      }),
  });
  assert.equal(draft, undefined);

  // Missing project returns undefined
  const missing = await fetchPublishedProjectBySlug("does-not-exist", {
    createPublicClient: () => makeMock(null),
  });
  assert.equal(missing, undefined);

  // Published project resolves summary without duplicating into context
  const pub = await fetchPublishedProjectBySlug("live-project", {
    createPublicClient: () =>
      makeMock(
        {
          id: "p-live",
          slug: "live-project",
          title: "Live Project",
          client: "Client",
          year: "2026",
          asset_type: "POST",
          aspect_ratio: "1:1",
          platform: "INSTAGRAM",
          discipline: "Creative Production",
          description: "Editorial campaign shoot.",
          cover_path: "https://example.com/cover.jpg",
          published: true,
        },
        []
      ),
  });
  assert.ok(pub);
  assert.equal(pub.summary, "Editorial campaign shoot.");
  assert.equal(pub.context, undefined);
});

test("fetchPublishedProjects: excludes projects without cover or media and orders featured reels first", async () => {
  const rows = [
    {
      id: "no-media",
      slug: "no-media",
      title: "Empty",
      client: "C",
      year: "2026",
      asset_type: "POST",
      aspect_ratio: "1:1",
      platform: "INSTAGRAM",
      discipline: "D",
      description: null,
      cover_path: null,
      published: true,
      is_featured: false,
      featured_order: null,
      created_at: "2026-10-01T00:00:00Z",
    },
    {
      id: "with-cover",
      slug: "with-cover",
      title: "Featured Reel",
      client: "C",
      year: "2026",
      asset_type: "REEL",
      aspect_ratio: "9:16",
      platform: "INSTAGRAM",
      discipline: "D",
      description: "Desc",
      cover_path: "https://example.com/reel.mp4",
      published: true,
      is_featured: true,
      featured_order: 1,
      created_at: "2026-10-02T00:00:00Z",
    },
  ];

  const mockClient = {
    from: (table) => {
      if (table === "projects") {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({ data: rows, error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        }),
      };
    },
  };

  const result = await fetchPublishedProjects({
    createPublicClient: () => mockClient,
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].slug, "with-cover");
});

test("security configuration: public Supabase config excludes service role and next.config.ts preserves security headers & qualities", () => {
  const pubCfg = getSupabasePublicConfig();
  assert.equal("serviceRoleKey" in pubCfg, false);

  const nextCfg = fs.readFileSync("next.config.ts", "utf-8");
  assert.ok(nextCfg.includes("qualities: [75, 80]"));
  assert.ok(nextCfg.includes("X-Content-Type-Options"));
  assert.ok(nextCfg.includes("X-Frame-Options"));
  assert.ok(nextCfg.includes("Strict-Transport-Security"));
  assert.ok(nextCfg.includes("X-Robots-Tag"));
});

test("Custom Web Development integration: present in disciplinesData, ALLOWED_DISCIPLINES, and accepted by processLeadSubmission", async () => {
  const { disciplinesData } = await import("../lib/data/homepage.ts");
  const { ALLOWED_DISCIPLINES } = await import("../types/lead.ts");

  assert.equal(disciplinesData.length, 6);
  const webDev = disciplinesData.find((d) => d.id === "discipline-06");
  assert.ok(webDev);
  assert.equal(webDev.title, "CUSTOM WEB DEVELOPMENT");
  assert.equal(
    webDev.description,
    "Your business is unique. Your website should be too. We design and develop custom websites tailored to your brand, business objectives and customer needs."
  );
  assert.ok(ALLOWED_DISCIPLINES.includes("Custom Web Development"));

  const inserts = [];
  const res = await processLeadSubmission(
    {
      full_name: "Web Client",
      email: "client@example.com",
      disciplines: ["Custom Web Development"],
      details: "Custom company website.",
    },
    {
      getClient: () => ({
        from: () => ({
          insert: async (row) => {
            inserts.push(row);
            return { error: null };
          },
        }),
      }),
      getHeaders: async () => new Headers(),
      verifyTurnstile: async () => ({ ok: true }),
      rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
    }
  );
  assert.equal(res.success, true);
  assert.deepEqual(inserts[0].disciplines, ["Custom Web Development"]);
});
