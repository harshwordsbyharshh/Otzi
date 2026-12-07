import { createServiceRoleClient, createPublicClient } from "./server.ts";
import { SelectedProject, AssetType, AspectRatio, PlatformType, ProjectMediaItem } from "@/types/homepage";
import { ProjectRecord, MediaRecord } from "@/types/project";
import { createMediaSignedUrl } from "./media.ts";
import { STORAGE_BUCKET } from "../constants/media.ts";
import {
  inferCoverMediaType,
  resolveProjectCover,
} from "../media/coverResolution.ts";
import { compareProjectsForDisplay } from "../media/projectOrdering.ts";

export { inferCoverMediaType, resolveProjectCover, compareProjectsForDisplay };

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
    year: p.year,
    assetType: (p.asset_type as AssetType) || "REEL",
    aspectRatio: (p.aspect_ratio as AspectRatio) || "9:16",
    platform: (p.platform as PlatformType) || "INSTAGRAM",
    discipline: p.discipline,
    summary: p.description || undefined,
    context: p.description || undefined,
    execution: undefined,
    deliverables: [],
    thumbnailUrl: isDirectUrl ? p.cover_path! : undefined,
    mediaUrl: isDirectUrl ? p.cover_path! : undefined,
    isFeatured: p.is_featured ?? false,
    featuredOrder: p.featured_order ?? null,
  };
}

export async function getPublishedProjects(): Promise<SelectedProject[]> {
  try {
    const supabase = createPublicClient();
    if (!supabase) {
      return [];
    }

    const serviceClient = createServiceRoleClient();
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

    // Defensive deduplication by project id and slug to guarantee unique cards
    const seenIds = new Set<string>();
    const seenSlugs = new Set<string>();
    const distinctProjects: ProjectRecord[] = [];

    for (const p of validProjects) {
      if (seenIds.has(p.id) || seenSlugs.has(p.slug)) {
        continue;
      }
      seenIds.add(p.id);
      seenSlugs.add(p.slug);
      distinctProjects.push(p);
    }

    // Sort projects strictly: Featured reels (1..5) -> Remaining reels (newest) -> Static posts (newest)
    distinctProjects.sort(compareProjectsForDisplay);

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

export async function getPublishedProjectBySlug(
  slug: string
): Promise<SelectedProject | undefined> {
  try {
    const supabase = createPublicClient();
    if (!supabase) {
      return undefined;
    }

    const serviceClient = createServiceRoleClient();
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

