export type EnvMap = Record<string, string>;

const KNOWN_PROD_SUPABASE_HOSTS = new Set(["hlcwthrcglwzoeqjdctc.supabase.co"]);
const KNOWN_PROD_CLOUDINARY_CLOUDS = new Set(["jdn58nxv"]);

export function parseEnvContent(raw: string): EnvMap {
  const result: EnvMap = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function extractHostname(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    const normalized =
      rawUrl.startsWith("http://") || rawUrl.startsWith("https://")
        ? rawUrl
        : `https://${rawUrl}`;
    return new URL(normalized).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export interface StagingValidationResult {
  valid: boolean;
  errors: string[];
  sanitizedEnv: EnvMap;
  stagingHost: string | null;
  cloudinaryEnabled: boolean;
}

/**
 * Validates that .env.staging.local defines valid non-placeholder staging Supabase credentials,
 * blocks accidental reuse of production Supabase or production Cloudinary credentials, and
 * explicitly blanks out any keys present in .env.local so Next.js cannot fall back to them.
 */
export function validateStagingEnvironment(
  stagingEnv: EnvMap,
  prodEnv: EnvMap = {}
): StagingValidationResult {
  const errors: string[] = [];

  const supaUrl = (stagingEnv.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const supaKey = (
    stagingEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    stagingEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!supaUrl || supaUrl.includes("YOUR-STAGING")) {
    errors.push(
      "NEXT_PUBLIC_SUPABASE_URL in .env.staging.local must be set to your otzi-staging URL."
    );
  }

  const stagingHost = extractHostname(supaUrl);
  if (supaUrl && !supaUrl.includes("YOUR-STAGING") && !stagingHost) {
    errors.push("NEXT_PUBLIC_SUPABASE_URL is not a valid URL.");
  }

  const prodHost = extractHostname(prodEnv.NEXT_PUBLIC_SUPABASE_URL);
  if (
    stagingHost &&
    (KNOWN_PROD_SUPABASE_HOSTS.has(stagingHost) ||
      (prodHost && stagingHost === prodHost))
  ) {
    errors.push(
      `SAFETY BLOCK: Staging Supabase host (${stagingHost}) matches the production Supabase project.`
    );
  }

  if (!supaKey || supaKey.includes("YOUR-STAGING")) {
    errors.push(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.staging.local must be set to your staging key."
    );
  }

  const stagingCloud = (stagingEnv.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "").trim();
  const prodCloud = (prodEnv.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "").trim();
  if (
    stagingCloud &&
    (KNOWN_PROD_CLOUDINARY_CLOUDS.has(stagingCloud) ||
      (prodCloud && stagingCloud === prodCloud))
  ) {
    errors.push(
      "SAFETY BLOCK: NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME matches production Cloudinary. Leave empty or use an isolated test cloud."
    );
  }

  for (const secretKey of ["CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
    const val = (stagingEnv[secretKey] || "").trim();
    const prodVal = (prodEnv[secretKey] || "").trim();
    if (val && prodVal && val === prodVal) {
      errors.push(
        `SAFETY BLOCK: ${secretKey} matches the production credential in .env.local.`
      );
    }
  }

  // Explicitly override all .env.local keys with "" unless set in .env.staging.local
  // so Next.js @next/env never falls back to .env.local production values.
  const sanitizedEnv: EnvMap = {};
  for (const prodKey of Object.keys(prodEnv)) {
    sanitizedEnv[prodKey] = "";
  }
  for (const [k, v] of Object.entries(stagingEnv)) {
    sanitizedEnv[k] = v;
  }
  sanitizedEnv.OTZI_ENV = "staging";

  const cloudinaryEnabled = Boolean(
    sanitizedEnv.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME &&
      sanitizedEnv.CLOUDINARY_API_KEY &&
      sanitizedEnv.CLOUDINARY_API_SECRET
  );

  return {
    valid: errors.length === 0,
    errors,
    sanitizedEnv,
    stagingHost,
    cloudinaryEnabled,
  };
}
