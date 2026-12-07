import type { MediaType } from "../../types/project.ts";
import {
  STORAGE_BUCKET,
  IMAGE_MAX_SIZE_BYTES,
  VIDEO_MAX_SIZE_BYTES,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_VIDEO_MIME_TYPES,
  generateProjectAssetPath,
} from "../constants/media.ts";

export {
  STORAGE_BUCKET,
  IMAGE_MAX_SIZE_BYTES,
  VIDEO_MAX_SIZE_BYTES,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_VIDEO_MIME_TYPES,
};

// Extension to MIME mappings for consistency validation
const EXTENSION_MIME_MAP: Record<string, string[]> = {
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".png": ["image/png"],
  ".webp": ["image/webp"],
  ".mp4": ["video/mp4"],
  ".webm": ["video/webm"],
};

export interface ValidationResult {
  valid: boolean;
  error?: string;
  mediaType?: MediaType;
  resolvedMime?: string;
}

/**
 * Resolves or infers a canonical MIME type from filename extension if the browser
 * provided an empty, generic, or parameter-laden MIME string.
 */
export function resolveMimeType(fileName: string, providedMime?: string): string {
  const normalized = (providedMime || "").toLowerCase().split(";")[0].trim();
  if (normalized && normalized !== "application/octet-stream") {
    return normalized;
  }

  const lastDot = fileName.lastIndexOf(".");
  if (lastDot !== -1) {
    const ext = fileName.slice(lastDot).toLowerCase();
    if (ext === ".mp4") return "video/mp4";
    if (ext === ".webm") return "video/webm";
    if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
    if (ext === ".png") return "image/png";
    if (ext === ".webp") return "image/webp";
  }

  return normalized || "application/octet-stream";
}

/**
 * Validates file MIME type, extension, and size before sending to Storage.
 * Rejects unsupported or mismatched formats with clear UI-friendly errors.
 */
export function validateMediaUpload(file: {
  name: string;
  type: string;
  size: number;
}): ValidationResult {
  if (!file || !file.name) {
    return { valid: false, error: "No file provided for upload." };
  }

  // 1. Extract and sanitize extension
  const lastDot = file.name.lastIndexOf(".");
  if (lastDot === -1) {
    return {
      valid: false,
      error: "File must have a valid extension (.jpg, .png, .webp, .mp4, .webm).",
    };
  }

  const ext = file.name.slice(lastDot).toLowerCase();
  const allowedExts = Object.keys(EXTENSION_MIME_MAP);
  if (!allowedExts.includes(ext)) {
    return {
      valid: false,
      error: `Unsupported file extension "${ext}". Allowed formats: JPEG, PNG, WebP images and MP4, WebM videos.`,
    };
  }

  const resolvedMime = resolveMimeType(file.name, file.type);

  // 2. Validate MIME type
  const isImage = (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(resolvedMime);
  const isVideo = (ALLOWED_VIDEO_MIME_TYPES as readonly string[]).includes(resolvedMime);

  if (!isImage && !isVideo) {
    return {
      valid: false,
      error: `Unsupported file format (${resolvedMime || "unknown"}). Allowed formats: JPEG, PNG, WebP images and MP4, WebM videos.`,
    };
  }

  // 3. Validate extension matches MIME type
  const allowedMimesForExt = EXTENSION_MIME_MAP[ext];
  if (!allowedMimesForExt || !allowedMimesForExt.includes(resolvedMime)) {
    return {
      valid: false,
      error: `File extension "${ext}" does not match file type "${resolvedMime}".`,
    };
  }

  // 4. Validate file size limits
  if (isImage && file.size > IMAGE_MAX_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `Image exceeds the 10MB limit (current: ${sizeMb}MB). Please optimize the image before uploading.`,
    };
  }

  if (isVideo && file.size > VIDEO_MAX_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `Video exceeds the 100MB storage limit (current: ${sizeMb}MB). Cloudinary Free Tier enforces a maximum of 100MB per video upload. Please provide a cutdown under 100MB.`,
    };
  }

  return {
    valid: true,
    mediaType: isVideo ? "video" : "image",
    resolvedMime,
  };
}

/**
 * Generates a collision-resistant, sanitized storage path inside the private bucket.
 * Structure: projects/{projectId}/{timestamp}-{uuid8}-{safe-basename}.{ext}
 */
export function generateSafeStoragePath(projectId: string, originalFilename: string): string {
  return generateProjectAssetPath(projectId, originalFilename, { includeExtension: true });
}
