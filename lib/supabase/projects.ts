import { cache } from "react";
import type { createServiceRoleClient, createPublicClient } from "./server.ts";
import type {
  SelectedProject,
  AssetType,
  AspectRatio,
  PlatformType,
  ProjectMediaItem,
} from "../../types/homepage.ts";
import type { ProjectRecord, MediaRecord } from "../../types/project.ts";
import { createMediaSignedUrl } from "./media.ts";
import { STORAGE_BUCKET } from "../constants/media.ts";
import {
  inferCoverMediaType,
  resolveProjectCover,
} from "../media/coverResolution.ts";
import { compareProjectsForDisplay } from "../media/projectOrdering.ts";

export { inferCoverMediaType, resolveProjectCover, compareProjectsForDisplay };

export interface ProjectNavEntry {
  slug: string;
  title: string;
}

export interface ProjectSitemapEntry {
  slug: string;
  lastModified: Date;
}

export interface ProjectQueryDeps {
  createPublicClient?: typeof createPublicClient;
  createServiceRoleClient?: typeof createServiceRoleClient;
}

async function resolvePublicClient(deps?: ProjectQueryDeps) {
  if (deps?.createPublicClient) {
    return deps.createPublicClient();
  }
  const { createPublicClient: defaultPublic } = await import("./server.ts");
  return defaultPublic();
}

async function resolveClients(deps?: ProjectQueryDeps) {
  if (deps?.createPublicClient) {
    return {
      supabase: deps.createPublicClient(),
      serviceClient: deps.createServiceRoleClient ? deps.createServiceRoleClient() : null,
    };
  }
  const { createPublicClient: defaultPublic, createServiceRoleClient: defaultService } =
    await import("./server.ts");
  return {
    supabase: defaultPublic(),
    serviceClient: defaultService(),
  };
}

function deduplicateAndSortProjects<
  T extends {
    id: string;
    slug: string;
    asset_type?: string | null;
    is_featured?: boolean | null;
    featured_order?: number | null;
    created_at?: string;
  }
>(rows: T[]): T[] {
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const distinct: T[] = [];

  for (const row of rows) {
    if (seenIds.has(row.id) || seenSlugs.has(row.slug)) {
      continue;
    }
    seenIds.add(row.id);
    seenSlugs.add(row.slug);
    distinct.push(row);
  }

  distinct.sort((a, b) =>
    compareProjectsForDisplay(
      {
        id: a.id,
        asset_type: a.asset_type || "REEL",
        is_featured: a.is_featured ?? false,
        featured_order: a.featured_order ?? null,
        created_at: a.created_at || "",
      },
      {
        id: b.id,
        asset_type: b.asset_type || "REEL",
        is_featured: b.is_featured ?? false,
        featured_order: b.featured_order ?? null,
        created_at: b.created_at || "",
      }
    )
  );
  return distinct;
}

function mapDbProjectToSelectedProject(p: ProjectRecord): SelectedProject {
  const isDirectUrl =
    p.cover_path?.startsWith("http://") ||
    p.cover_path?.startsWith("https://") ||
    p.cover_path?.startsWith("/");

  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    client: p.client,
    year: p.year != null ? String(p.year) : "",
    assetType: (p.asset_type as AssetType) || "REEL",
    aspectRatio: (p.aspect_ratio as AspectRatio) || "9:16",
    platform: (p.platform as PlatformType) || "INSTAGRAM",
    discipline: p.discipline,
    summary: p.description || undefined,
    context: undefined,
    execution: undefined,
    deliverables: [],
    thumbnailUrl: isDirectUrl ? p.cover_path! : undefined,
    mediaUrl: isDirectUrl ? p.cover_path! : undefined,
    isFeatured: p.is_featured ?? false,
    featuredOrder: p.featured_order ?? null,
  };
}

export async function fetchPublishedProjects(
  deps?: ProjectQueryDeps
): Promise<SelectedProject[]> {
  try {
    const { supabase, serviceClient } = await resolveClients(deps);
    if (!supabase) {
      return [];
    }

    const storageClient = serviceClient || supabase;

    const { data, error } = await supabase
      .from("projects")
      .select("*")
      .eq("published", true)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[getPublishedProjects] Supabase error:", error.message);
      return [];
    }

    if (!data || data.length === 0) {
      return [];
    }

    const validProjects = (data as ProjectRecord[]) || [];
    if (validProjects.length === 0) {
      return [];
    }

    // Sort projects strictly: Featured reels (1..5) -> Remaining reels (newest) -> Static posts (newest)
    const distinctProjects = deduplicateAndSortProjects(validProjects);

    const dbMapped: (SelectedProject | null)[] = await Promise.all(
      distinctProjects.map(async (p) => {
        const item = mapDbProjectToSelectedProject(p);
        if (p.cover_path) {
          const coverUrls = await resolveProjectCover(
            storageClient,
            p.cover_path,
            p.cover_storage_provider || "supabase",
            p.asset_type
          );
          if (coverUrls.mediaUrl) {
            item.mediaUrl = coverUrls.mediaUrl;
            item.thumbnailUrl = coverUrls.thumbnailUrl;
          }
        }

        // Fallback: If no cover URL resolved, query the first attached media item
        if (!item.thumbnailUrl) {
          const { data: firstMedia } = await (serviceClient || supabase)
            .from("media")
            .select("storage_path, storage_provider, type")
            .eq("project_id", p.id)
            .order("sort_order", { ascending: true })
            .limit(1)
            .maybeSingle();

          if (firstMedia?.storage_path) {
            const provider = firstMedia.storage_provider || "supabase";
            const fallbackSignedUrl = await createMediaSignedUrl(
              storageClient,
              firstMedia.storage_path,
              3600,
              provider,
              firstMedia.type || "image"
            );
            const fallbackPublicUrl =
              provider === "supabase"
                ? storageClient.storage.from(STORAGE_BUCKET).getPublicUrl(firstMedia.storage_path).data?.publicUrl
                : null;
            const resolvedFallback =
              fallbackSignedUrl ||
              fallbackPublicUrl ||
              (provider === "supabase" ? firstMedia.storage_path : null);

            let posterSignedUrl: string | null = null;
            if (firstMedia.type === "video" && firstMedia.storage_provider === "cloudinary") {
              posterSignedUrl = await createMediaSignedUrl(
                storageClient,
                firstMedia.storage_path,
                3600,
                "cloudinary",
                "video",
                { isPoster: true }
              );
            }

            if (resolvedFallback) {
              item.thumbnailUrl = posterSignedUrl || resolvedFallback;
              item.mediaUrl = resolvedFallback;
            }
          }
        }

        // Case F: Exclude only if TRULY neither cover_path nor media items exist.
        if (!p.cover_path && !item.thumbnailUrl && !item.mediaUrl) {
          console.warn(
            `[getPublishedProjects] Project "${p.title}" (${p.slug}) has no media. Excluded from public display.`
          );
          return null;
        }

        return item;
      })
    );

    return dbMapped.filter((p): p is SelectedProject => p !== null);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unexpected fetch error";
    console.error("[getPublishedProjects] Exception during project retrieval:", message);
    return [];
  }
}

export async function fetchPublishedProjectBySlug(
  slug: string,
  deps?: ProjectQueryDeps
): Promise<SelectedProject | undefined> {
  try {
    const { supabase, serviceClient } = await resolveClients(deps);
    if (!supabase) {
      return undefined;
    }

    const storageClient = serviceClient || supabase;

    const { data, error } = await supabase
      .from("projects")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();

    if (error || !data) {
      return undefined;
    }

    const p = data as ProjectRecord;

    // Strict security constraint: unpublished drafts must remain hidden
    if (!p.published) {
      return undefined;
    }

    const mapped = mapDbProjectToSelectedProject(p);

    // Resolve cover signed URL if present
    if (p.cover_path) {
      const coverUrls = await resolveProjectCover(
        storageClient,
        p.cover_path,
        p.cover_storage_provider || "supabase",
        p.asset_type
      );
      if (coverUrls.mediaUrl) {
        mapped.mediaUrl = coverUrls.mediaUrl;
        mapped.thumbnailUrl = coverUrls.thumbnailUrl;
      }
    }

    // Fetch attached published media items
    const { data: mediaRows } = await (serviceClient || supabase)
      .from("media")
      .select("*")
      .eq("project_id", p.id)
      .order("sort_order", { ascending: true });

    if (mediaRows && mediaRows.length > 0) {
      const typedMedia = mediaRows as MediaRecord[];
      const mediaSequence: ProjectMediaItem[] = await Promise.all(
        typedMedia.map(async (m) => {
          const provider = m.storage_provider || "supabase";
          const signed = await createMediaSignedUrl(
            storageClient,
            m.storage_path,
            3600,
            provider,
            m.type
          );
          const publicUrl =
            provider === "supabase"
              ? storageClient.storage.from(STORAGE_BUCKET).getPublicUrl(m.storage_path).data?.publicUrl
              : null;
          const resolvedUrl =
            signed || publicUrl || (provider === "supabase" ? m.storage_path : undefined);

          let resolvedThumbnail = resolvedUrl;
          // For Cloudinary videos, dynamically resolve a signed poster frame for the card thumbnail
          if (m.type === "video" && m.storage_provider === "cloudinary") {
            const poster = await createMediaSignedUrl(
              storageClient,
              m.storage_path,
              3600,
              "cloudinary",
              "video",
              { isPoster: true }
            );
            if (poster) {
              resolvedThumbnail = poster;
            }
          }

          return {
            id: m.id,
            caption: m.alt_text || p.title,
            aspectRatio: (p.aspect_ratio as AspectRatio) || "9:16",
            assetType: m.type === "video" ? ("REEL" as AssetType) : ("POST" as AssetType),
            thumbnailUrl: resolvedThumbnail,
            mediaUrl: resolvedUrl,
          };
        })
      );

      mapped.mediaSequence = mediaSequence;

      // If no explicit cover was resolved, fallback to the first media item
      if (!mapped.thumbnailUrl && mediaSequence[0]?.thumbnailUrl) {
        mapped.thumbnailUrl = mediaSequence[0].thumbnailUrl;
        mapped.mediaUrl = mediaSequence[0].mediaUrl;
      }
    }

    return mapped;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unexpected fetch error";
    console.error(`[getPublishedProjectBySlug] Exception retrieving "${slug}":`, message);
    return undefined;
  }
}

/**
 * Lightweight navigation list for previous/next project links.
 * Fetches only ordering and label columns without querying or signing media.
 */
export async function fetchPublishedProjectNavList(
  deps?: ProjectQueryDeps
): Promise<ProjectNavEntry[]> {
  try {
    const supabase = await resolvePublicClient(deps);
    if (!supabase) return [];

    const { data, error } = await supabase
      .from("projects")
      .select("id, slug, title, asset_type, is_featured, featured_order, created_at")
      .eq("published", true)
      .order("created_at", { ascending: false });

    if (error || !data) return [];

    const sorted = deduplicateAndSortProjects(
      data as Array<{
        id: string;
        slug: string;
        title: string;
        asset_type: string;
        is_featured: boolean | null;
        featured_order: number | null;
        created_at: string;
      }>
    );

    return sorted.map((p) => ({
      slug: p.slug,
      title: p.title,
    }));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unexpected fetch error";
    console.error("[getPublishedProjectNavList] Exception:", message);
    return [];
  }
}

/**
 * Lightweight sitemap query returning published project slugs and real updated_at timestamps.
 * Never queries media or triggers signed URL generation.
 */
export async function fetchPublishedProjectSitemapEntries(
  deps?: ProjectQueryDeps
): Promise<ProjectSitemapEntry[]> {
  try {
    const supabase = await resolvePublicClient(deps);
    if (!supabase) return [];

    const { data, error } = await supabase
      .from("projects")
      .select("id, slug, asset_type, is_featured, featured_order, created_at, updated_at")
      .eq("published", true)
      .order("created_at", { ascending: false });

    if (error || !data) return [];

    const sorted = deduplicateAndSortProjects(
      data as Array<{
        id: string;
        slug: string;
        asset_type: string;
        is_featured: boolean | null;
        featured_order: number | null;
        created_at: string;
        updated_at: string | null;
      }>
    );

    return sorted.map((p) => {
      const rawDate = p.updated_at || p.created_at;
      const parsed = rawDate ? new Date(rawDate) : new Date(0);
      return {
        slug: p.slug,
        lastModified: Number.isNaN(parsed.getTime()) ? new Date(0) : parsed,
      };
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unexpected fetch error";
    console.error("[getPublishedProjectSitemapEntries] Exception:", message);
    return [];
  }
}

// Request-scoped deduplication via React.cache() (never shared across requests/users)
export const getPublishedProjects = cache(async () => fetchPublishedProjects());
export const getPublishedProjectBySlug = cache(async (slug: string) =>
  fetchPublishedProjectBySlug(slug)
);
export const getPublishedProjectNavList = cache(async () =>
  fetchPublishedProjectNavList()
);
export const getPublishedProjectSitemapEntries = cache(async () =>
  fetchPublishedProjectSitemapEntries()
);

