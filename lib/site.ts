export const SITE_NAME = "ÖTZI";
export const VERIFIED_PRODUCTION_URL = "https://otzi-vvtt.vercel.app";
export const VERIFIED_CONTACT_EMAIL = "otzimagency@gmail.com";
export const VERIFIED_LOGO_PATH = "/logo.png";
export const DEFAULT_OG_IMAGE_PATH = "/images/otzi-hero.png";

export const VERIFIED_SOCIAL_PROFILES = [
  "https://www.instagram.com/otzi.marketing/",
  "https://x.com/otzimagency",
] as const;

export function isPreviewDeployment(): boolean {
  return process.env.VERCEL_ENV === "preview";
}

function normalizeOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const withScheme =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;
  return withScheme.replace(/\/$/, "");
}

/**
 * Resolves the canonical site URL from environment variables with verified deployment fallback.
 * Never emits preview-branch URLs as canonical origins when VERCEL_ENV === "preview".
 * Priority:
 * 1. NEXT_PUBLIC_SITE_URL
 * 2. NEXT_PUBLIC_APP_URL
 * 3. VERCEL_PROJECT_PRODUCTION_URL
 * 4. VERCEL_URL (ignored on preview deployments)
 * 5. Verified production fallback: https://otzi-vvtt.vercel.app
 */
export function getSiteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL?.trim()) {
    return normalizeOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  }

  if (process.env.NEXT_PUBLIC_APP_URL?.trim()) {
    return normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL);
  }

  if (process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()) {
    return normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  }

  if (!isPreviewDeployment() && process.env.VERCEL_URL?.trim()) {
    return normalizeOrigin(process.env.VERCEL_URL);
  }

  return VERIFIED_PRODUCTION_URL;
}
