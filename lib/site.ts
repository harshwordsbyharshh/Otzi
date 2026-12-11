export const SITE_NAME = "ÖTZI";
export const VERIFIED_PRODUCTION_URL = "https://otzimarketing.in";
export const VERIFIED_CONTACT_EMAIL = "otzimagency@gmail.com";
export const VERIFIED_LOGO_PATH = "/logo.png";
export const DEFAULT_OG_IMAGE_PATH = "/images/otzi-hero.png";

export const VERIFIED_SOCIAL_PROFILES = [
  "https://www.instagram.com/otzi.marketing/",
  "https://x.com/otzimagency",
] as const;

const STAGING_SUPABASE_REF = "tvfrwnwplifgwlysxkot";
const STALE_PRODUCTION_HOSTS = new Set([
  "otzi-vvtt.vercel.app",
  "otzi-coral.vercel.app",
]);

function isStaleProductionOrigin(rawUrl: string): boolean {
  try {
    const host = new URL(normalizeOrigin(rawUrl)).hostname.toLowerCase();
    return STALE_PRODUCTION_HOSTS.has(host);
  } catch {
    return false;
  }
}

export function isPreviewDeployment(): boolean {
  return process.env.VERCEL_ENV === "preview";
}

export function isNonIndexableEnvironment(): boolean {
  return (
    isPreviewDeployment() ||
    process.env.ALLOW_STAGING_ENV === "1" ||
    process.env.NEXT_PUBLIC_SITE_NOINDEX === "true" ||
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.includes(STAGING_SUPABASE_REF))
  );
}

function normalizeOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const withScheme =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, "");
}

/**
 * Resolves the canonical site URL from environment variables with verified deployment fallback.
 * Never emits preview-branch or staging URLs as canonical origins when non-indexable.
 * Priority:
 * 1. NEXT_PUBLIC_SITE_URL
 * 2. NEXT_PUBLIC_APP_URL
 * 3. VERCEL_PROJECT_PRODUCTION_URL (production only)
 * 4. VERCEL_URL (production only; ignored on preview/staging)
 * 5. Verified production fallback: https://otzimarketing.in
 */
export function getSiteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL?.trim()) {
    return normalizeOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  }

  if (process.env.NEXT_PUBLIC_APP_URL?.trim()) {
    return normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL);
  }

  if (!isNonIndexableEnvironment()) {
    if (
      process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() &&
      !isStaleProductionOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL)
    ) {
      return normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);
    }

    if (
      process.env.VERCEL_URL?.trim() &&
      !isStaleProductionOrigin(process.env.VERCEL_URL)
    ) {
      return normalizeOrigin(process.env.VERCEL_URL);
    }
  }

  return VERIFIED_PRODUCTION_URL;
}
