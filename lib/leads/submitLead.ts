import type { createServiceRoleClient as CreateServiceRoleClientFn } from "../supabase/server.ts";
import type { LeadInput, LeadActionResult } from "../../types/lead.ts";
import { isValidEmail, sanitizeDisciplines } from "../security/validation.ts";
import { contactRateLimiter, BoundedRateLimiter } from "../security/rateLimit.ts";

export interface SubmitLeadDeps {
  getClient?: () => ReturnType<typeof CreateServiceRoleClientFn>;
  getHeaders?: () => Promise<Headers>;
  rateLimiter?: BoundedRateLimiter;
}

function resolveTrustedRateLimitKeys(
  reqHeaders: Headers,
  normalizedEmail: string
): string[] {
  // Only rely on platform-controlled IP headers (Vercel sets x-vercel-forwarded-for),
  // never trusting arbitrary client-controlled forwarding headers alone.
  const vercelIp = reqHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  const keys = [`email:${normalizedEmail}`];
  if (vercelIp) {
    keys.push(`ip:${vercelIp}`);
  } else {
    keys.push("ip:untrusted-fallback");
  }
  return keys;
}

export async function processLeadSubmission(
  data: LeadInput,
  deps: SubmitLeadDeps = {}
): Promise<LeadActionResult> {
  try {
    // 1. Server-side honeypot check: silently accept bot submissions without DB write
    if (typeof data?.website === "string" && data.website.trim().length > 0) {
      return { success: true };
    }

    // 2. Sanitize and trim inputs
    const fullName = typeof data?.full_name === "string" ? data.full_name.trim() : "";
    const organization =
      typeof data?.organization === "string" ? data.organization.trim() || null : null;
    const email = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
    const details = typeof data?.details === "string" ? data.details.trim() : "";

    // 3. Validate required string fields and bounds
    if (!fullName) {
      return { success: false, error: "Full name is required." };
    }
    if (fullName.length > 150) {
      return { success: false, error: "Full name must be 150 characters or less." };
    }

    if (!email || !isValidEmail(email)) {
      return { success: false, error: "A valid email address is required." };
    }

    if (organization && organization.length > 150) {
      return {
        success: false,
        error: "Organization name must be 150 characters or less.",
      };
    }

    if (!details) {
      return {
        success: false,
        error: "Project overview and timeline are required.",
      };
    }
    if (details.length > 5000) {
      return {
        success: false,
        error: "Project details must be 5000 characters or less.",
      };
    }

    // 4. Validate and deduplicate disciplines strictly against allowed options
    const disciplineCheck = sanitizeDisciplines(data?.disciplines ?? []);
    if (!disciplineCheck.valid) {
      return {
        success: false,
        error: disciplineCheck.error || "One or more selected disciplines are invalid.",
      };
    }

    // 5. Best-effort in-memory rate limiting
    const limiter = deps.rateLimiter ?? contactRateLimiter;
    let reqHeaders: Headers;
    try {
      if (deps.getHeaders) {
        reqHeaders = await deps.getHeaders();
      } else {
        const { headers } = await import("next/headers");
        reqHeaders = await headers();
      }
    } catch {
      reqHeaders = new Headers();
    }

    for (const key of resolveTrustedRateLimitKeys(reqHeaders, email)) {
      const decision = limiter.check(key);
      if (!decision.allowed) {
        return {
          success: false,
          error: `Too many inquiries submitted recently. Please wait ${decision.retryAfterSeconds} seconds or email us directly.`,
        };
      }
    }

    // 6. Insert strictly via server-only service-role client (never anon fallback)
    const getClientFn =
      deps.getClient ?? (await import("../supabase/server.ts")).createServiceRoleClient;
    const supabase = getClientFn();
    if (!supabase) {
      console.error("[submitLeadAction] Server lead client unavailable (missing SUPABASE_SERVICE_ROLE_KEY).");
      return {
        success: false,
        error:
          "Unable to record your enquiry at this time. Please try again or reach out directly.",
      };
    }

    const { error: insertError } = await supabase.from("leads").insert({
      full_name: fullName,
      organization,
      email,
      disciplines: disciplineCheck.disciplines,
      details,
      status: "new",
    });

    if (insertError) {
      console.error("[submitLeadAction] Supabase insert rejected:", {
        code: (insertError as { code?: string }).code || "unknown",
      });
      return {
        success: false,
        error:
          "Unable to record your enquiry at this time. Please try again or reach out directly.",
      };
    }

    return { success: true };
  } catch (err) {
    console.error("[submitLeadAction] Unexpected failure:", {
      name: err instanceof Error ? err.name : "UnknownError",
    });
    return {
      success: false,
      error:
        "An unexpected error occurred while transmitting your enquiry. Please try again.",
    };
  }
}
