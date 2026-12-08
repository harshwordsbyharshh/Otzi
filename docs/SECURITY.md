# ÖTZI — Security Architecture & Remediation Plan

## 1. Implemented Security Controls

- **Admin Authentication & Authorization:**
  - `lib/supabase/middleware.ts` enforces `getClaims()` across `/admin/*` (excluding `/admin/login`), redirecting unauthenticated requests (`307 /admin/login`).
  - `lib/supabase/auth.ts` (`verifyAdminAuth`) re-validates `supabase.auth.getUser()` and checks `profiles.role IN ('admin', 'editor')` inside every Server Action.
- **Open-Redirect & Auth Callback Hardening:** `app/auth/callback/route.ts` uses `resolveSafeAuthRedirectPath()` (2-pass URL decode guard blocking `//`, `/\`, `%2f%2f`, `%252f`, external origins, `javascript:`, CRLF, and non-allowlisted paths) and bounds `code.length <= 512`.
- **Input Validation & Error Sanitization:** `lib/security/validation.ts` enforces UUID, slug, year, email, discipline allowlist, cover path, and caption bounds. Server Actions log only non-PII `{ name, code }` and return generic error messages.
- **Media Upload Hardening:** `app/admin/(protected)/projects/mediaActions.ts` enforces `projects/${projectId}/` prefix containment, rejects `..`/`\\` traversal, verifies binary file magic bytes (`detectMediaMimeFromBytes` for JPEG, PNG, WebP, WebM, MP4) on server uploads, verifies Supabase Storage object presence on direct fallback uploads, and verifies Cloudinary signatures/IDs on Cloudinary uploads.
- **Contact Form Anti-Abuse:** Hidden `website` honeypot + `BoundedRateLimiter` (`5` requests / `10` minutes, `maxEntries = 1000`) checking independent `email:<normalizedEmail>` and `ip:<x-vercel-forwarded-for || "untrusted-fallback">` buckets.
- **HTTP Security Headers (`next.config.ts`):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, conditional Vercel HSTS, preview `X-Robots-Tag: noindex, nofollow`, and `/admin/*` + `/auth/*` `noindex, nofollow, noarchive`.

---

## 2. Release-Blocking Security Remediation Plan (Requires Separate Approval)

| # | Issue | Root Cause & Risk | Recommended Solution & Infrastructure | Expected Free-Tier / Cost |
|---|---|---|---|---|
| **1–2** | **Direct anonymous `INSERT` on `public.leads` & least-privilege DB persistence** | `20261004170000_create_leads.sql` grants `INSERT TO anon` (`WITH CHECK (true)`). Attackers can POST directly to Supabase PostgREST using the public key, bypassing validation, honeypot, and rate limiting. | Revoke `anon` `INSERT` via SQL migration; route `submitLeadAction` through a dedicated server-only `createServiceRoleClient()` insert after validation, CAPTCHA, and rate checks. | Existing Supabase Free/Pro tier (\$0 additional). |
| **3** | **Bot / Spam Protection** | No external CAPTCHA challenge on `/contact`. | Integrate **Cloudflare Turnstile** widget in `ContactForm.tsx` + server-side `siteverify` check in `lib/leads/submitLead.ts`. | Cloudflare Turnstile Free Tier (\$0 up to standard limits). |
| **4** | **Distributed Rate Limiting** | `BoundedRateLimiter` is per-serverless-instance memory (resets on cold starts; off-Vercel requests share `"ip:untrusted-fallback"`). | Replace/augment with Upstash Redis (`@upstash/ratelimit`) or Vercel KV sliding window keyed independently on IP and email. | Upstash Redis Free Tier (`10k` commands/day, \$0; pay-as-you-go if exceeded). |
| **5** | **Trusted Provider Media Verification** | Magic-byte and `storage.list()` checks verify header bytes/presence, not full media re-encoding or malware scanning. | Enforce Cloudinary strict upload presets (`allowed_formats`, moderation/re-encoding) or server-side transcoding queue. | Existing Cloudinary Free Tier (`25` credits/mo). |
| **6** | **CSP Report-Only Rollout** | No `Content-Security-Policy` header active yet. | Deploy `Content-Security-Policy-Report-Only` permitting `'self'`, `'unsafe-inline'`, `*.supabase.co`, and `res.cloudinary.com`; audit violation reports before enforcing. | \$0 (Next.js `next.config.ts`). |
| **7** | **Isolated Authenticated Integration Testing** | `.env.local` points to production Supabase/Cloudinary; live auth/CMS CRUD tests are blocked. | Provision isolated staging Supabase + Cloudinary projects (see `docs/TESTING.md`) and run Playwright authenticated E2E suite. | Supabase/Cloudinary Free Tier staging projects (\$0). |
| **8** | **Pending Security-Only Dependency Promotion** | `security/step-1.5-deps` (`509d916`, Next `16.5.0`, React `19.2.9`) awaits owner Vercel Dashboard verification before preview/prod push. | Confirm Vercel rollback deployment ID and preview env isolation, push `security/step-1.5-deps`, run smoke tests, then promote. | \$0 (existing Vercel project). |

### Safe Rollout Sequence for `public.leads` (Zero Contact Form Downtime)
1. Deploy server-side `submitLeadAction` updated to use `createServiceRoleClient()` + Turnstile verification + distributed rate limiter **while** `anon` INSERT policy still exists (no downtime).
2. Verify `/contact` submissions succeed end-to-end in staging and production.
3. Apply SQL migration revoking `GRANT INSERT ON public.leads TO anon` and dropping `"Allow public insert on leads"` for `anon`.
4. **Rollback:** If issues occur, re-apply the `GRANT INSERT ... TO anon` + RLS policy SQL statement immediately without redeploying application code.
