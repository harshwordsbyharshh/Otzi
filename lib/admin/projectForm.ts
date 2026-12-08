import { isValidYear } from "../security/validation.ts";
import type { ProjectInput, ProjectRecord } from "../../types/project.ts";

export interface NormalizedProjectFormState {
  title: string;
  slug: string;
  client: string;
  year: string;
  discipline: string;
  assetType: string;
  platform: string;
  aspectRatio: string;
  description: string;
  coverPath: string;
  published: boolean;
  isFeatured: boolean;
  featuredOrder: number | null;
}

/**
 * Safely normalizes string, numeric, or nullable database values into form strings
 * so runtime callers never invoke string methods on numbers or nullish values.
 */
export function normalizeFormText(value: unknown, fallback = ""): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return fallback;
}

/**
 * Normalizes a database project record (including int4 numeric years and nullable
 * text columns) into safe controlled-input state for ProjectForm.
 */
export function normalizeProjectInitialState(
  project?: Partial<ProjectRecord> | null,
  defaultYear = new Date().getFullYear().toString()
): NormalizedProjectFormState {
  return {
    title: normalizeFormText(project?.title),
    slug: normalizeFormText(project?.slug),
    client: normalizeFormText(project?.client),
    year: normalizeFormText(project?.year, defaultYear) || defaultYear,
    discipline:
      normalizeFormText(project?.discipline) || "SOCIAL MEDIA MANAGEMENT & MARKETING",
    assetType: normalizeFormText(project?.asset_type) || "REEL",
    platform: normalizeFormText(project?.platform) || "INSTAGRAM",
    aspectRatio: normalizeFormText(project?.aspect_ratio) || "9:16",
    description: normalizeFormText(project?.description),
    coverPath: normalizeFormText(project?.cover_path),
    published: Boolean(project?.published ?? false),
    isFeatured: Boolean(project?.is_featured),
    featuredOrder:
      typeof project?.featured_order === "number" && Number.isFinite(project.featured_order)
        ? project.featured_order
        : null,
  };
}

export type BuildProjectPayloadResult =
  | { ok: true; payload: ProjectInput }
  | { ok: false; error: string };

/**
 * Validates and builds a normalized ProjectInput payload from form state.
 */
export function buildProjectPayload(input: {
  title: unknown;
  slug: unknown;
  client: unknown;
  year: unknown;
  discipline: unknown;
  assetType: unknown;
  platform: unknown;
  aspectRatio: unknown;
  description: unknown;
  coverPath: unknown;
  published: boolean;
}): BuildProjectPayloadResult {
  const trimmedTitle = normalizeFormText(input.title).trim();
  const trimmedSlug = normalizeFormText(input.slug).trim().toLowerCase();
  const trimmedClient = normalizeFormText(input.client).trim();
  const trimmedYear = normalizeFormText(input.year).trim();

  if (!trimmedTitle || !trimmedSlug || !trimmedClient || !trimmedYear) {
    return {
      ok: false,
      error: "Please complete all required fields (Title, Slug, Client, Year).",
    };
  }

  if (!isValidYear(trimmedYear)) {
    return {
      ok: false,
      error: "Production year must be a valid 4-20 character year value (e.g. 2026).",
    };
  }

  return {
    ok: true,
    payload: {
      title: trimmedTitle,
      slug: trimmedSlug,
      client: trimmedClient,
      year: trimmedYear,
      discipline: normalizeFormText(input.discipline).trim(),
      asset_type: normalizeFormText(input.assetType).trim(),
      platform: normalizeFormText(input.platform).trim(),
      aspect_ratio: normalizeFormText(input.aspectRatio).trim(),
      description: normalizeFormText(input.description).trim() || null,
      cover_path: normalizeFormText(input.coverPath).trim() || null,
      published: Boolean(input.published),
    },
  };
}
