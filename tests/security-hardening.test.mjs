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
    rateLimiter: sharedLimiter,
  });
  const r2 = await processLeadSubmission(basePayload, {
    getClient: makeMockPublicClient,
    getHeaders: async () => new Headers({ "x-forwarded-for": "2.2.2.2" }),
    rateLimiter: sharedLimiter,
  });
  const r3 = await processLeadSubmission(basePayload, {
    getClient: makeMockPublicClient,
    getHeaders: async () => new Headers({ "x-forwarded-for": "3.3.3.3" }),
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
