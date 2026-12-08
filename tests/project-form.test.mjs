import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeFormText,
  normalizeProjectInitialState,
  buildProjectPayload,
} from "../lib/admin/projectForm.ts";

test("normalizeFormText handles strings, finite numbers, and nullish values safely", () => {
  assert.equal(normalizeFormText("2026"), "2026");
  assert.equal(normalizeFormText(2026), "2026");
  assert.equal(normalizeFormText(null, "2026"), "2026");
  assert.equal(normalizeFormText(undefined, "fallback"), "fallback");
  assert.equal(normalizeFormText(Number.NaN, "fallback"), "fallback");
});

test("normalizeProjectInitialState converts numeric DB int4 year and nullable fields cleanly", () => {
  const state = normalizeProjectInitialState(
    {
      id: "p-1",
      title: "Numeric Year Project",
      slug: "numeric-year-project",
      client: "Client A",
      year: 2026,
      discipline: null,
      asset_type: undefined,
      platform: "DIGITAL",
      aspect_ratio: "16:9",
      description: null,
      cover_path: null,
      published: true,
      is_featured: false,
      featured_order: null,
    },
    "2026"
  );

  assert.equal(state.year, "2026");
  assert.equal(typeof state.year, "string");
  assert.equal(state.description, "");
  assert.equal(state.coverPath, "");
  assert.equal(state.discipline, "SOCIAL MEDIA MANAGEMENT & MARKETING");
  assert.equal(state.assetType, "REEL");
});

test("buildProjectPayload accepts numeric year without crashing on .trim()", () => {
  const result = buildProjectPayload({
    title: "  Edited Project  ",
    slug: "  Edited-Slug ",
    client: "  Studio X ",
    year: 2026,
    discipline: "CUSTOM WEB DEVELOPMENT",
    assetType: "REEL",
    platform: "INSTAGRAM",
    aspectRatio: "9:16",
    description: "   ",
    coverPath: null,
    published: true,
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.payload.year, "2026");
    assert.equal(result.payload.slug, "edited-slug");
    assert.equal(result.payload.description, null);
    assert.equal(result.payload.cover_path, null);
  }
});

test("buildProjectPayload accepts valid string year and rejects empty or invalid years", () => {
  const validStr = buildProjectPayload({
    title: "Project",
    slug: "project",
    client: "Client",
    year: " 2025-2026 ",
    discipline: "AI AGENTS",
    assetType: "POST",
    platform: "DIGITAL",
    aspectRatio: "1:1",
    description: "Desc",
    coverPath: "/images/otzi-hero.png",
    published: false,
  });
  assert.equal(validStr.ok, true);
  if (validStr.ok) {
    assert.equal(validStr.payload.year, "2025-2026");
  }

  const emptyYear = buildProjectPayload({
    title: "Project",
    slug: "project",
    client: "Client",
    year: "   ",
    discipline: "AI AGENTS",
    assetType: "POST",
    platform: "DIGITAL",
    aspectRatio: "1:1",
    description: "",
    coverPath: "",
    published: false,
  });
  assert.equal(emptyYear.ok, false);

  const invalidYear = buildProjectPayload({
    title: "Project",
    slug: "project",
    client: "Client",
    year: "abc",
    discipline: "AI AGENTS",
    assetType: "POST",
    platform: "DIGITAL",
    aspectRatio: "1:1",
    description: "",
    coverPath: "",
    published: false,
  });
  assert.equal(invalidYear.ok, false);
});
