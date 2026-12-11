import type { createServiceRoleClient as CreateServiceRoleClientFn } from "../supabase/server.ts";
import {
  PRIVACY_NOTICE_VERSION,
  type LeadInput,
  type LeadActionResult,
} from "../../types/lead.ts";
import {
  isValidEmail,
  isValidIndustry,
  isValidTimeline,
  isValidUuid,
  normalizePhoneNumber,
  sanitizeConversationalServices,
  sanitizeDisciplines,
  sanitizeSourcePath,
} from "../security/validation.ts";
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
import {
  broadcastLeadsChanged,
  type BroadcastLeadsChangedOptions,
  type BroadcastLeadsResult,
} from "./realtimeBroadcast.ts";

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
  broadcastLeads?: (
    opts: BroadcastLeadsChangedOptions
  ) => Promise<BroadcastLeadsResult>;
}

function resolveTrustedClientIp(reqHeaders: Headers): string | null {
  // Only trust platform-controlled Vercel forwarding header; ignore spoofable client headers.
  const vercelIp = reqHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  return vercelIp || null;
}

function resolveRateLimitBuckets(
  reqHeaders: Headers,
  normalizedEmail: string | null,
  normalizedPhone: string | null,
  hmacSecret: string | null
): string[] {
  const clientIp = resolveTrustedClientIp(reqHeaders) || "untrusted-fallback";
  const buckets: string[] = [];

  if (hmacSecret) {
    if (normalizedEmail) {
      buckets.push(createHmacBucketKey(hmacSecret, "email", normalizedEmail));
    }
    if (normalizedPhone) {
      buckets.push(createHmacBucketKey(hmacSecret, "phone", normalizedPhone));
    }
    buckets.push(createHmacBucketKey(hmacSecret, "ip", clientIp));
    return buckets;
  }

  if (normalizedEmail) buckets.push(`email:${normalizedEmail}`);
  if (normalizedPhone) buckets.push(`phone:${normalizedPhone}`);
  buckets.push(`ip:${clientIp}`);
  return buckets;
}

function isConversationalSubmission(data: LeadInput): boolean {
  return (
    data?.phone !== undefined ||
    data?.country_code !== undefined ||
    data?.industry !== undefined ||
    data?.timeline !== undefined ||
    data?.submission_id !== undefined ||
    data?.source_path !== undefined ||
    data?.privacy_acknowledged !== undefined
  );
}

interface NormalizedInsertRow {
  full_name: string;
  organization: string | null;
  email: string | null;
  phone: string | null;
  disciplines: string[];
  industry: string | null;
  timeline: string | null;
  details: string | null;
  source_path: string | null;
  submission_id: string | null;
  privacy_notice_version: string | null;
  privacy_acknowledged_at: string | null;
  status: "new";
}

function payloadsMatchForIdempotency(
  existing: Record<string, unknown>,
  incoming: NormalizedInsertRow
): boolean {
  const existingDisciplines = Array.isArray(existing.disciplines)
    ? [...existing.disciplines].map(String).sort((a, b) => a.localeCompare(b))
    : [];
  const incomingDisciplines = [...incoming.disciplines].sort((a, b) =>
    a.localeCompare(b)
  );

  if (existingDisciplines.length !== incomingDisciplines.length) return false;
  for (let i = 0; i < incomingDisciplines.length; i++) {
    if (existingDisciplines[i] !== incomingDisciplines[i]) return false;
  }

  return (
    (existing.full_name ?? null) === incoming.full_name &&
    (existing.organization ?? null) === incoming.organization &&
    (existing.email ?? null) === incoming.email &&
    (existing.phone ?? null) === incoming.phone &&
    (existing.industry ?? null) === incoming.industry &&
    (existing.timeline ?? null) === incoming.timeline &&
    (existing.details ?? null) === incoming.details &&
    (existing.source_path ?? null) === incoming.source_path &&
    (existing.privacy_notice_version ?? null) === incoming.privacy_notice_version
  );
}

export async function processLeadSubmission(
  data: LeadInput,
  deps: SubmitLeadDeps = {}
): Promise<LeadActionResult> {
  try {
    // 1. Server-side honeypot check: silently accept bot submissions without DB write or broadcast
    if (typeof data?.website === "string" && data.website.trim().length > 0) {
      return { success: true };
    }

    const conversational = isConversationalSubmission(data);

    // 2. Sanitize and normalize shared string inputs (empty optional strings -> null)
    const fullName = typeof data?.full_name === "string" ? data.full_name.trim() : "";
    const organization =
      typeof data?.organization === "string" ? data.organization.trim() || null : null;
    const rawEmail = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
    const email: string | null = rawEmail || null;
    const rawDetails = typeof data?.details === "string" ? data.details.trim() : "";
    const details: string | null = rawDetails || null;

    // 3. Validate common bounds
    if (!fullName) {
      return { success: false, error: "Full name is required." };
    }
    if (fullName.length > 150) {
      return { success: false, error: "Full name must be 150 characters or less." };
    }
    if (organization && organization.length > 150) {
      return {
        success: false,
        error: "Business / organization name must be 150 characters or less.",
      };
    }
    if (details && details.length > 5000) {
      return {
        success: false,
        error: "Project details must be 5000 characters or less.",
      };
    }

    let insertRow: NormalizedInsertRow;

    if (conversational) {
      // Strict 4-step conversational validation
      const phoneCheck = normalizePhoneNumber(data?.phone, data?.country_code);
      if (!phoneCheck.valid || !phoneCheck.phone) {
        return { success: false, error: phoneCheck.error || "Valid phone number is required." };
      }

      if (email && !isValidEmail(email)) {
        return { success: false, error: "Please enter a valid email address." };
      }

      const serviceCheck = sanitizeConversationalServices(data?.disciplines ?? []);
      if (!serviceCheck.valid) {
        return {
          success: false,
          error: serviceCheck.error || "Please select at least one valid service.",
        };
      }

      if (!isValidIndustry(data?.industry)) {
        return { success: false, error: "Please select a valid business industry." };
      }

      if (!isValidTimeline(data?.timeline)) {
        return { success: false, error: "Please select a valid project timeline." };
      }

      const sourceCheck = sanitizeSourcePath(data?.source_path);
      if (!sourceCheck.valid || !sourceCheck.sourcePath) {
        return { success: false, error: sourceCheck.error || "Invalid submission source." };
      }

      if (!isValidUuid(data?.submission_id)) {
        return { success: false, error: "Invalid submission reference. Please try again." };
      }

      if (data?.privacy_acknowledged !== true) {
        return {
          success: false,
          error: "Please acknowledge the privacy notice before submitting.",
        };
      }

      insertRow = {
        full_name: fullName,
        organization,
        email,
        phone: phoneCheck.phone,
        disciplines: serviceCheck.services,
        industry: data.industry.trim(),
        timeline: data.timeline.trim(),
        details,
        source_path: sourceCheck.sourcePath,
        submission_id: data.submission_id.trim().toLowerCase(),
        privacy_notice_version: PRIVACY_NOTICE_VERSION,
        privacy_acknowledged_at: new Date().toISOString(),
        status: "new",
      };
    } else {
      // Legacy contact form compatibility
      if (!email || !isValidEmail(email)) {
        return { success: false, error: "A valid email address is required." };
      }
      if (!details) {
        return {
          success: false,
          error: "Project overview and timeline are required.",
        };
      }

      const disciplineCheck = sanitizeDisciplines(data?.disciplines ?? []);
      if (!disciplineCheck.valid) {
        return {
          success: false,
          error: disciplineCheck.error || "One or more selected disciplines are invalid.",
        };
      }

      insertRow = {
        full_name: fullName,
        organization,
        email,
        phone: null,
        disciplines: disciplineCheck.disciplines,
        industry: null,
        timeline: null,
        details,
        source_path: null,
        submission_id: null,
        privacy_notice_version: null,
        privacy_acknowledged_at: null,
        status: "new",
      };
    }

    // 4. Read trusted request headers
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

    // 5. Optional Cloudflare Turnstile verification
    const turnstileEnabled = process.env.ENABLE_TURNSTILE === "true";
    if (deps.verifyTurnstile || turnstileEnabled) {
      const verifyTurnstileFn = deps.verifyTurnstile ?? verifyTurnstileToken;
      const hostHeader = reqHeaders.get("host")?.split(":")[0]?.trim();
      const expectedHostnames = [
        "otzimarketing.in",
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

    // 6. Rate limiting: Upstash distributed (fail-closed when enabled), otherwise in-memory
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
      const buckets = resolveRateLimitBuckets(
        reqHeaders,
        insertRow.email,
        insertRow.phone,
        hmacSecret
      );
      for (const key of buckets) {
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

    // 7. Insert strictly via server-only service-role client (never anon fallback)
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

    const { error: insertError } = await supabase.from("leads").insert(insertRow);

    if (insertError) {
      const errObj = insertError as { code?: string; message?: string; details?: string };
      const errCode = errObj.code || "unknown";

      // 8. Idempotent retry verification strictly for idx_leads_submission_id_unique (23505)
      if (errCode === "23505" && insertRow.submission_id) {
        const errText = `${errObj.message || ""} ${errObj.details || ""}`;
        const isDifferentConstraint =
          errText.includes("constraint") &&
          !errText.includes("idx_leads_submission_id_unique");

        if (!isDifferentConstraint) {
          const { data: existingRow, error: lookupError } = await supabase
            .from("leads")
            .select(
              "full_name, organization, email, phone, disciplines, industry, timeline, details, source_path, privacy_notice_version"
            )
            .eq("submission_id", insertRow.submission_id)
            .maybeSingle();

          if (!lookupError && existingRow) {
            if (payloadsMatchForIdempotency(existingRow, insertRow)) {
              // Legitimate retry: return success without duplicate DB row or duplicate broadcast
              return { success: true };
            }
            return {
              success: false,
              error:
                "This submission reference conflicts with a previous request. Please refresh and try again.",
            };
          }
        }
      }

      console.error("[submitLeadAction] Supabase insert rejected:", { code: errCode });
      return {
        success: false,
        error:
          "Unable to record your enquiry at this time. Please try again or reach out directly.",
      };
    }

    // 9. Best-effort zero-PII Realtime broadcast after DB commit (never fails persisted lead)
    const broadcastFn = deps.broadcastLeads ?? broadcastLeadsChanged;
    await broadcastFn({ action: "inserted" });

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
