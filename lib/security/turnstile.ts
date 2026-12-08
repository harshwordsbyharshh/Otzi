export interface TurnstileVerificationResult {
  ok: boolean;
  errorCode?: string;
  message?: string;
}

export interface VerifyTurnstileOptions {
  token: unknown;
  remoteIp?: string | null;
  expectedHostnames?: string[];
  expectedAction?: string;
  secretKey?: string;
  fetchImpl?: typeof fetch;
  vercelEnv?: string;
}

const CLOUDFLARE_SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const OFFICIAL_TEST_SECRETS = new Set([
  "1x0000000000000000000000000000000AA",
  "2x0000000000000000000000000000000AA",
  "3x0000000000000000000000000000000AA",
]);

/**
 * Verifies a Cloudflare Turnstile token server-side via Siteverify.
 * Fails closed on missing configuration, timeouts, or verification failures.
 */
export async function verifyTurnstileToken(
  options: VerifyTurnstileOptions
): Promise<TurnstileVerificationResult> {
  const token =
    typeof options.token === "string" ? options.token.trim() : "";

  if (!token || token.length > 2048) {
    return {
      ok: false,
      errorCode: "missing-token",
      message: "Please complete the human verification challenge before submitting.",
    };
  }

  const secretKey = (
    options.secretKey ??
    process.env.TURNSTILE_SECRET_KEY ??
    ""
  ).trim();

  if (!secretKey) {
    return {
      ok: false,
      errorCode: "not-configured",
      message:
        "Verification service is currently unavailable. Please try again later or email us directly.",
    };
  }

  const vercelEnv = options.vercelEnv ?? process.env.VERCEL_ENV;
  const isTestSecret = OFFICIAL_TEST_SECRETS.has(secretKey);
  if (vercelEnv === "production" && isTestSecret) {
    return {
      ok: false,
      errorCode: "invalid-production-config",
      message:
        "Verification service is currently unavailable. Please try again later or email us directly.",
    };
  }

  const body = new URLSearchParams();
  body.set("secret", secretKey);
  body.set("response", token);
  if (options.remoteIp) {
    body.set("remoteip", options.remoteIp);
  }

  const fetchFn = options.fetchImpl ?? fetch;

  try {
    const res = await fetchFn(CLOUDFLARE_SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return {
        ok: false,
        errorCode: `http-${res.status}`,
        message:
          "Unable to verify your submission right now. Please try again shortly.",
      };
    }

    const data = (await res.json()) as {
      success?: boolean;
      hostname?: string;
      action?: string;
      "error-codes"?: string[];
    };

    if (!data?.success) {
      const codes = Array.isArray(data?.["error-codes"])
        ? data["error-codes"].join(",")
        : "rejected";
      return {
        ok: false,
        errorCode: codes,
        message:
          "Verification challenge expired or failed. Please complete the challenge again.",
      };
    }

    if (
      options.expectedAction &&
      data.action &&
      data.action !== options.expectedAction
    ) {
      return {
        ok: false,
        errorCode: "action-mismatch",
        message:
          "Verification challenge did not match this form. Please refresh and try again.",
      };
    }

    if (
      !isTestSecret &&
      options.expectedHostnames &&
      options.expectedHostnames.length > 0
    ) {
      const host = (data.hostname || "").toLowerCase();
      const allowed = options.expectedHostnames.map((h) => h.toLowerCase());
      if (!host || !allowed.includes(host)) {
        return {
          ok: false,
          errorCode: "hostname-mismatch",
          message:
            "Verification challenge could not be validated for this domain.",
        };
      }
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      errorCode: "service-unreachable",
      message:
        "Verification service timed out or is unreachable. Please try again shortly.",
    };
  }
}
