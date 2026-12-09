import {
  ALLOWED_DISCIPLINES,
  BUSINESS_INDUSTRIES,
  CONVERSATIONAL_SERVICES,
  PROJECT_TIMELINES,
} from "../../types/lead.ts";

export const ALLOWED_ASSET_TYPES = [
  "REEL",
  "CAROUSEL",
  "POST",
  "SHORT FILM",
] as const;

export const ALLOWED_PLATFORMS = [
  "INSTAGRAM",
  "X",
  "YOUTUBE",
  "DIGITAL",
] as const;

export const ALLOWED_ASPECT_RATIOS = [
  "9:16",
  "4:5",
  "1:1",
  "16:9",
] as const;

export const ALLOWED_AUTH_REDIRECT_PATHS = [
  "/admin/reset-password",
  "/admin/dashboard",
  "/admin/projects",
  "/admin/leads",
] as const;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const YEAR_REGEX = /^(?:19|20)\d{2}(?:\s*[-–/]\s*(?:19|20)\d{2})?$/;

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export function isValidSlug(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const normalized = value.trim();
  return (
    normalized.length >= 1 &&
    normalized.length <= 120 &&
    SLUG_REGEX.test(normalized)
  );
}

export function isValidYear(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length >= 4 && trimmed.length <= 20 && YEAR_REGEX.test(trimmed);
}

export function isValidEmail(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 254) return false;
  if (trimmed.includes("..")) return false;
  return EMAIL_REGEX.test(trimmed);
}

export function isAllowedAssetType(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (ALLOWED_ASSET_TYPES as readonly string[]).includes(value.trim())
  );
}

export function isAllowedPlatform(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (ALLOWED_PLATFORMS as readonly string[]).includes(value.trim())
  );
}

export function isAllowedAspectRatio(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (ALLOWED_ASPECT_RATIOS as readonly string[]).includes(value.trim())
  );
}

export function isSafeCoverPath(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length > 500) return false;
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return false;
  if (trimmed.includes("..") || trimmed.includes("\\")) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:")
  ) {
    return false;
  }
  return true;
}

export function sanitizeDisciplines(rawDisciplines: unknown): {
  valid: boolean;
  disciplines: string[];
  error?: string;
} {
  if (!Array.isArray(rawDisciplines)) {
    return { valid: false, disciplines: [], error: "Invalid disciplines payload." };
  }
  if (rawDisciplines.length > ALLOWED_DISCIPLINES.length * 2) {
    return {
      valid: false,
      disciplines: [],
      error: "Too many disciplines selected.",
    };
  }

  const allowedSet = new Set<string>(ALLOWED_DISCIPLINES);
  const seen = new Set<string>();
  const sanitized: string[] = [];

  for (const item of rawDisciplines) {
    if (typeof item !== "string") {
      return {
        valid: false,
        disciplines: [],
        error: "One or more selected disciplines are invalid.",
      };
    }
    const trimmed = item.trim();
    if (!allowedSet.has(trimmed)) {
      return {
        valid: false,
        disciplines: [],
        error: "One or more selected disciplines are invalid.",
      };
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      sanitized.push(trimmed);
    }
  }

  return { valid: true, disciplines: sanitized };
}

/**
 * Validates an internal redirect target (such as ?next= on /auth/callback)
 * against open redirects, protocol-relative URLs, backslashes, and encoded bypasses.
 */
export function resolveSafeAuthRedirectPath(
  candidate: string | null | undefined,
  fallback = "/admin/reset-password"
): string {
  if (!candidate || typeof candidate !== "string") {
    return fallback;
  }

  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length > 200) {
    return fallback;
  }

  // Reject control characters, backslashes, or explicit schemes immediately
  if (/[\x00-\x1f\x7f\\]/.test(trimmed)) {
    return fallback;
  }

  // Iteratively decode up to 2 passes to catch double-encoded bypasses (%2f%2f, %5c, etc.)
  let decoded = trimmed;
  for (let i = 0; i < 2; i++) {
    try {
      const nextDecoded = decodeURIComponent(decoded);
      if (nextDecoded === decoded) break;
      decoded = nextDecoded;
    } catch {
      return fallback;
    }
    if (/[\x00-\x1f\x7f\\]/.test(decoded)) {
      return fallback;
    }
  }

  // Must start with a single '/' and never '//' or '/\'
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || decoded.startsWith("//")) {
    return fallback;
  }

  // Ensure URL parser with a fixed origin stays on the same origin and has no credentials/host override
  try {
    const base = new URL("https://otzi.local");
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== base.origin || parsed.username || parsed.password) {
      return fallback;
    }

    // Strict allowlist check on normalized pathname
    const normalizedPath = parsed.pathname;
    const isAllowed = (ALLOWED_AUTH_REDIRECT_PATHS as readonly string[]).some(
      (allowed) => normalizedPath === allowed || normalizedPath.startsWith(`${allowed}/`)
    );
    if (!isAllowed) {
      return fallback;
    }

    return `${normalizedPath}${parsed.search}`;
  } catch {
    return fallback;
  }
}

export function sanitizeAltText(value: unknown): {
  valid: boolean;
  altText: string | null;
  error?: string;
} {
  if (value === null || value === undefined) {
    return { valid: true, altText: null };
  }
  if (typeof value !== "string") {
    return { valid: false, altText: null, error: "Invalid alt text format." };
  }
  const trimmed = value.trim();
  if (trimmed.length > 300) {
    return {
      valid: false,
      altText: null,
      error: "Caption / alt text must be 300 characters or less.",
    };
  }
  return { valid: true, altText: trimmed || null };
}

export function normalizePhoneNumber(
  rawPhone: unknown,
  rawCountryCode?: unknown
): {
  valid: boolean;
  phone: string | null;
  error?: string;
} {
  if (typeof rawPhone !== "string") {
    return { valid: false, phone: null, error: "Phone number is required." };
  }

  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { valid: false, phone: null, error: "Phone number is required." };
  }

  let e164Candidate: string;
  if (trimmed.startsWith("+")) {
    e164Candidate = "+" + trimmed.slice(1).replace(/[\s().-]/g, "");
  } else {
    const ccRaw =
      typeof rawCountryCode === "string" && rawCountryCode.trim()
        ? rawCountryCode.trim()
        : "+91";
    const normalizedCc =
      "+" + ccRaw.replace(/^\+/, "").replace(/[^0-9]/g, "");
    if (!/^\+[1-9][0-9]{0,2}$/.test(normalizedCc)) {
      return { valid: false, phone: null, error: "Invalid country code." };
    }
    let national = trimmed.replace(/[\s().-]/g, "");
    // Strip single national trunk '0' when combined with a country code
    if (national.startsWith("0") && national.length > 1) {
      national = national.slice(1);
    }
    if (!/^[0-9]+$/.test(national)) {
      return { valid: false, phone: null, error: "Please enter a valid phone number." };
    }
    e164Candidate = `${normalizedCc}${national}`;
  }

  if (!/^\+[1-9][0-9]{6,14}$/.test(e164Candidate)) {
    return {
      valid: false,
      phone: null,
      error: "Please enter a valid phone number with country code.",
    };
  }

  // Country-specific sanity checks for primary markets while staying E.164-compatible globally
  if (e164Candidate.startsWith("+91")) {
    const inNumber = e164Candidate.slice(3);
    if (!/^[6-9][0-9]{9}$/.test(inNumber)) {
      return {
        valid: false,
        phone: null,
        error: "Please enter a valid 10-digit Indian mobile number.",
      };
    }
  } else if (e164Candidate.startsWith("+1")) {
    const usNumber = e164Candidate.slice(2);
    if (!/^[2-9][0-9]{9}$/.test(usNumber)) {
      return {
        valid: false,
        phone: null,
        error: "Please enter a valid 10-digit US/Canada phone number.",
      };
    }
  }

  return { valid: true, phone: e164Candidate };
}

export function sanitizeConversationalServices(rawServices: unknown): {
  valid: boolean;
  services: string[];
  error?: string;
} {
  if (!Array.isArray(rawServices)) {
    return { valid: false, services: [], error: "Please select at least one service." };
  }
  if (rawServices.length > CONVERSATIONAL_SERVICES.length * 2) {
    return { valid: false, services: [], error: "Too many services selected." };
  }

  const allowedSet = new Set<string>(CONVERSATIONAL_SERVICES);
  const seen = new Set<string>();
  const sanitized: string[] = [];

  for (const item of rawServices) {
    if (typeof item !== "string") {
      return { valid: false, services: [], error: "One or more selected services are invalid." };
    }
    const trimmed = item.trim();
    if (!allowedSet.has(trimmed)) {
      return { valid: false, services: [], error: "One or more selected services are invalid." };
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      sanitized.push(trimmed);
    }
  }

  if (sanitized.length === 0) {
    return { valid: false, services: [], error: "Please select at least one service." };
  }

  if (sanitized.includes("Not sure yet") && sanitized.length > 1) {
    return {
      valid: false,
      services: [],
      error: '"Not sure yet" cannot be combined with other service selections.',
    };
  }

  sanitized.sort((a, b) => a.localeCompare(b));
  return { valid: true, services: sanitized };
}

export function isValidIndustry(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (BUSINESS_INDUSTRIES as readonly string[]).includes(value.trim())
  );
}

export function isValidTimeline(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (PROJECT_TIMELINES as readonly string[]).includes(value.trim())
  );
}

export function sanitizeSourcePath(rawPath: unknown): {
  valid: boolean;
  sourcePath: string | null;
  error?: string;
} {
  if (typeof rawPath !== "string") {
    return { valid: false, sourcePath: null, error: "Invalid source path." };
  }
  const trimmed = rawPath.trim();
  if (!trimmed || /[\x00-\x1f\x7f\\]/.test(trimmed)) {
    return { valid: false, sourcePath: null, error: "Invalid source path." };
  }
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("..")) {
    return { valid: false, sourcePath: null, error: "Invalid source path." };
  }

  // Strip query parameters and fragments so sensitive URL parameters are never stored
  const withoutFragment = trimmed.split("#")[0];
  const pathname = withoutFragment.split("?")[0] || "/";
  if (pathname.length > 255 || !pathname.startsWith("/")) {
    return { valid: false, sourcePath: null, error: "Invalid source path." };
  }

  return { valid: true, sourcePath: pathname };
}
