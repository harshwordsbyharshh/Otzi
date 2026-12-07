/**
 * Shared media storage configuration, upload limits, and path generation utilities.
 */
export const STORAGE_BUCKET = "otzi-media";

// Upload Size Limits (Aligned with Cloudinary Free Tier: 10MB images, 100MB videos)
export const IMAGE_MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const VIDEO_MAX_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const ALLOWED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
] as const;

/**
 * Generates a collision-resistant, sanitized asset path scoped to a project.
 * When includeExtension is false (Cloudinary public_id), omits the file extension.
 */
export function generateProjectAssetPath(
  projectId: string,
  originalFilename: string,
  options: { includeExtension?: boolean } = {}
): string {
  const includeExtension = options.includeExtension ?? true;
  const lastDot = originalFilename.lastIndexOf(".");
  const ext =
    includeExtension && lastDot !== -1
      ? originalFilename.slice(lastDot).toLowerCase()
      : "";
  const rawBase =
    lastDot !== -1 ? originalFilename.slice(0, lastDot) : originalFilename;

  const safeBase = rawBase
    .toLowerCase()
    .trim()
    .replace(/[^\w-]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 32);

  const timestamp = Date.now();
  const randomSuffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).substring(2, 10);

  return `projects/${projectId}/${timestamp}-${randomSuffix}-${safeBase || "asset"}${ext}`;
}
