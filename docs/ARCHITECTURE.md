# ÖTZI — System Architecture

## 1. Folder Structure

- `app/` — Next.js App Router pages, layouts, metadata routes (`robots.ts`, `sitemap.ts`), auth callback (`app/auth/callback/route.ts`), and Server Actions.
  - Public routes: `/`, `/work`, `/work/[slug]`, `/services`, `/about`, `/contact`.
  - Admin routes (`noindex, nofollow`): `/admin/login`, `/admin/reset-password`, `/admin/(protected)/dashboard`, `/admin/(protected)/projects`, `/admin/(protected)/leads`.
- `components/` — Reusable UI (`Button`, `ArrowLink`, `AlertBanner`), navigation (`Header`, `MobileNav`, `Footer`), portfolio (`ProjectGrid`, `ProjectCard`), media (`MediaFrame`, `ProjectMediaManager`), contact (`ContactForm`), and SEO (`JsonLd`).
- `lib/` — Server-side & shared domain logic:
  - `lib/supabase/` — SSR/public/service-role clients, `verifyAdminAuth`, middleware gate, cached public project queries (`projects.ts`), and media URL signing (`media.ts`, `mediaValidation.ts`).
  - `lib/media/` — Cloudinary signing/verification/deletion (`cloudinary.ts`), purge orchestration (`deletion.ts`), cover resolution (`coverResolution.ts`), ordering (`projectOrdering.ts`), magic-byte sniffing (`magicBytes.ts`), and scrubber math (`scrubber.ts`).
  - `lib/security/` — Input validation (`validation.ts`) and bounded in-memory rate limiting (`rateLimit.ts`).
  - `lib/leads/` — Testable lead ingestion flow (`submitLead.ts`).
  - `lib/seo/` — JSON-LD structured data builders (`structuredData.ts`).
- `supabase/migrations/` — Authoritative PostgreSQL schema, RLS policies, and featured-reel RPCs.
- `tests/` — Native Node test runner suites (`node --test tests/*.test.mjs`).

---

## 2. Server & Client Component Boundaries

- **Server Components (default):** All pages (`app/page.tsx`, `app/work/page.tsx`, `app/work/[slug]/page.tsx`, `app/services/page.tsx`, `app/about/page.tsx`, `app/contact/page.tsx`, `app/admin/(protected)/**`) fetch data server-side using Supabase SSR/public clients and never bundle `SUPABASE_SERVICE_ROLE_KEY` or `CLOUDINARY_API_SECRET` to the client.
- **Client Components (`"use client"`):** Scoped strictly to interactive UI islands (`Header`, `MobileNav`, `BackToTopButton`, `MediaFrame`, `ContactForm`, `ProjectMediaManager`, admin forms/lists, `app/error.tsx`).

---

## 3. Data & Media Architecture

```mermaid
flowchart LR
  Visitor[Visitor Browser] --> Public[Public SSR Routes]
  Public --> Cache["React.cache() Request Scope"]
  Cache --> DB[(Supabase PostgreSQL)]
  Public --> CoverRes[resolveProjectCover]
  CoverRes --> Cloudinary[Cloudinary Signed Delivery]
  CoverRes --> SupabaseStorage[Supabase Private Storage Signed URL]
  Admin[Admin Operator] --> Middleware[Supabase Auth Middleware]
  Middleware --> ProtectedCMS[Admin Server Actions]
  ProtectedCMS --> Verify[verifyAdminAuth]
  Verify --> Upload[Direct Cloudinary / Supabase Upload]
  Upload --> DB
```

- **Cloudinary Primary + Supabase Fallback:** `prepareMediaUploadAction` prioritizes authenticated Cloudinary direct uploads (up to 100MB video / 10MB image, pre-generating `so_0/jpg` video posters) when Cloudinary credentials exist, falling back to signed Supabase Storage (`otzi-media`) uploads otherwise.
- **Request-Scoped Caching:** `lib/supabase/projects.ts` wraps `getPublishedProjects`, `getPublishedProjectBySlug`, `getPublishedProjectNavList`, and `getPublishedProjectSitemapEntries` in `React.cache()`. This deduplicates queries within a single HTTP request (e.g., `generateMetadata` + page render) without sharing expiring signed URLs or private rows across users.
- **Video Preloading & Range Requests:** `MediaFrame` uses `IntersectionObserver` (`rootMargin: "200px 0px"`) and pointer-hover intent so off-screen videos stay at `preload="none"` until needed. Legacy Supabase `.mp4` covers without static posters still trigger browser HTTP `206` range fetches when entering view; see the video optimization proposal below.

---

## 4. Video Optimization Proposal (Pending Owner Approval)

Observed during Step 7 testing: the 3 un-postered Supabase `.mp4` covers on `/` (`33–44 MB` each) trigger repeated Chromium HTTP `206 Partial Content` requests once entering viewport/metadata preload.
- **Recommended improvements (no remote media modified yet):**
  1. Generate lightweight static `.jpg`/`.webp` poster frames at upload time (already handled automatically for Cloudinary video uploads via `eager: "so_0/jpg"`).
  2. Migrate or transcode oversized legacy `.mp4` reels into web-optimized H.264 (`faststart` `moov` atom, capped bitrate 1080p) or Cloudinary adaptive streaming (`f_auto,q_auto`) so `preload="none"` + static poster renders instantly with zero initial video byte transfer.
  3. Preserve original raw files in an archive folder if any re-encoding is authorized; note Cloudinary Free Tier bandwidth/transformation quotas (`25` credits/month) when enabling adaptive derivatives.

---

## 5. Authentication & Security Boundaries

- **Middleware Gate (`lib/supabase/middleware.ts`):** Calls `supabase.auth.getClaims()` and redirects unauthenticated `/admin/*` traffic (`307 /admin/login`).
- **Server Action Defense-in-Depth (`verifyAdminAuth`):** Re-validates `supabase.auth.getUser()` and verifies `profiles.role` is `"admin"` or `"editor"` on every admin mutation.
- **SEO & Metadata Graph:** `app/layout.tsx` emits `Organization` + `WebSite` JSON-LD; route pages emit `BreadcrumbList`, `OfferCatalog`/`Service` (`/services`), and `CreativeWork` (`/work/[slug]`) using verified public URLs (`lib/site.ts`), never expiring signed media URLs.
