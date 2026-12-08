import test from "node:test";
import assert from "node:assert/strict";

import { verifyAdminAuth } from "../lib/supabase/auth.ts";
import {
  isValidUuid,
  isValidSlug,
  isValidYear,
  isValidEmail,
  isAllowedAssetType,
  isAllowedPlatform,
  isAllowedAspectRatio,
  isSafeCoverPath,
  sanitizeDisciplines,
  resolveSafeAuthRedirectPath,
  sanitizeAltText,
} from "../lib/security/validation.ts";
import { BoundedRateLimiter } from "../lib/security/rateLimit.ts";
import { processLeadSubmission } from "../lib/leads/submitLead.ts";
import { detectMediaMimeFromBytes } from "../lib/media/magicBytes.ts";

function makeMockAuthClient({ user, profile, profileError = null }) {
  return {
    auth: {
      getUser: async () => ({ data: { user } }),
    },
    from: (table) => {
      assert.equal(table, "profiles");
      return {
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: profile,
              error: profileError,
            }),
          }),
        }),
      };
    },
  };
}

test("verifyAdminAuth: rejects unauthenticated callers", async () => {
  await assert.rejects(
    () =>
      verifyAdminAuth(async () =>
        makeMockAuthClient({ user: null, profile: null })
      ),
    /UNAUTHORIZED: Session expired or invalid\./
  );
});

test("verifyAdminAuth: rejects missing profile or viewer role", async () => {
  await assert.rejects(
    () =>
      verifyAdminAuth(async () =>
        makeMockAuthClient({
          user: { id: "user-1" },
          profile: null,
          profileError: { message: "No rows" },
        })
      ),
    /UNAUTHORIZED: Insufficient permissions\./
  );

  await assert.rejects(
    () =>
      verifyAdminAuth(async () =>
        makeMockAuthClient({
          user: { id: "user-2" },
          profile: { role: "viewer" },
        })
      ),
    /UNAUTHORIZED: Insufficient permissions\./
  );
});

test("verifyAdminAuth: allows admin and editor roles", async () => {
  for (const role of ["admin", "editor"]) {
    const mockClient = makeMockAuthClient({
      user: { id: `user-${role}` },
      profile: { role },
    });
    const res = await verifyAdminAuth(async () => mockClient);
    assert.equal(res.role, role);
    assert.equal(res.user.id, `user-${role}`);
    assert.equal(res.supabase, mockClient);
  }
});

test("resolveSafeAuthRedirectPath: allows safe internal admin routes and blocks open-redirect bypasses", () => {
  assert.equal(
    resolveSafeAuthRedirectPath("/admin/reset-password"),
    "/admin/reset-password"
  );
  assert.equal(
    resolveSafeAuthRedirectPath("/admin/dashboard"),
    "/admin/dashboard"
  );
  assert.equal(
    resolveSafeAuthRedirectPath("/admin/projects/123/edit?tab=media"),
    "/admin/projects/123/edit?tab=media"
  );

  const attacks = [
    undefined,
    null,
    "",
    "//evil.com",
    "/\\evil.com",
    "/%2f/evil.com",
    "%2f%2fevil.com",
    "/%252f%252fevil.com",
    "%252f%252fevil.com",
    "https://evil.com/admin/dashboard",
    "javascript:alert(1)",
    "/admin/login",
    "/other-route",
    "/admin/reset-password\r\nSet-Cookie: a=b",
  ];

  for (const payload of attacks) {
    assert.equal(
      resolveSafeAuthRedirectPath(payload, "/admin/reset-password"),
      "/admin/reset-password",
      `Failed to block payload: ${String(payload)}`
    );
  }
});

test("validation helpers: enforce strict format, allowlists, and bounds", () => {
  assert.equal(isValidUuid("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isValidUuid("not-a-uuid"), false);
  assert.equal(isValidUuid(""), false);

  assert.equal(isValidSlug("otzi-studio-2026"), true);
  assert.equal(isValidSlug("Otzi_Bad"), false);
  assert.equal(isValidSlug("../escape"), false);

  assert.equal(isValidYear("2026"), true);
  assert.equal(isValidYear("2025-2026"), true);
  assert.equal(isValidYear("1800"), false);

  assert.equal(isValidEmail("studio@otzi.example"), true);
  assert.equal(isValidEmail("bad..dots@otzi.example"), false);
  assert.equal(isValidEmail("missing-domain@localhost"), false);

  assert.equal(isAllowedAssetType("REEL"), true);
  assert.equal(isAllowedAssetType("EXE"), false);
  assert.equal(isAllowedPlatform("INSTAGRAM"), true);
  assert.equal(isAllowedPlatform("TIKTOK_UNKNOWN"), false);
  assert.equal(isAllowedAspectRatio("9:16"), true);
  assert.equal(isAllowedAspectRatio("21:9"), false);

  assert.equal(isSafeCoverPath("projects/uuid/cover.jpg"), true);
  assert.equal(isSafeCoverPath(null), true);
  assert.equal(isSafeCoverPath("../secret"), false);
  assert.equal(isSafeCoverPath("javascript:alert(1)"), false);

  const deduped = sanitizeDisciplines([
    "Creative Production",
    "Creative Production",
    "AI Agents",
  ]);
  assert.equal(deduped.valid, true);
  assert.deepEqual(deduped.disciplines, ["Creative Production", "AI Agents"]);

  const badDiscipline = sanitizeDisciplines(["Creative Production", "<script>"]);
  assert.equal(badDiscipline.valid, false);

  assert.deepEqual(sanitizeAltText("  BTS Shot  "), {
    valid: true,
    altText: "BTS Shot",
  });
  assert.equal(sanitizeAltText("x".repeat(301)).valid, false);
});

test("BoundedRateLimiter: enforces burst limit, expiry reset, and maxEntries cap", () => {
  const limiter = new BoundedRateLimiter({
    windowMs: 60_000,
    maxRequests: 2,
    maxEntries: 3,
  });

  assert.equal(limiter.check("k1", 1000).allowed, true);
  assert.equal(limiter.check("k1", 1100).allowed, true);
  const blocked = limiter.check("k1", 1200);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  // After window expires, key resets
  assert.equal(limiter.check("k1", 62_000).allowed, true);

  // Eviction keeps store size bounded at maxEntries=3
  limiter.check("a", 62_000);
  limiter.check("b", 62_000);
  limiter.check("c", 62_000);
  limiter.check("d", 62_000);
  assert.equal(limiter.size, 3);
});

test("processLeadSubmission: honeypot drops silently, rate limiter blocks bursts, and valid payload inserts", async () => {
  let insertCalls = [];
  const makeMockPublicClient = () => ({
    from: (table) => {
      assert.equal(table, "leads");
      return {
        insert: async (payload) => {
          insertCalls.push(payload);
          return { error: null };
        },
      };
    },
  });

  const basePayload = {
    full_name: "Test Lead",
    organization: "ÖTZI Client",
    email: "Lead@Example.com",
    disciplines: ["Creative Production", "Creative Production", "AI Agents"],
    details: "Launch film production for Q4.",
  };

  // 1. Honeypot triggered -> silent success, zero DB writes
  const botRes = await processLeadSubmission(
    { ...basePayload, website: "https://spam.example" },
    {
      getClient: makeMockPublicClient,
      getHeaders: async () => new Headers(),
      rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 2 }),
    }
  );
  assert.equal(botRes.success, true);
  assert.equal(insertCalls.length, 0);

  // 2. Invalid input rejected -> zero DB writes
  const badRes = await processLeadSubmission(
    { ...basePayload, email: "invalid-email" },
    {
      getClient: makeMockPublicClient,
      getHeaders: async () => new Headers(),
      rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 2 }),
    }
  );
  assert.equal(badRes.success, false);
  assert.equal(insertCalls.length, 0);

  // 3. Valid submission inserts sanitized record + deduped disciplines; spoofed X-Forwarded-For cannot evade email bucket
  const sharedLimiter = new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 2 });
  const r1 = await processLeadSubmission(basePayload, {
    getClient: makeMockPublicClient,
    getHeaders: async () => new Headers({ "x-forwarded-for": "1.1.1.1" }),
    verifyTurnstile: async () => ({ ok: true }),
    rateLimiter: sharedLimiter,
  });
  const r2 = await processLeadSubmission(basePayload, {
    getClient: makeMockPublicClient,
    getHeaders: async () => new Headers({ "x-forwarded-for": "2.2.2.2" }),
    verifyTurnstile: async () => ({ ok: true }),
    rateLimiter: sharedLimiter,
  });
  const r3 = await processLeadSubmission(basePayload, {
    getClient: makeMockPublicClient,
    getHeaders: async () => new Headers({ "x-forwarded-for": "3.3.3.3" }),
    verifyTurnstile: async () => ({ ok: true }),
    rateLimiter: sharedLimiter,
  });

  assert.equal(r1.success, true);
  assert.equal(r2.success, true);
  assert.equal(r3.success, false);
  assert.match(r3.error || "", /Too many inquiries/i);
  assert.equal(insertCalls.length, 2);
  assert.equal(insertCalls[0].email, "lead@example.com");
  assert.deepEqual(insertCalls[0].disciplines, ["Creative Production", "AI Agents"]);
  assert.equal(insertCalls[0].status, "new");
});

test("detectMediaMimeFromBytes: detects valid signatures and rejects spoofed HTML/text payloads", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webp = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
  ]);
  const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);
  const mp4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const spoofedHtml = new TextEncoder().encode("<html><script>alert(1)</script></html>");

  assert.equal(detectMediaMimeFromBytes(jpeg), "image/jpeg");
  assert.equal(detectMediaMimeFromBytes(png), "image/png");
  assert.equal(detectMediaMimeFromBytes(webp), "image/webp");
  assert.equal(detectMediaMimeFromBytes(webm), "video/webm");
  assert.equal(detectMediaMimeFromBytes(mp4), "video/mp4");
  assert.equal(detectMediaMimeFromBytes(spoofedHtml), null);
  assert.equal(detectMediaMimeFromBytes(new Uint8Array([0xff, 0xd8])), null);
});

test("processLeadSubmission: fails closed when server-only service-role client is unavailable", async () => {
  const res = await processLeadSubmission(
    {
      full_name: "Fail Closed Test",
      email: "failclosed@example.com",
      disciplines: ["Custom Web Development"],
      details: "Testing missing service role client fails safely without anon fallback.",
    },
    {
      getClient: () => null,
      getHeaders: async () => new Headers(),
      verifyTurnstile: async () => ({ ok: true }),
      rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 10 }),
    }
  );
  assert.equal(res.success, false);
  assert.match(res.error || "", /Unable to record your enquiry/i);
});

test("client components never import createServiceRoleClient or reference SUPABASE_SERVICE_ROLE_KEY", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = process.cwd();
  const scanDirs = ["app", "components"].map((d) => path.join(root, d));

  function walk(dir, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) out.push(full);
    }
    return out;
  }

  for (const dir of scanDirs) {
    for (const file of walk(dir)) {
      const src = fs.readFileSync(file, "utf8");
      const isClient = /^\s*["']use client["']/.test(src);
      if (isClient) {
        assert.equal(
          src.includes("createServiceRoleClient"),
          false,
          `Client component must not import createServiceRoleClient: ${file}`
        );
        assert.equal(
          src.includes("SUPABASE_SERVICE_ROLE_KEY"),
          false,
          `Client component must not reference SUPABASE_SERVICE_ROLE_KEY: ${file}`
        );
      }
    }
  }
});

test("verifyAdminAuth: enforces requiredRole='admin' while allowing editor for staff", async () => {
  const makeRoleClient = (role) => async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "user-1" } } }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { role }, error: null }),
        }),
      }),
    }),
  });

  const editorStaff = await verifyAdminAuth({ getClient: makeRoleClient("editor") });
  assert.equal(editorStaff.role, "editor");

  await assert.rejects(
    () => verifyAdminAuth({ getClient: makeRoleClient("editor"), requiredRole: "admin" }),
    /UNAUTHORIZED: Administrator permissions required/
  );

  const adminOk = await verifyAdminAuth({
    getClient: makeRoleClient("admin"),
    requiredRole: "admin",
  });
  assert.equal(adminOk.role, "admin");
});

test("deleteProjectAction and deleteLeadAction enforce admin role before storage purge and reject zero-row deletes", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = process.cwd();

  const projectActionsSrc = fs.readFileSync(
    path.join(root, "app", "admin", "(protected)", "projects", "actions.ts"),
    "utf8"
  );
  const leadActionsSrc = fs.readFileSync(
    path.join(root, "app", "admin", "(protected)", "leads", "actions.ts"),
    "utf8"
  );

  // Admin check must occur before purgeProjectMediaStorage inside deleteProjectAction
  const deleteStart = projectActionsSrc.indexOf("export async function deleteProjectAction");
  const deleteBody = projectActionsSrc.slice(deleteStart);
  const authIdx = deleteBody.indexOf('verifyAdminAuth({ requiredRole: "admin" })');
  const purgeIdx = deleteBody.indexOf("purgeProjectMediaStorage");
  assert.ok(authIdx !== -1, "deleteProjectAction must enforce requiredRole: 'admin'");
  assert.ok(purgeIdx !== -1 && authIdx < purgeIdx, "admin role check must precede storage purge");
  assert.match(deleteBody, /\.select\(["']id["']\)/, "deleteProjectAction must verify deleted row count");
  assert.match(deleteBody, /deletedProject\.length === 0/, "deleteProjectAction must reject zero-row deletes");

  assert.match(leadActionsSrc, /verifyAdminAuth\(\{\s*requiredRole:\s*["']admin["']\s*\}\)/);
  assert.match(leadActionsSrc, /deletedLead\.length === 0/, "deleteLeadAction must reject zero-row deletes");
});

test("resolveProjectCover fails safely without getPublicUrl or raw relative path leaks when signing returns null", async () => {
  const { resolveProjectCover } = await import("../lib/media/coverResolution.ts");
  let publicUrlInvoked = false;

  const mockSupabaseClient = {
    storage: {
      from: () => ({
        getPublicUrl: () => {
          publicUrlInvoked = true;
          return { data: { publicUrl: "https://example.supabase.co/storage/v1/object/public/otzi-media/projects/p1/draft.mp4" } };
        },
      }),
    },
  };

  const res = await resolveProjectCover(
    mockSupabaseClient,
    "projects/p1/draft.mp4",
    "supabase",
    "REEL",
    { createMediaSignedUrl: async () => null }
  );

  assert.equal(publicUrlInvoked, false, "Runtime must never fall back to getPublicUrl for private bucket paths");
  assert.equal(res.mediaUrl, undefined, "Failed signing must not leak raw storage path");
  assert.equal(res.thumbnailUrl, undefined, "Failed signing must not leak raw storage path as thumbnail");

  // Direct static/local asset paths remain supported
  const staticRes = await resolveProjectCover(
    mockSupabaseClient,
    "/images/otzi-hero.png",
    "supabase",
    "POST",
    { createMediaSignedUrl: async (_c, p) => p }
  );
  assert.equal(staticRes.mediaUrl, "/images/otzi-hero.png");
});

test("public dynamic routes prevent stale signed URL caching and exclude signed URLs from SEO metadata", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = process.cwd();

  const homeSrc = fs.readFileSync(path.join(root, "app", "page.tsx"), "utf8");
  const workSrc = fs.readFileSync(path.join(root, "app", "work", "page.tsx"), "utf8");
  const slugSrc = fs.readFileSync(path.join(root, "app", "work", "[slug]", "page.tsx"), "utf8");
  const sitemapSrc = fs.readFileSync(path.join(root, "app", "sitemap.ts"), "utf8");

  const slugMetaSection = slugSrc.slice(0, slugSrc.indexOf("export default"));
  assert.match(homeSrc, /export const revalidate\s*=\s*0/);
  assert.match(workSrc, /export const revalidate\s*=\s*0/);
  assert.doesNotMatch(slugMetaSection, /thumbnailUrl|mediaUrl/);
  assert.doesNotMatch(sitemapSrc, /thumbnailUrl|mediaUrl/);
});

test("verifyTurnstileToken: validates tokens, rejects missing/expired/replayed/test-in-prod, and fails closed", async () => {
  const { verifyTurnstileToken } = await import("../lib/security/turnstile.ts");

  const missing = await verifyTurnstileToken({ token: "", secretKey: "sec" });
  assert.equal(missing.ok, false);
  assert.equal(missing.errorCode, "missing-token");

  const noSecret = await verifyTurnstileToken({ token: "tok", secretKey: "" });
  assert.equal(noSecret.ok, false);
  assert.equal(noSecret.errorCode, "not-configured");

  const testKeyInProd = await verifyTurnstileToken({
    token: "tok",
    secretKey: "1x0000000000000000000000000000000AA",
    vercelEnv: "production",
  });
  assert.equal(testKeyInProd.ok, false);
  assert.equal(testKeyInProd.errorCode, "invalid-production-config");

  const replayed = await verifyTurnstileToken({
    token: "tok",
    secretKey: "real-secret",
    fetchImpl: async () =>
      new Response(JSON.stringify({ success: false, "error-codes": ["timeout-or-duplicate"] }), { status: 200 }),
  });
  assert.equal(replayed.ok, false);
  assert.match(replayed.errorCode || "", /timeout-or-duplicate/);

  const actionMismatch = await verifyTurnstileToken({
    token: "tok",
    secretKey: "real-secret",
    expectedAction: "contact_submit",
    fetchImpl: async () =>
      new Response(JSON.stringify({ success: true, action: "other_form", hostname: "otzi-vvtt.vercel.app" }), {
        status: 200,
      }),
  });
  assert.equal(actionMismatch.ok, false);
  assert.equal(actionMismatch.errorCode, "action-mismatch");

  const hostMismatch = await verifyTurnstileToken({
    token: "tok",
    secretKey: "real-secret",
    expectedHostnames: ["otzi-vvtt.vercel.app"],
    fetchImpl: async () =>
      new Response(JSON.stringify({ success: true, hostname: "evil.example" }), { status: 200 }),
  });
  assert.equal(hostMismatch.ok, false);
  assert.equal(hostMismatch.errorCode, "hostname-mismatch");

  const unreachable = await verifyTurnstileToken({
    token: "tok",
    secretKey: "real-secret",
    fetchImpl: async () => {
      throw new Error("Network timeout");
    },
  });
  assert.equal(unreachable.ok, false);
  assert.equal(unreachable.errorCode, "service-unreachable");

  const valid = await verifyTurnstileToken({
    token: "valid-tok",
    secretKey: "real-secret",
    expectedAction: "contact_submit",
    expectedHostnames: ["otzi-vvtt.vercel.app"],
    fetchImpl: async () =>
      new Response(
        JSON.stringify({ success: true, action: "contact_submit", hostname: "otzi-vvtt.vercel.app" }),
        { status: 200 }
      ),
  });
  assert.equal(valid.ok, true);
});

test("UpstashDistributedRateLimiter and createHmacBucketKey enforce atomic limits without raw PII", async () => {
  const { UpstashDistributedRateLimiter, createHmacBucketKey } = await import(
    "../lib/security/rateLimit.ts"
  );

  const emailKey = createHmacBucketKey("hmac-secret-123", "email", "User@Example.com");
  const ipKey = createHmacBucketKey("hmac-secret-123", "ip", "203.0.113.5");
  assert.match(emailKey, /^rl:contact:email:[a-f0-9]{32}$/);
  assert.match(ipKey, /^rl:contact:ip:[a-f0-9]{32}$/);
  assert.equal(emailKey.includes("example.com"), false);
  assert.equal(ipKey.includes("203.0.113.5"), false);

  let atomicCounter = 0;
  const limiter = new UpstashDistributedRateLimiter({
    restUrl: "https://mock-upstash.example",
    restToken: "mock-token",
    windowMs: 60_000,
    maxRequests: 2,
    fetchImpl: async () => {
      atomicCounter += 1;
      return new Response(JSON.stringify({ result: [atomicCounter, 59_000] }), { status: 200 });
    },
  });

  const concurrent = await Promise.all([
    limiter.check(emailKey),
    limiter.check(emailKey),
    limiter.check(emailKey),
  ]);
  assert.equal(concurrent.filter((d) => d.allowed).length, 2);
  assert.equal(concurrent.filter((d) => !d.allowed).length, 1);

  const failingLimiter = new UpstashDistributedRateLimiter({
    restUrl: "https://mock-upstash.example",
    restToken: "mock-token",
    windowMs: 60_000,
    maxRequests: 2,
    fetchImpl: async () => new Response("Service unavailable", { status: 503 }),
  });
  await assert.rejects(() => failingLimiter.check(emailKey), /Upstash REST error/);
});

test("CSP Report-Only header and Turnstile client isolation", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = process.cwd();

  const nextCfg = fs.readFileSync(path.join(root, "next.config.ts"), "utf8");
  assert.ok(nextCfg.includes("Content-Security-Policy-Report-Only"));
  assert.ok(nextCfg.includes("frame-src 'none'"));
  assert.ok(nextCfg.includes("object-src 'none'"));
  assert.ok(nextCfg.includes("frame-ancestors 'none'"));
  assert.ok(nextCfg.includes("base-uri 'self'"));
  assert.equal(nextCfg.includes("challenges.cloudflare.com"), false);
  assert.equal(nextCfg.includes("report-uri"), false);

  const contactSrc = fs.readFileSync(path.join(root, "components", "contact", "ContactForm.tsx"), "utf8");
  assert.equal(contactSrc.includes("TURNSTILE_SECRET_KEY"), false);
});

test("processLeadSubmission: optional Turnstile & Upstash succeed when disabled and fail closed when enabled without secrets", async () => {
  const prevT = process.env.ENABLE_TURNSTILE;
  const prevU = process.env.ENABLE_UPSTASH_RATE_LIMIT;
  const inserts = [];
  const okClient = () => ({
    from: () => ({
      insert: async (row) => {
        inserts.push(row);
        return { error: null };
      },
    }),
  });
  const payload = {
    full_name: "Optional Controls Test",
    email: `opt-${Date.now()}@example.com`,
    disciplines: ["Custom Web Development"],
    details: "Testing opt-in security flags.",
  };

  try {
    delete process.env.ENABLE_TURNSTILE;
    delete process.env.ENABLE_UPSTASH_RATE_LIMIT;
    const disabledOk = await processLeadSubmission(payload, {
      getClient: okClient,
      getHeaders: async () => new Headers(),
    });
    assert.equal(disabledOk.success, true);
    assert.equal(inserts.length, 1);

    process.env.ENABLE_TURNSTILE = "true";
    const turnstileFailClosed = await processLeadSubmission(payload, {
      getClient: okClient,
      getHeaders: async () => new Headers(),
    });
    assert.equal(turnstileFailClosed.success, false);

    delete process.env.ENABLE_TURNSTILE;
    process.env.ENABLE_UPSTASH_RATE_LIMIT = "true";
    const upstashFailClosed = await processLeadSubmission(payload, {
      getClient: okClient,
      getHeaders: async () => new Headers(),
    });
    assert.equal(upstashFailClosed.success, false);
  } finally {
    if (prevT === undefined) delete process.env.ENABLE_TURNSTILE;
    else process.env.ENABLE_TURNSTILE = prevT;
    if (prevU === undefined) delete process.env.ENABLE_UPSTASH_RATE_LIMIT;
    else process.env.ENABLE_UPSTASH_RATE_LIMIT = prevU;
  }
});
