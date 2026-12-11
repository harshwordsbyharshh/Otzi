# ÖTZI — Testing & Isolated Staging Guide

## 1. Automated Verification Commands

> **Runtime Note:** `npm test` uses Node's native TypeScript type-stripping (`node --test tests/*.test.mjs`) and requires **Node `>= 22.18` / `24.x`** (verified on `v24.21.0`). Next.js production builds run on Node `20+`.

```bash
npx tsc --noEmit          # TypeScript static type check
npm run lint              # ESLint across repository
npm test                  # 63 unit & behavior tests across 6 test files
npm audit --omit=dev      # Production dependency vulnerability scan
npm run build             # Next.js production build
```

### Test Suites (`tests/`)
- `tests/cloudinary-security.test.mjs` — Upload signing, cross-project prefix containment, `23505` idempotency, purge fail-fast behavior, poster/video cover resolution.
- `tests/media-and-config.test.mjs` — Supabase URL/public-key config, video classification, safe asset paths, 3-tier project ordering.
- `tests/security-hardening.test.mjs` — `verifyAdminAuth` roles, open-redirect blocks, input validators, `BoundedRateLimiter`, honeypot & rate-limited lead submission, binary magic bytes.
- `tests/performance-queries.test.mjs` — Lightweight nav/sitemap queries, zero media signing in nav/sitemap, real `updated_at` timestamps, `React.cache()` wiring.
- `tests/accessibility-and-bugfixes.test.mjs` — Scrubber keyboard math, CTA arrow deduplication, project description deduplication, admin numbering/landmarks.
- `tests/seo-and-metadata.test.mjs` — Canonical fallback (`otzimarketing.in`), preview/staging `noindex` & `VERCEL_URL` isolation, JSON-LD schema builders & XSS escaping.
- `tests/comprehensive-behavior.test.mjs` — Oversized lead payloads, DB error sanitization, dual IP+email rate limits, draft hiding, `Custom Web Development` integration.

---

## 2. Isolated Staging Environment Setup Guide

Never run write, upload, deletion, or auth tests against production `.env.local`.

1. **Create a Separate Supabase Staging Project:**
   - Provision a new free-tier Supabase project (e.g., `otzi-staging`).
   - Run all SQL files in `supabase/migrations/` in chronological order in the staging SQL Editor.
   - Create an `otzi-media` private storage bucket.
   - Create synthetic staging auth users in Supabase Auth and set their `profiles.role` to `"admin"` and `"editor"` (plus a `"viewer"` account for negative authorization tests).
2. **Create Isolated Cloudinary Test Credentials:**
   - Use a separate free-tier Cloudinary cloud (or dedicated staging account) so test uploads/deletions never touch production media.
3. **Seed Safe Synthetic Data:**
   - Insert 3–5 synthetic projects (`REEL`, `POST`, `CAROUSEL`, published and draft) and 1–2 synthetic leads (`test@example.com`). **Never copy real client leads or proprietary media into staging.**
4. **Configure Staging & Vercel Preview Environment Variables:**
   - Point local `.env.local` (or Vercel Preview Environment Variables scoped to `Preview` only) to staging Supabase URL/keys and staging Cloudinary credentials.
5. **Staging E2E Test Checklist:**
   - `/contact` submission writes synthetic lead + appears in `/admin/leads`.
   - Admin login (`admin`/`editor` allowed; `viewer` denied), session expiration redirect, and password reset (`/admin/login` → `/auth/callback` → `/admin/reset-password`).
   - Project create, edit, draft/publish toggle, featured reel pin/reorder, cover selection, media upload/delete across both providers, and project purge deletion.

---

## 3. Troubleshooting Common Test Failures

- **`ERR_MODULE_NOT_FOUND` for `@/` or `next/headers` in `npm test`:** Ensure `lib/` modules imported by `tests/*.test.mjs` use relative `.ts` extensions, `import type` for type-only imports, and lazy `await import(...)` for Next.js server-only modules.
- **Playwright executable missing:** Install isolated Playwright browsers outside the repository (`npx playwright install chromium firefox webkit` inside a temporary runner folder).
