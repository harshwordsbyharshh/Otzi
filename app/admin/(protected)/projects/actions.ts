"use server";

import { revalidatePath } from "next/cache";
import { verifyAdminAuth } from "@/lib/supabase/auth";
import { STORAGE_BUCKET } from "@/lib/constants/media";
import { ProjectInput, ProjectRecord } from "@/types/project";
import { purgeProjectMediaStorage } from "@/lib/media/deletion";
import {
  isValidUuid,
  isValidSlug,
  isValidYear,
  isAllowedAssetType,
  isAllowedPlatform,
  isAllowedAspectRatio,
  isSafeCoverPath,
} from "@/lib/security/validation";

const MIGRATION_REQUIRED_ERROR =
  "Database migration required: The 'is_featured' and 'featured_order' columns have not been added to your Supabase database yet. Please run the SQL migration (20261018220000_featured_reels.sql) in your Supabase SQL editor.";

function isMissingFeaturedColumnsError(
  err: { message?: string; code?: string } | null | undefined
): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    Boolean(err.message?.includes("is_featured")) ||
    Boolean(err.message?.includes("42703"))
  );
}

function logAndReturnError(
  context: string,
  err: unknown,
  safeMessage: string
): { success: false; error: string } {
  if (err instanceof Error && err.message.startsWith("UNAUTHORIZED:")) {
    return { success: false, error: err.message };
  }
  const errObj = err as { code?: string; name?: string } | null | undefined;
  console.error(`[${context}] Operation failed:`, {
    name: err instanceof Error ? err.name : errObj?.name || "Error",
    code: errObj?.code || "unknown",
  });
  return { success: false, error: safeMessage };
}

function parseAndValidateProjectInput(input: ProjectInput):
  | {
      valid: true;
      data: {
        title: string;
        slug: string;
        client: string;
        year: string;
        discipline: string;
        asset_type: string;
        platform: string;
        aspect_ratio: string;
        description: string | null;
        cover_path: string | null;
        cover_storage_provider: "supabase" | "cloudinary";
        published: boolean;
      };
    }
  | { valid: false; error: string } {
  const title = typeof input?.title === "string" ? input.title.trim() : "";
  const slug = typeof input?.slug === "string" ? input.slug.trim().toLowerCase() : "";
  const client = typeof input?.client === "string" ? input.client.trim() : "";
  const year = typeof input?.year === "string" ? input.year.trim() : "";
  const discipline = typeof input?.discipline === "string" ? input.discipline.trim() : "";
  const asset_type = typeof input?.asset_type === "string" ? input.asset_type.trim() : "";
  const platform = typeof input?.platform === "string" ? input.platform.trim() : "";
  const aspect_ratio = typeof input?.aspect_ratio === "string" ? input.aspect_ratio.trim() : "";
  const description =
    typeof input?.description === "string" ? input.description.trim() || null : null;
  const cover_path =
    typeof input?.cover_path === "string" ? input.cover_path.trim() || null : null;
  const published = Boolean(input?.published);

  if (
    !title ||
    !slug ||
    !client ||
    !year ||
    !discipline ||
    !asset_type ||
    !platform ||
    !aspect_ratio
  ) {
    return { valid: false, error: "All core specification fields are required." };
  }
  if (title.length > 160) {
    return { valid: false, error: "Project title must be 160 characters or less." };
  }
  if (!isValidSlug(slug)) {
    return {
      valid: false,
      error: "Slug must be lowercase alphanumeric words separated by hyphens.",
    };
  }
  if (client.length > 120) {
    return { valid: false, error: "Client name must be 120 characters or less." };
  }
  if (!isValidYear(year)) {
    return { valid: false, error: "Please enter a valid 4-digit year (e.g. 2026)." };
  }
  if (discipline.length > 120) {
    return { valid: false, error: "Discipline must be 120 characters or less." };
  }
  if (!isAllowedAssetType(asset_type)) {
    return { valid: false, error: "Unsupported project asset format selected." };
  }
  if (!isAllowedPlatform(platform)) {
    return { valid: false, error: "Unsupported primary platform selected." };
  }
  if (!isAllowedAspectRatio(aspect_ratio)) {
    return { valid: false, error: "Unsupported aspect ratio selected." };
  }
  if (description && description.length > 5000) {
    return { valid: false, error: "Project description must be 5000 characters or less." };
  }
  if (!isSafeCoverPath(cover_path)) {
    return { valid: false, error: "Invalid cover asset path." };
  }

  const rawProvider = input?.cover_storage_provider;
  if (
    rawProvider !== undefined &&
    rawProvider !== "supabase" &&
    rawProvider !== "cloudinary"
  ) {
    return { valid: false, error: "Unsupported storage provider." };
  }

  return {
    valid: true,
    data: {
      title,
      slug,
      client,
      year,
      discipline,
      asset_type,
      platform,
      aspect_ratio,
      description,
      cover_path,
      cover_storage_provider: rawProvider || "supabase",
      published,
    },
  };
}

export async function createProjectAction(
  input: ProjectInput
): Promise<{ success: boolean; project?: ProjectRecord; error?: string }> {
  try {
    const { supabase, user } = await verifyAdminAuth();

    const parsed = parseAndValidateProjectInput(input);
    if (!parsed.valid) {
      return { success: false, error: parsed.error };
    }
    const {
      title,
      slug,
      client,
      year,
      discipline,
      asset_type,
      platform,
      aspect_ratio,
      description,
      cover_path,
      cover_storage_provider,
      published,
    } = parsed.data;

    // Check slug uniqueness
    const { data: existing } = await supabase
      .from("projects")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();

    if (existing) {
      return { success: false, error: `A project with the slug "${slug}" already exists.` };
    }

    const { data, error } = await supabase
      .from("projects")
      .insert({
        title,
        slug,
        client,
        year,
        discipline,
        asset_type,
        platform,
        aspect_ratio,
        description,
        cover_path,
        cover_storage_provider,
        published,
        created_by: user.id,
      })
      .select()
      .single();

    if (error || !data) {
      return logAndReturnError(
        "createProjectAction",
        error,
        "Failed to create project in database."
      );
    }

    revalidatePath("/admin/projects");
    revalidatePath("/admin/dashboard");
    revalidatePath("/work");
    revalidatePath("/");

    return { success: true, project: data as ProjectRecord };
  } catch (err: unknown) {
    return logAndReturnError("createProjectAction", err, "Unexpected server error.");
  }
}

export async function updateProjectAction(
  id: string,
  input: ProjectInput
): Promise<{ success: boolean; project?: ProjectRecord; error?: string }> {
  try {
    const { supabase } = await verifyAdminAuth();

    if (!isValidUuid(id)) {
      return { success: false, error: "Invalid project identifier." };
    }

    const parsed = parseAndValidateProjectInput(input);
    if (!parsed.valid) {
      return { success: false, error: parsed.error };
    }
    const {
      title,
      slug,
      client,
      year,
      discipline,
      asset_type,
      platform,
      aspect_ratio,
      description,
      cover_path,
      published,
    } = parsed.data;

    // Check slug uniqueness excluding self
    const { data: existing } = await supabase
      .from("projects")
      .select("id")
      .eq("slug", slug)
      .neq("id", id)
      .maybeSingle();

    if (existing) {
      return { success: false, error: `A project with the slug "${slug}" already exists.` };
    }

    // Check if project was previously featured (defensive against un-migrated DB)
    let wasFeatured = false;
    try {
      const { data: existingProject, error: featErr } = await supabase
        .from("projects")
        .select("is_featured")
        .eq("id", id)
        .maybeSingle();

      if (!featErr && existingProject) {
        wasFeatured = Boolean(existingProject.is_featured);
      }
    } catch {
      // Column does not exist yet in remote schema
    }

    const shouldUnpin = wasFeatured && (!published || asset_type !== "REEL");

    const updatePayload: Record<string, unknown> = {
      title,
      slug,
      client,
      year,
      discipline,
      asset_type,
      platform,
      aspect_ratio,
      description,
      cover_path,
      published,
      updated_at: new Date().toISOString(),
    };

    if (input.cover_storage_provider !== undefined) {
      updatePayload.cover_storage_provider = input.cover_storage_provider;
    }

    if (shouldUnpin) {
      updatePayload.is_featured = false;
      updatePayload.featured_order = null;
    }

    const { data, error } = await supabase
      .from("projects")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    if (error || !data) {
      return logAndReturnError(
        "updateProjectAction",
        error,
        "Failed to update project in database."
      );
    }

    if (shouldUnpin) {
      await recompactFeaturedReelsHelper(supabase);
    }

    revalidatePath("/admin/projects");
    revalidatePath(`/admin/projects/${id}/edit`);
    revalidatePath("/work");
    revalidatePath(`/work/${slug}`);
    revalidatePath("/");

    return { success: true, project: data as ProjectRecord };
  } catch (err: unknown) {
    return logAndReturnError("updateProjectAction", err, "Unexpected server error.");
  }
}

export async function togglePublishAction(
  id: string,
  published: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await verifyAdminAuth();

    if (!isValidUuid(id)) {
      return { success: false, error: "Invalid project identifier." };
    }

    let wasFeatured = false;
    let projectSlug: string | undefined = undefined;

    // Defensive lookup to avoid failing if is_featured column is not yet migrated
    const { data: projectRecord, error: pError } = await supabase
      .from("projects")
      .select("slug, is_featured")
      .eq("id", id)
      .maybeSingle();

    if (!pError && projectRecord) {
      projectSlug = projectRecord.slug;
      wasFeatured = Boolean(projectRecord.is_featured);
    } else {
      const { data: fallbackRecord } = await supabase
        .from("projects")
        .select("slug")
        .eq("id", id)
        .maybeSingle();
      projectSlug = fallbackRecord?.slug;
    }

    const updatePayload: Record<string, unknown> = {
      published,
      updated_at: new Date().toISOString(),
    };

    // If unpublishing a featured reel, unpin it to keep the public featured list valid
    if (!published && wasFeatured) {
      updatePayload.is_featured = false;
      updatePayload.featured_order = null;
    }

    const { error } = await supabase
      .from("projects")
      .update(updatePayload)
      .eq("id", id);

    if (error) {
      return logAndReturnError(
        "togglePublishAction",
        error,
        "Failed to update project publication status."
      );
    }

    if (!published && wasFeatured) {
      await recompactFeaturedReelsHelper(supabase);
    }

    revalidatePath("/admin/projects");
    revalidatePath(`/admin/projects/${id}/edit`);
    revalidatePath("/work");
    if (projectSlug) {
      revalidatePath(`/work/${projectSlug}`);
    }
    revalidatePath("/");

    return { success: true };
  } catch (err: unknown) {
    return logAndReturnError("togglePublishAction", err, "Unexpected server error.");
  }
}

export async function deleteProjectAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await verifyAdminAuth({ requiredRole: "admin" });

    if (!isValidUuid(id)) {
      return { success: false, error: "Invalid project identifier." };
    }

    let wasFeatured = false;
    let projectSlug: string | undefined = undefined;

    const { data: projectRecord, error: pError } = await supabase
      .from("projects")
      .select("slug, is_featured")
      .eq("id", id)
      .maybeSingle();

    if (!pError && projectRecord) {
      projectSlug = projectRecord.slug;
      wasFeatured = Boolean(projectRecord.is_featured);
    } else {
      const { data: fallbackRecord } = await supabase
        .from("projects")
        .select("slug")
        .eq("id", id)
        .maybeSingle();
      projectSlug = fallbackRecord?.slug;
    }

    // 1. Fetch any attached media records to purge storage files across providers
    const { data: mediaItems } = await supabase
      .from("media")
      .select("storage_path, storage_provider, type")
      .eq("project_id", id);

    if (mediaItems && mediaItems.length > 0) {
      // Purge storage files across providers with fail-fast safety
      const purgeResult = await purgeProjectMediaStorage(id, mediaItems, {
        removeSupabasePaths: (paths) => supabase.storage.from(STORAGE_BUCKET).remove(paths),
        deleteCloudinaryAsset: async (path, type) => {
          const { deleteCloudinaryAsset } = await import("@/lib/media/cloudinary");
          return deleteCloudinaryAsset(path, type);
        },
      });

      if (!purgeResult.success) {
        return { success: false, error: purgeResult.error };
      }

      const { error: mediaDeleteError } = await supabase
        .from("media")
        .delete()
        .eq("project_id", id);

      if (mediaDeleteError) {
        console.error("[deleteProjectAction] Failed to delete media rows:", {
          projectId: id,
          code: (mediaDeleteError as { code?: string }).code || "unknown",
        });
        return {
          success: false,
          error:
            "Project deletion partially failed: Remote media assets were purged, but database media records could not be deleted. Project record was preserved.",
        };
      }
    }

    // 2. Delete project record and verify at least one row was removed
    const { data: deletedProject, error: projectDeleteError } = await supabase
      .from("projects")
      .delete()
      .eq("id", id)
      .select("id");

    if (projectDeleteError) {
      console.error("[deleteProjectAction] Failed to delete project row:", {
        projectId: id,
        code: (projectDeleteError as { code?: string }).code || "unknown",
      });
      return {
        success: false,
        error:
          "Project deletion partially failed: Media assets and media database records were purged, but the project record could not be deleted.",
      };
    }

    if (!deletedProject || deletedProject.length === 0) {
      return {
        success: false,
        error: "Project record could not be deleted or was not found.",
      };
    }

    if (wasFeatured) {
      await recompactFeaturedReelsHelper(supabase);
    }

    revalidatePath("/admin/projects");
    revalidatePath("/admin/dashboard");
    revalidatePath("/work");
    if (projectSlug) {
      revalidatePath(`/work/${projectSlug}`);
    }
    revalidatePath("/");

    return { success: true };
  } catch (err: unknown) {
    return logAndReturnError("deleteProjectAction", err, "Unexpected server error.");
  }
}

// ============================================================================
// FEATURED REELS SERVER ACTIONS & RECOMPACTION HELPERS
// ============================================================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function recompactFeaturedReelsHelper(supabase: any) {
  try {
    const { data: featured, error } = await supabase
      .from("projects")
      .select("id, published, asset_type, featured_order")
      .eq("is_featured", true)
      .order("featured_order", { ascending: true });

    if (error || !featured) return;

    // Filter strictly to published reels
    const valid = (featured as Array<{ id: string; published: boolean; asset_type: string }>).filter(
      (p) => p.published === true && p.asset_type === "REEL"
    );
    const invalid = (featured as Array<{ id: string; published: boolean; asset_type: string }>).filter(
      (p) => !(p.published === true && p.asset_type === "REEL")
    );

    for (const inv of invalid) {
      const { error: invErr } = await supabase
        .from("projects")
        .update({ is_featured: false, featured_order: null, updated_at: new Date().toISOString() })
        .eq("id", inv.id);
      if (invErr) {
        console.error("[recompactFeaturedReelsHelper] Failed to unpin invalid project:", {
          projectId: inv.id,
          code: invErr.code || "unknown",
        });
      }
    }

    // Cap at 5
    const keep = valid.slice(0, 5);
    const overflow = valid.slice(5);

    for (const ov of overflow) {
      const { error: ovErr } = await supabase
        .from("projects")
        .update({ is_featured: false, featured_order: null, updated_at: new Date().toISOString() })
        .eq("id", ov.id);
      if (ovErr) {
        console.error("[recompactFeaturedReelsHelper] Failed to unpin overflow project:", {
          projectId: ov.id,
          code: ovErr.code || "unknown",
        });
      }
    }

    const orderedIds = keep.map((p) => p.id);

    // Try RPC first
    const { error: rpcErr } = await supabase.rpc("reorder_featured_reels", {
      p_project_ids: orderedIds,
    });

    if (rpcErr) {
      // Safe two-step fallback
      const { error: clearErr } = await supabase
        .from("projects")
        .update({ is_featured: false, featured_order: null })
        .eq("is_featured", true);
      if (clearErr) {
        console.error("[recompactFeaturedReelsHelper] Fallback clear failed:", {
          code: clearErr.code || "unknown",
        });
        return;
      }

      for (let i = 0; i < orderedIds.length; i++) {
        const { error: assignErr } = await supabase
          .from("projects")
          .update({
            is_featured: true,
            featured_order: i + 1,
            updated_at: new Date().toISOString(),
          })
          .eq("id", orderedIds[i]);
        if (assignErr) {
          console.error("[recompactFeaturedReelsHelper] Fallback assign failed:", {
            projectId: orderedIds[i],
            code: assignErr.code || "unknown",
          });
        }
      }
    }
  } catch (err) {
    console.error("[recompactFeaturedReelsHelper] Unexpected error:", {
      name: err instanceof Error ? err.name : "Error",
    });
  }
}

export async function pinFeaturedReelAction(
  id: string
): Promise<{ success: boolean; featured_order?: number; error?: string }> {
  try {
    const { supabase } = await verifyAdminAuth();

    if (!isValidUuid(id)) {
      return { success: false, error: "Invalid project identifier." };
    }

    // 1. Attempt atomic database RPC first (advisory-locked & concurrency-safe)
    const { data: rpcOrder, error: rpcErr } = await supabase.rpc("pin_featured_reel", {
      p_project_id: id,
    });

    if (!rpcErr && typeof rpcOrder === "number") {
      revalidatePath("/admin/projects");
      revalidatePath("/work");
      revalidatePath("/");
      return { success: true, featured_order: rpcOrder };
    }

    // If RPC failed due to validation or permission error (other than function missing), surface safe error
    if (rpcErr && !rpcErr.message.includes("function") && !rpcErr.message.includes("does not exist")) {
      return logAndReturnError("pinFeaturedReelAction", rpcErr, "Failed to pin featured reel.");
    }

    // 2. Safe Fallback: Verify existence and eligibility using core project columns
    const { data: project, error: pError } = await supabase
      .from("projects")
      .select("id, title, published, asset_type")
      .eq("id", id)
      .maybeSingle();

    if (pError) {
      return logAndReturnError(
        "pinFeaturedReelAction",
        pError,
        "Failed to query project from database."
      );
    }

    if (!project) {
      return { success: false, error: "Project not found in studio archive." };
    }

    if (!project.published) {
      return {
        success: false,
        error: "Only published projects can be pinned as featured reels.",
      };
    }

    if (project.asset_type !== "REEL") {
      return {
        success: false,
        error: `Only projects of format "REEL" can be pinned as featured. This project is "${project.asset_type}".`,
      };
    }

    // 3. Fetch currently featured reels to enforce max 5 limit
    const { data: currentFeatured, error: fError } = await supabase
      .from("projects")
      .select("id, featured_order")
      .eq("is_featured", true)
      .order("featured_order", { ascending: true });

    if (fError) {
      if (isMissingFeaturedColumnsError(fError)) {
        return { success: false, error: MIGRATION_REQUIRED_ERROR };
      }
      return logAndReturnError(
        "pinFeaturedReelAction",
        fError,
        "Failed to inspect current featured reels."
      );
    }

    const featuredList = currentFeatured || [];
    if (featuredList.length >= 5) {
      return {
        success: false,
        error: "Maximum of 5 featured reels reached. You must unpin an existing reel first.",
      };
    }

    const nextOrder = featuredList.length + 1;

    // 4. Update project
    const { error: updateError } = await supabase
      .from("projects")
      .update({
        is_featured: true,
        featured_order: nextOrder,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (updateError) {
      if (isMissingFeaturedColumnsError(updateError)) {
        return { success: false, error: MIGRATION_REQUIRED_ERROR };
      }
      return logAndReturnError(
        "pinFeaturedReelAction",
        updateError,
        "Failed to pin featured reel."
      );
    }

    revalidatePath("/admin/projects");
    revalidatePath("/work");
    revalidatePath("/");

    return { success: true, featured_order: nextOrder };
  } catch (err: unknown) {
    return logAndReturnError("pinFeaturedReelAction", err, "Unexpected server error.");
  }
}

export async function unpinFeaturedReelAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await verifyAdminAuth();

    if (!isValidUuid(id)) {
      return { success: false, error: "Invalid project identifier." };
    }

    // 1. Attempt atomic database RPC first
    const { error: rpcErr } = await supabase.rpc("unpin_featured_reel", {
      p_project_id: id,
    });

    if (!rpcErr) {
      revalidatePath("/admin/projects");
      revalidatePath("/work");
      revalidatePath("/");
      return { success: true };
    }

    // If RPC failed due to validation or permission error, surface safe error
    if (!rpcErr.message.includes("function") && !rpcErr.message.includes("does not exist")) {
      return logAndReturnError("unpinFeaturedReelAction", rpcErr, "Failed to unpin featured reel.");
    }

    // 2. Fallback: Unpin target project
    const { error: unpinError } = await supabase
      .from("projects")
      .update({
        is_featured: false,
        featured_order: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (unpinError) {
      if (isMissingFeaturedColumnsError(unpinError)) {
        return { success: false, error: MIGRATION_REQUIRED_ERROR };
      }
      return logAndReturnError("unpinFeaturedReelAction", unpinError, "Failed to unpin featured reel.");
    }

    // 3. Recompact remaining featured reels
    await recompactFeaturedReelsHelper(supabase);

    revalidatePath("/admin/projects");
    revalidatePath("/work");
    revalidatePath("/");

    return { success: true };
  } catch (err: unknown) {
    return logAndReturnError("unpinFeaturedReelAction", err, "Unexpected server error.");
  }
}

export async function reorderFeaturedReelsAction(
  orderedIds: string[]
): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await verifyAdminAuth();

    if (!Array.isArray(orderedIds)) {
      return { success: false, error: "Invalid ordered list format." };
    }

    if (orderedIds.length > 5) {
      return { success: false, error: "Maximum of 5 featured reels allowed." };
    }

    if (orderedIds.some((pid) => !isValidUuid(pid))) {
      return { success: false, error: "Invalid project identifier in ordering list." };
    }

    // Verify uniqueness
    const uniqueIds = Array.from(new Set(orderedIds));
    if (uniqueIds.length !== orderedIds.length) {
      return { success: false, error: "Duplicate projects detected in ordering list." };
    }

    // If empty array, unpin all
    if (orderedIds.length === 0) {
      const { error: clearErr } = await supabase
        .from("projects")
        .update({ is_featured: false, featured_order: null, updated_at: new Date().toISOString() })
        .eq("is_featured", true);

      if (clearErr) {
        if (isMissingFeaturedColumnsError(clearErr)) {
          return { success: false, error: MIGRATION_REQUIRED_ERROR };
        }
        return logAndReturnError(
          "reorderFeaturedReelsAction",
          clearErr,
          "Failed to clear featured reels."
        );
      }

      revalidatePath("/admin/projects");
      revalidatePath("/work");
      revalidatePath("/");
      return { success: true };
    }

    // Verify all requested IDs exist, are published reels
    const { data: projectsToOrder, error: pErr } = await supabase
      .from("projects")
      .select("id, published, asset_type")
      .in("id", orderedIds);

    if (pErr) {
      return logAndReturnError(
        "reorderFeaturedReelsAction",
        pErr,
        "Failed to query projects from database."
      );
    }

    if (!projectsToOrder || projectsToOrder.length !== orderedIds.length) {
      return { success: false, error: "One or more projects could not be found." };
    }

    const ineligible = (projectsToOrder as Array<{ published: boolean; asset_type: string }>).find(
      (p) => !p.published || p.asset_type !== "REEL"
    );
    if (ineligible) {
      return {
        success: false,
        error: "All featured items must be published projects with format REEL.",
      };
    }

    // Try RPC first
    const { error: rpcErr } = await supabase.rpc("reorder_featured_reels", {
      p_project_ids: orderedIds,
    });

    if (rpcErr) {
      // Fallback: two-pass update
      // Pass 1: unpin all currently featured
      const { error: unpinAllErr } = await supabase
        .from("projects")
        .update({ is_featured: false, featured_order: null })
        .eq("is_featured", true);

      if (unpinAllErr) {
        if (isMissingFeaturedColumnsError(unpinAllErr)) {
          return { success: false, error: MIGRATION_REQUIRED_ERROR };
        }
        return logAndReturnError(
          "reorderFeaturedReelsAction",
          unpinAllErr,
          "Failed to reset featured reel order."
        );
      }

      // Pass 2: assign new 1..N order
      for (let i = 0; i < orderedIds.length; i++) {
        const { error: assignErr } = await supabase
          .from("projects")
          .update({
            is_featured: true,
            featured_order: i + 1,
            updated_at: new Date().toISOString(),
          })
          .eq("id", orderedIds[i]);

        if (assignErr) {
          if (isMissingFeaturedColumnsError(assignErr)) {
            return { success: false, error: MIGRATION_REQUIRED_ERROR };
          }
          return logAndReturnError(
            "reorderFeaturedReelsAction",
            assignErr,
            "Failed to assign featured reel order."
          );
        }
      }
    }

    revalidatePath("/admin/projects");
    revalidatePath("/work");
    revalidatePath("/");

    return { success: true };
  } catch (err: unknown) {
    return logAndReturnError("reorderFeaturedReelsAction", err, "Unexpected server error.");
  }
}

