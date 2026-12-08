# ÖTZI — SEO, AEO & GEO Strategy Documentation

This document separates **implemented technical foundations** (live in Step 6) from **content, domain, and page proposals** (requiring explicit owner approval before publishing).

---

## 1. Completed Implementation (Step 6)

### Technical SEO
- **Canonical Origin Resolution ([lib/site.ts](file:///c:/Users/0mkar/OneDrive/Documents/myprojects/Otzi/lib/site.ts))**: Updated fallback from outdated `otzi-coral.vercel.app` to `https://otzi-vvtt.vercel.app`. Preview deployments (`VERCEL_ENV === "preview"`) ignore `VERCEL_URL` so preview builds never emit preview-branch canonical URLs.
- **Preview & Admin Indexing Guards ([app/robots.ts](file:///c:/Users/0mkar/OneDrive/Documents/myprojects/Otzi/app/robots.ts), [next.config.ts](file:///c:/Users/0mkar/OneDrive/Documents/myprojects/Otzi/next.config.ts), [app/layout.tsx](file:///c:/Users/0mkar/OneDrive/Documents/myprojects/Otzi/app/layout.tsx), [app/admin/layout.tsx](file:///c:/Users/0mkar/OneDrive/Documents/myprojects/Otzi/app/admin/layout.tsx))**:
  - Production `robots.txt` allows `/` and disallows `/admin/` and `/auth/`.
  - Preview deployments emit `Disallow: /`, `robots: noindex, nofollow`, and `X-Robots-Tag: noindex, nofollow`.
  - `/admin/*` and `/auth/*` carry both metadata `noindex, nofollow` and `X-Robots-Tag: noindex, nofollow, noarchive`.
- **Per-Route Metadata & Canonicals**: Unique titles, descriptions, canonicals, Open Graph, and Twitter Card (`summary_large_image`) metadata across `/`, `/work`, `/work/[slug]`, `/services`, `/about`, and `/contact`, referencing stable public `/images/otzi-hero.png` (never expiring signed storage URLs).
- **Sitemap & Legacy Redirects ([app/sitemap.ts](file:///c:/Users/0mkar/OneDrive/Documents/myprojects/Otzi/app/sitemap.ts), [next.config.ts](file:///c:/Users/0mkar/OneDrive/Documents/myprojects/Otzi/next.config.ts))**: Lightweight published-only project entries with real `updated_at`/`created_at` timestamps; permanent redirects from `/case-studies*` to `/work*`; HTTP `404` (`noindex`) via [app/not-found.tsx](file:///c:/Users/0mkar/OneDrive/Documents/myprojects/Otzi/app/not-found.tsx).

### Structured Data ([lib/seo/structuredData.ts](file:///c:/Users/0mkar/OneDrive/Documents/myprojects/Otzi/lib/seo/structuredData.ts))
- **Root Layout (`Organization`, `WebSite`)**: Consistent `@id` graph using verified contact email (`otzimagency@gmail.com`), logo (`/logo.png`), and verified social links (`instagram.com/otzi.marketing/`, `x.com/otzimagency`).
- **Route Breadcrumbs (`BreadcrumbList`)**: Applied on `/work`, `/work/[slug]`, `/services`, `/about`, and `/contact`.
- **Services (`/services`)**: `OfferCatalog` + `Service` items generated directly from `disciplinesData` in `lib/data/homepage.ts`.
- **Portfolio Projects (`/work/[slug]`)**: `CreativeWork` referencing `Organization` `@id`, discipline, year, and public project URL.
- **Compliance Note**: Zero fabricated reviews, ratings, or unverified physical `LocalBusiness` addresses are emitted. Schema presence improves machine readability but does not guarantee search rich results.

---

## 2. Proposals Requiring Owner Approval (Not Live)

### A. Branded `1200×630` Social-Sharing Image Proposal
- **Current state:** Uses existing public `/images/otzi-hero.png`.
- **Proposal:** Create a dedicated static `public/images/og-otzi-1200x630.png` (brutalist `#000000` canvas, `#c1122f` editorial hairline accent, centered ÖTZI wordmark + `"SOCIAL MEDIA MANAGEMENT & CREATIVE PRODUCTION"` subhead) once approved.

### B. AEO (Answer Engine Optimization) Content & FAQ Proposals
*(Not published live — requires owner copy review before adding to `/services` or `/about`)*
1. **What does ÖTZI do?** ÖTZI is a creative marketing, custom web development, and AI automation agency managing social media production, custom client websites, paid advertising, Google Business Profile optimization, SEO, and AI workflow agents.
2. **Does ÖTZI build custom websites?** Yes — ÖTZI designs and develops custom websites tailored to individual client requirements alongside digital marketing and AI systems.
3. **Which industries does ÖTZI serve?** Focused capabilities in healthcare (hospitals, doctors, dental clinics), real estate, and jewellery alongside broader brand engagements.
4. **How do businesses start a project?** Via `/contact` (or `otzimagency@gmail.com`) specifying service disciplines and project timeline.
- *Note:* Do not add `FAQPage` schema solely to pursue rich results; prioritize clear visible headings and concise factual paragraphs first.

### C. GEO (Generative Engine Optimization) Policy
- **Search vs. Training Crawlers:** Keep standard search crawlers (`Googlebot`, `Bingbot`) allowed while evaluating AI search-indexing bots (e.g., `OAI-SearchBot`, `PerplexityBot`) separately from model-training bots (`GPTBot`, `CCBot`, `Google-Extended`) in `robots.ts` upon owner policy decision.
- **Optional `llms.txt`:** Experimental discovery markdown file summarizing verified services and public URLs — optional discovery aid only, not a ranking signal or inclusion guarantee in ChatGPT, Gemini, Perplexity, or Google AI Overviews.

### D. Keyword-to-Page Mapping & Proposed Future Pages
*(Commercial/informational intent mapping only; no fabricated search volumes or difficulty metrics)*

| Target Route | Status | Primary Intent | Topic Focus |
|---|---|---|---|
| `/` | Live | Brand / Navigational | ÖTZI creative marketing & AI automation overview |
| `/services` | Live | Commercial | Five core agency disciplines overview |
| `/work` | Live | Commercial / Proof | Multi-format reels, carousels & production portfolio |
| `/contact` | Live | Transactional | Project inquiry & scoping intake |
| `/industries/healthcare` | **Proposed** | Commercial / Niche | Social media, patient education reels, GBP & SEO for clinics/doctors/hospitals |
| `/industries/real-estate` | **Proposed** | Commercial / Niche | Property reels, paid lead campaigns & local search for real estate |
| `/industries/jewellery` | **Proposed** | Commercial / Niche | Luxury visual production, reels & paid social for jewellery brands |
| `/services/social-media-marketing` | **Proposed** | Commercial | Dedicated social media management & content planning landing page |
| `/services/ai-agents` | **Proposed** | Commercial | Conversational AI assistants, receptionists & workflow automation |
| `/services/paid-advertising` | **Proposed** | Commercial | Meta Ads, Google Ads & X Ads campaign management |
| `/services/google-business-profile` | **Proposed** | Commercial / Local | Local discovery, GBP profile optimization & review workflows |
| `/services/seo` | **Proposed** | Commercial | Technical SEO, on-page optimization & search intent strategy |
| `/services/web-development` | **Proposed** | Commercial | Custom website design and web development tailored to individual client requirements |

### D.1 Custom Web Development Integration Proposal (Pending Owner Approval)
- **Current gap:** `Custom Web Development` is a confirmed core service, but does not yet appear in `lib/data/homepage.ts` (`disciplinesData` 01–05), `types/lead.ts` (`ALLOWED_DISCIPLINES`), `/`, `/services`, `/contact`, or `OfferCatalog` JSON-LD.
- **Proposed integration (once approved):**
  1. Add discipline `06. CUSTOM WEB DEVELOPMENT` (`"Custom-designed and engineered websites built to individual client requirements."`) to `lib/data/homepage.ts`.
  2. Add `"Custom Web Development"` to `ALLOWED_DISCIPLINES` in `types/lead.ts` (automatically updating `ContactForm` options, `sanitizeDisciplines` validation, and admin lead badges).
  3. Include `06. CUSTOM WEB DEVELOPMENT` in `OfferCatalog` JSON-LD only after visible copy is live on `/` and `/services`.

### E. Internal Linking Recommendations (Design-Preserving)
- Link service cards on `/` (`disciplinesData`) directly to `/services#discipline-01`..`05` anchors.
- Add contextual `"Related Service"` text links inside `/work/[slug]` project detail metadata connecting each project's `discipline` back to `/services` and `/contact`.

---

## 3. Search Monitoring & `otzimarketing.in` Domain Migration Checklist

### Search Console & Webmaster Setup (Manual Owner Steps)
1. **Google Search Console:** Verify `https://otzi-vvtt.vercel.app/` (HTML tag or DNS TXT upon custom domain migration), submit `/sitemap.xml`, inspect URLs (`/`, `/work`, `/services`, `/about`, `/contact`), monitor Index Coverage and Core Web Vitals.
2. **Bing Webmaster Tools:** Import from GSC or verify directly, submit `/sitemap.xml`.
3. **Analytics (Future Approval):** Configure privacy-respecting conversion tracking on `/contact` submission success without blocking main-thread rendering.

### Custom Domain Migration Checklist (`otzimarketing.in`)
1. Verify domain ownership and configure DNS (`A` / `CNAME` records pointing to Vercel) + SSL/TLS HTTPS provisioning in Vercel Dashboard.
2. Add `otzimarketing.in` (and `www.otzimarketing.in` with `308` canonical redirect to apex or chosen primary) in Vercel Project Domains.
3. Set production environment variable `NEXT_PUBLIC_SITE_URL=https://otzimarketing.in` in Vercel Production Env (leave preview isolated).
4. Verify `/robots.txt`, `/sitemap.xml`, `<link rel="canonical">`, `og:url`, and JSON-LD `@id` values automatically resolve to `https://otzimarketing.in`.
5. Update **Supabase Dashboard → Authentication → URL Configuration**: set Site URL to `https://otzimarketing.in` and add `https://otzimarketing.in/auth/callback` to Redirect URLs.
6. Re-verify `otzimarketing.in` in Google Search Console & Bing Webmaster Tools and submit the updated sitemap.

---

## 4. 30 / 60 / 90-Day Organic Growth Roadmap
- **Days 1–30 (Technical & Indexing):** Verify GSC/Bing for current domain, confirm zero indexing errors across public routes and zero indexing of `/admin/*`, deploy approved `1200×630` OG image and internal service-anchor links.
- **Days 31–60 (Service & Industry Expansion):** Approve and publish dedicated `/services/*` and `/industries/*` (Healthcare, Real Estate, Jewellery) pages with concise AEO Q&A sections and cross-links to matching portfolio productions.
- **Days 61–90 (Authority & Domain Cutover):** Execute `otzimarketing.in` migration checklist, audit Search Console query impressions/CTR, expand portfolio project narratives on `/work/[slug]`, and review Core Web Vitals field data.
