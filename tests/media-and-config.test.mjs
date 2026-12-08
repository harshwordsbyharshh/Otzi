import test from "node:test";
import assert from "node:assert/strict";

import {
  formatSupabaseUrl,
  getSupabasePublicConfig,
} from "../lib/supabase/config.ts";
import { isPlayableVideoAsset } from "../lib/media/mediaType.ts";
import { generateProjectAssetPath, STORAGE_BUCKET } from "../lib/constants/media.ts";
import { resolveProjectCover } from "../lib/media/coverResolution.ts";
import { compareProjectsForDisplay } from "../lib/media/projectOrdering.ts";
import { createMediaSignedUrl } from "../lib/supabase/media.ts";

test("formatSupabaseUrl normalizes schemes and empty values safely", () => {
  assert.equal(formatSupabaseUrl(undefined), null);
  assert.equal(formatSupabaseUrl("   "), null);
  assert.equal(
    formatSupabaseUrl("hlcwthrcglwzoeqjdctc.supabase.co"),
    "https://hlcwthrcglwzoeqjdctc.supabase.co"
  );
  assert.equal(
    formatSupabaseUrl("https://example.supabase.co"),
    "https://example.supabase.co"
  );
  assert.equal(
    formatSupabaseUrl("http://127.0.0.1:54321"),
    "http://127.0.0.1:54321"
  );
});

test("getSupabasePublicConfig resolves public keys without exposing service role", () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevPub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "demo.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_demo";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon_fallback";

    const cfg1 = getSupabasePublicConfig();
    assert.equal(cfg1.supabaseUrl, "https://demo.supabase.co");
    assert.equal(cfg1.supabaseKey, "sb_publishable_demo");

    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const cfg2 = getSupabasePublicConfig();
    assert.equal(cfg2.supabaseKey, "anon_fallback");
  } finally {
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevPub === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevPub;
    if (prevAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
  }
});

test("isPlayableVideoAsset classifies video, image, and extensionless assets consistently", () => {
  assert.equal(isPlayableVideoAsset(undefined, "REEL"), false);
  assert.equal(isPlayableVideoAsset("", "REEL"), false);
  assert.equal(isPlayableVideoAsset("https://cdn.example.com/clip.mp4", "POST"), true);
  assert.equal(isPlayableVideoAsset("https://cdn.example.com/clip.webm?v=1", "POST"), true);
  assert.equal(isPlayableVideoAsset("https://cdn.example.com/photo.jpg", "REEL"), false);
  assert.equal(isPlayableVideoAsset("https://cdn.example.com/photo.webp?token=1", "SHORT FILM"), false);
  assert.equal(isPlayableVideoAsset("https://res.cloudinary.com/demo/video/authenticated/s--abc--/v1/projects/p1/clip", "REEL"), true);
  assert.equal(isPlayableVideoAsset("https://res.cloudinary.com/demo/video/authenticated/s--abc--/v1/projects/p1/film", "SHORT FILM"), true);
  assert.equal(isPlayableVideoAsset("https://res.cloudinary.com/demo/image/authenticated/s--abc--/v1/projects/p1/still", "POST"), false);
});

test("generateProjectAssetPath sanitizes filenames and toggles extension accurately", () => {
  assert.equal(STORAGE_BUCKET, "otzi-media");

  const supaPath = generateProjectAssetPath("proj-123", "My Hero Reel (Final)!.MP4", {
    includeExtension: true,
  });
  assert.ok(supaPath.startsWith("projects/proj-123/"));
  assert.ok(supaPath.endsWith(".mp4"));
  assert.ok(!supaPath.includes(" "));

  const cldPath = generateProjectAssetPath("proj-123", "My Hero Reel (Final)!.MP4", {
    includeExtension: false,
  });
  assert.ok(cldPath.startsWith("projects/proj-123/"));
  assert.ok(!cldPath.endsWith(".mp4"));
});

test("resolveProjectCover does not invoke Supabase getPublicUrl when provider is cloudinary", async () => {
  let supabaseFallbackCalled = false;

  const res = await resolveProjectCover(
    null,
    "projects/p1/1234-abcd-reel",
    "cloudinary",
    "REEL",
    {
      createMediaSignedUrl: async () => null,
      getPublicUrl: () => {
        supabaseFallbackCalled = true;
        return "https://should-not-be-called.supabase.co/otzi-media/projects/p1/1234-abcd-reel";
      },
    }
  );

  assert.equal(supabaseFallbackCalled, false, "Cloudinary assets must never fall back to Supabase getPublicUrl");
  assert.equal(res.mediaUrl, undefined, "Failed signing must not leak raw relative storage path");
});

test("compareProjectsForDisplay enforces 3-tier priority ordering", () => {
  const base = {
    slug: "s",
    title: "T",
    client: "C",
    year: "2026",
    discipline: "D",
    platform: "INSTAGRAM",
    aspect_ratio: "9:16",
    description: null,
    cover_path: "x",
    published: true,
  };

  const featured2 = { ...base, id: "f2", asset_type: "REEL", is_featured: true, featured_order: 2, created_at: "2026-01-01T00:00:00Z" };
  const featured1 = { ...base, id: "f1", asset_type: "REEL", is_featured: true, featured_order: 1, created_at: "2025-01-01T00:00:00Z" };
  const unpinnedNew = { ...base, id: "u2", asset_type: "REEL", is_featured: false, featured_order: null, created_at: "2026-06-01T00:00:00Z" };
  const unpinnedOld = { ...base, id: "u1", asset_type: "REEL", is_featured: false, featured_order: null, created_at: "2026-02-01T00:00:00Z" };
  const staticPost = { ...base, id: "p1", asset_type: "POST", is_featured: false, featured_order: null, created_at: "2026-12-01T00:00:00Z" };

  const sorted = [staticPost, unpinnedOld, featured2, unpinnedNew, featured1].sort(
    compareProjectsForDisplay
  );

  assert.deepEqual(
    sorted.map((p) => p.id),
    ["f1", "f2", "u2", "u1", "p1"]
  );
});

test("createMediaSignedUrl handles external URLs, null supabase clients, and Cloudinary/Supabase routing", async () => {
  assert.equal(await createMediaSignedUrl(null, ""), null);
  assert.equal(
    await createMediaSignedUrl(null, "https://example.com/demo.mp4"),
    "https://example.com/demo.mp4"
  );
  assert.equal(
    await createMediaSignedUrl(null, "/images/otzi-hero.png"),
    "/images/otzi-hero.png"
  );
  assert.equal(
    await createMediaSignedUrl(null, "projects/p1/clip.mp4", 3600, "supabase", "video"),
    null
  );

  let requestedBucket = null;
  let requestedPath = null;
  const mockSupabase = {
    storage: {
      from: (bucket) => {
        requestedBucket = bucket;
        return {
          createSignedUrl: async (path) => {
            requestedPath = path;
            return { data: { signedUrl: `https://signed.example.com/${path}` }, error: null };
          },
        };
      },
    },
  };

  const signed = await createMediaSignedUrl(
    mockSupabase,
    "projects/p1/clip.mp4",
    3600,
    "supabase",
    "video"
  );
  assert.equal(requestedBucket, STORAGE_BUCKET);
  assert.equal(requestedPath, "projects/p1/clip.mp4");
  assert.equal(signed, "https://signed.example.com/projects/p1/clip.mp4");
});
