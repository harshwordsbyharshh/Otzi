export const LEGACY_PRODUCTION_HOST = "otzi-vvtt.vercel.app";
export const PRIMARY_PRODUCTION_ORIGIN = "https://otzimarketing.in";

const EXPLICIT_STATIC_PUBLIC_PATHS = new Set([
  "/",
  "/services",
  "/about",
  "/contact",
  "/work",
  "/case-studies",
]);

const DYNAMIC_WORK_SLUG_RE = /^\/work\/[^/.]+$/;
const DYNAMIC_CASE_STUDY_SLUG_RE = /^\/case-studies\/[^/.]+$/;

function normalizeHostname(rawHost: string | null | undefined): string {
  if (!rawHost) return "";
  const first = rawHost.split(",")[0]?.trim().toLowerCase() ?? "";
  // Strip IPv4/hostname :port if present
  return first.replace(/:\d+$/, "");
}

function normalizePathname(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.replace(/\/+$/, "") || "/";
}

export function isRedirectablePublicPath(pathname: string): boolean {
  if (!pathname.startsWith("/") || pathname.startsWith("//")) {
    return false;
  }

  // Explicitly exclude admin, auth, api, framework internals, and SEO endpoints
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/auth" ||
    pathname.startsWith("/auth/") ||
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next") ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml"
  ) {
    return false;
  }

  const normalized = normalizePathname(pathname);
  if (EXPLICIT_STATIC_PUBLIC_PATHS.has(normalized)) {
    return true;
  }

  return (
    DYNAMIC_WORK_SLUG_RE.test(normalized) ||
    DYNAMIC_CASE_STUDY_SLUG_RE.test(normalized)
  );
}

export interface LegacyRedirectInput {
  hostHeader: string | null | undefined;
  method: string;
  pathname: string;
  search?: string;
  hasNextActionHeader?: boolean;
}

/**
 * Resolves a host-scoped 308 redirect URL from the legacy Vercel domain
 * (`otzi-vvtt.vercel.app`) to `https://otzimarketing.in` for explicit public
 * GET/HEAD routes only. Returns `null` when the request should pass through.
 */
export function resolveLegacyDomainRedirect({
  hostHeader,
  method,
  pathname,
  search = "",
  hasNextActionHeader = false,
}: LegacyRedirectInput): string | null {
  const upperMethod = method.toUpperCase();
  if (upperMethod !== "GET" && upperMethod !== "HEAD") {
    return null;
  }

  if (hasNextActionHeader) {
    return null;
  }

  const hostname = normalizeHostname(hostHeader);
  if (hostname !== LEGACY_PRODUCTION_HOST) {
    return null;
  }

  if (!isRedirectablePublicPath(pathname)) {
    return null;
  }

  const safeSearch = search && search.startsWith("?") ? search : "";
  return new URL(`${pathname}${safeSearch}`, PRIMARY_PRODUCTION_ORIGIN).toString();
}
