# Changelog

All notable refactoring, security, performance, accessibility, SEO, and documentation milestones on `refactor/production-hardening`.

## Checkpoints

- **Step 8 (`checkpoint/step-8-docs`)**: Complete developer, architecture, security, deployment, staging, admin, and domain migration documentation, plus final production readiness assessment.
- **Step 7.1 (`checkpoint/step-7.1-final-fixes`)**: Integrated `06. CUSTOM WEB DEVELOPMENT` across homepage, `/services`, `/contact`, `ALLOWED_DISCIPLINES`, admin `ProjectForm`, `OfferCatalog` JSON-LD, and SEO documentation; executed Chromium/Firefox/WebKit cross-browser suite and controlled Lighthouse benchmarks.
- **Step 7 (`b44b307`, `checkpoint/step-7-testing`)**: Added `tests/comprehensive-behavior.test.mjs` (`62` passing tests), internal/footer link verification, client JS bundle secret-leak checks, media pipeline coordination checks, and 21-route Playwright suite.
- **Step 6.1 (`aa4941e`, `checkpoint/step-6.1-seo-fixes`)**: Configured `images.qualities: [75, 80]` in `next.config.ts`, verified PNG asset dimensions, audited `AGENTS.md` / callback history, and added Custom Web Development strategy documentation.
- **Step 6 (`a18ea32`, `checkpoint/step-6-seo`)**: Updated `lib/site.ts` canonical fallback to `https://otzi-vvtt.vercel.app`, blocked preview indexing/preview canonicals, added `Organization`, `WebSite`, `BreadcrumbList`, `OfferCatalog`/`Service`, and `CreativeWork` JSON-LD, and created `docs/SEO_AEO_GEO_STRATEGY.md`.
- **Step 5.1 (`b288019`, `checkpoint/step-5.1-a11y-final`)**: Defined `.font-display-sm` and `.font-display-lg` typography utilities and introduced `--color-primary-text: #ef3b52` for WCAG AA small-text contrast while preserving `--color-primary: #c1122f`.
- **Step 5 (`11b205d`, `checkpoint/step-5-a11y-fixes`)**: Removed duplicate CTA arrows, fixed duplicate project descriptions & empty summary containers, fixed `ProjectForm` section numbering, updated `otzi-media` labels, removed nested `<main>` on `/admin/reset-password`, added skip link, `MobileNav` focus trap/restoration, `MediaFrame` keyboard scrubber, and `ContactForm` ARIA validation.
- **Step 4 (`024b032`, `checkpoint/step-4-perf`)**: Added `React.cache()` request deduplication, `getPublishedProjectNavList()`, `getPublishedProjectSitemapEntries()` with real `updated_at` timestamps, deferred video metadata preloading, and `Header` logo `sizes="100px"`.
- **Step 3 (`5ad44de`, `checkpoint/step-3-security`)**: Added `lib/security/validation.ts`, `BoundedRateLimiter`, `detectMediaMimeFromBytes`, honeypot lead protection, open-redirect validation on `/auth/callback`, Server Action UUID/input/media ownership validation, error sanitization, and HTTP security headers.
- **Step 2 (`c41e80c`, `checkpoint/step-2-arch`)**: Extracted shared `verifyAdminAuth` helper and media/config helpers, removed unused starter SVGs, fixed lint issues.
- **Step 1.5 (`509d916`, `checkpoint/step-1.5-deps` & `security/step-1.5-deps`)**: Remediated dependency vulnerabilities (`next@16.5.0`, `react@19.2.9`, `react-dom@19.2.9`, `eslint-config-next@16.5.0`, `0` audit vulnerabilities).
- **Pre-Refactor Baseline (`e0458f0`, `backup/pre-refactor`)**: Original `master` snapshot preserved prior to refactoring.
