# ÖTZI — Creative Marketing & AI Automation Agency Platform

Production Next.js App Router web application and Admin CMS for **ÖTZI** (`https://otzi-vvtt.vercel.app/`), featuring a brutalist editorial portfolio, contact intake pipeline, and private dual-provider media management (Cloudinary + Supabase Storage).

---

## Technology Stack

- **Framework:** Next.js `16.5.0` (App Router, Turbopack, Server Actions)
- **UI & Styling:** React `19.2.9`, TypeScript `5.9.3`, Tailwind CSS v4 (`Space Grotesk` + `Hanken Grotesk`)
- **Backend & Auth:** Supabase (`@supabase/supabase-js`, `@supabase/ssr`, PostgreSQL + Row Level Security)
- **Media:** Cloudinary (`cloudinary` v2 authenticated uploads & signed delivery) with Supabase Storage (`otzi-media`) fallback
- **Deployment:** Vercel

---

## Core Services Represented

1. **Social Media Management & Marketing**
2. **AI Agents**
3. **Paid Ad Management**
4. **Google Business Profile Management**
5. **SEO Management**
6. **Custom Web Development**

---

## Installation & Local Development

### Prerequisites
- **Node.js:** `20+` for Next.js runtime/build; **`22.18+` / `24.x`** recommended for running `npm test` (uses Node native TypeScript type stripping).
- **npm:** `10+`

### Setup
```bash
git clone <repository-url>
cd Otzi
npm install
cp .env.example .env.local
```

Populate `.env.local` with your **development/staging** Supabase and Cloudinary credentials. See [`.env.example`](.env.example) for server-only vs. public variable boundaries.

### Commands
```bash
# Start local development server (http://localhost:3000)
npm run dev

# Type-check & lint
npx tsc --noEmit
npm run lint

# Run automated test suite (Node test runner)
npm test

# Dependency security audit
npm audit
npm audit --omit=dev

# Production build & local production server
npm run build
npm run start
```

---

## Architecture & Operations Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Folder structure, Server/Client boundaries, CMS, media dual-provider flows, caching, and security boundaries.
- [docs/SECURITY.md](docs/SECURITY.md) — Security controls, rate limiting, media verification, release-blocking security backlog, and remediation plan.
- [docs/TESTING.md](docs/TESTING.md) — Automated test coverage, Playwright/axe/Lighthouse verification, and isolated staging setup guide.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Vercel environment setup, `otzimarketing.in` custom domain migration checklist, and non-destructive rollback procedures.
- [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) — Studio CMS guide for creating projects, uploading media, pinning featured reels, and managing leads.
- [docs/SEO_AEO_GEO_STRATEGY.md](docs/SEO_AEO_GEO_STRATEGY.md) — Technical SEO, structured data, AEO/GEO strategy, keyword mapping, and growth roadmap.

---

## Known Limitations

- **Direct `leads` RLS policy:** The database migration grants `INSERT ON public.leads TO anon`, which allows direct Supabase PostgREST inserts bypassing Next.js Server Action validation/rate limits until remediated in a separate database migration (see [docs/SECURITY.md](docs/SECURITY.md)).
- **In-memory rate limiting:** `BoundedRateLimiter` protects individual serverless instances rather than globally across cold starts/regions.
- **Staging verification:** Authenticated admin CRUD and upload E2E flows require an isolated staging Supabase/Cloudinary project (see [docs/TESTING.md](docs/TESTING.md)).
- **Legacy Supabase MP4s:** Un-postered MP4 covers issue HTTP `206` range requests during playback initialization (see video optimization proposal in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).
