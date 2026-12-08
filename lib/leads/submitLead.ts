import type { createServiceRoleClient as CreateServiceRoleClientFn } from "../supabase/server.ts";
import type { LeadInput, LeadActionResult } from "../../types/lead.ts";
import { isValidEmail, sanitizeDisciplines } from "../security/validation.ts";
import {
  BoundedRateLimiter,
  contactRateLimiter,
  UpstashDistributedRateLimiter,
  createHmacBucketKey,
  type DistributedRateLimiter,
} from "../security/rateLimit.ts";
import {
  verifyTurnstileToken,
  type TurnstileVerificationResult,
} from "../security/turnstile.ts";

export interface SubmitLeadDeps {
  getClient?: () => ReturnType<typeof CreateServiceRoleClientFn>;
  getHeaders?: () => Promise<Headers>;
  rateLimiter?: BoundedRateLimiter | DistributedRateLimiter;
  verifyTurnstile?: (opts: {
    token: unknown;
    remoteIp?: string | null;
    expectedHostnames?: string[];
    expectedAction?: string;
  }) => Promise<TurnstileVerificationResult>;
}

function resolveTrustedClientIp(reqHeaders: Headers): string | null {
  // Only trust platform-controlled Vercel forwarding header; ignore spoofable client headers.
  const vercelIp = reqHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  return vercelIp || null;
}

function resolveRateLimitBuckets(
  reqHeaders: Headers,
  normalizedEmail: string,
  hmacSecret: string | null
): string[] {
  const clientIp = resolveTrustedClientIp(reqHeaders) || "untrusted-fallback";
  if (hmacSecret) {
    return [
      createHmacBucketKey(hmacSecret, "email", normalizedEmail),
      createHmacBucketKey(hmacSecret, "ip", clientIp),
    ];
  }
  return [`email:${normalizedEmail}`, `ip:${clientIp}`];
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

    // 5. Read trusted request headers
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

    const trustedIp = resolveTrustedClientIp(reqHeaders);

    // 6. Optional Cloudflare Turnstile verification (explicitly disabled unless ENABLE_TURNSTILE=true)
    const turnstileEnabled = process.env.ENABLE_TURNSTILE === "true";
    if (deps.verifyTurnstile || turnstileEnabled) {
      const verifyTurnstileFn = deps.verifyTurnstile ?? verifyTurnstileToken;
      const hostHeader = reqHeaders.get("host")?.split(":")[0]?.trim();
      const expectedHostnames = [
        "otzi-vvtt.vercel.app",
        "localhost",
        "127.0.0.1",
        ...(hostHeader ? [hostHeader] : []),
      ];
      const turnstileRes = await verifyTurnstileFn({
        token: data?.turnstileToken,
        remoteIp: trustedIp,
        expectedHostnames,
        expectedAction: "contact_submit",
      });
      if (!turnstileRes.ok) {
        return {
          success: false,
          error:
            turnstileRes.message ||
            "Please complete the human verification challenge before submitting.",
        };
      }
    }

    // 7. Rate limiting: Upstash distributed (fail-closed when ENABLE_UPSTASH_RATE_LIMIT=true),
    // otherwise existing in-memory BoundedRateLimiter.
    let activeLimiter: BoundedRateLimiter | DistributedRateLimiter;
    let hmacSecret: string | null = null;
    const upstashEnabled = process.env.ENABLE_UPSTASH_RATE_LIMIT === "true";

    if (deps.rateLimiter) {
      activeLimiter = deps.rateLimiter;
    } else if (upstashEnabled) {
      const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
      const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
      const secret = process.env.RATE_LIMIT_HMAC_SECRET?.trim();
      if (!upstashUrl || !upstashToken || !secret) {
        console.error("[submitLeadAction] Distributed rate limiter enabled but missing Upstash/HMAC config.");
        return {
          success: false,
          error:
            "Unable to process your inquiry right now. Please try again later or email us directly.",
        };
      }
      hmacSecret = secret;
      activeLimiter = new UpstashDistributedRateLimiter({
        restUrl: upstashUrl,
        restToken: upstashToken,
        windowMs: 10 * 60 * 1000,
        maxRequests: 5,
      });
    } else {
      activeLimiter = contactRateLimiter;
    }

    try {
      for (const key of resolveRateLimitBuckets(reqHeaders, email, hmacSecret)) {
        const decision = await activeLimiter.check(key);
        if (!decision.allowed) {
          return {
            success: false,
            error: `Too many inquiries submitted recently. Please wait ${decision.retryAfterSeconds} seconds or email us directly.`,
          };
        }
      }
    } catch (rlErr) {
      console.error("[submitLeadAction] Distributed rate limiter failure:", {
        name: rlErr instanceof Error ? rlErr.name : "RateLimitError",
      });
      return {
        success: false,
        error:
          "Unable to process your inquiry right now. Please try again shortly or email us directly.",
      };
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
