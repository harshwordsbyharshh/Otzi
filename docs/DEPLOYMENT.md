# ÖTZI — Deployment & Custom Domain Migration Guide

## 1. Environment Separation

| Environment | Purpose | Env Var Scope | Indexing |
|---|---|---|---|
| **Local Development** | Feature work & unit tests | `.env.local` (gitignored, staging creds recommended) | Local only |
| **Vercel Preview** | PR / branch smoke testing | Vercel `Preview` scope (isolated staging DB/Cloudinary) | Blocked (`X-Robots-Tag: noindex, nofollow`, `Disallow: /`) |
| **Vercel Production** | Live site (`https://otzimarketing.in/`) | Vercel `Production` scope | Public routes indexed; `/admin/*` & `/auth/*` `noindex` |

---

## 2. Vercel Deployment & Rollback

1. Ensure all checks pass locally (`npx tsc --noEmit && npm run lint && npm test && npm run build`).
2. Confirm current Production Deployment ID in Vercel Dashboard before promoting so instant dashboard rollback is available.
3. Verify Preview Environment Variables do not point to production data when testing preview branches (e.g., `security/step-1.5-deps`).
4. **Non-Destructive Git Rollback:**
   ```bash
   # Revert a specific commit cleanly without rewriting history
   git revert <commit-sha>

   # Or create a recovery branch from any verified checkpoint tag
   git switch -c recovery/from-checkpoint checkpoint/step-7.1-final-fixes
   ```

---

## 3. Custom Domain Migration Guide (`otzimarketing.in`)

> **Status:** Domain, DNS, SSL, and Supabase Auth URL migration verified; awaiting final code deployment and `NEXT_PUBLIC_SITE_URL=https://otzimarketing.in` activation.

1. **Add Domain in Vercel:** Open Vercel Project → **Settings → Domains** → add `otzimarketing.in` and `www.otzimarketing.in`.
2. **Configure DNS Records:** Apply the exact `A` record (`76.76.21.21` or Vercel's project-specific apex IP shown in Dashboard) and `CNAME` record (`www` → Vercel's project-specific CNAME value) at your DNS registrar.
3. **Verify HTTPS & Canonical Redirect:** Confirm Vercel issues Let's Encrypt TLS certificates for both apex and `www`, and configure `www.otzimarketing.in` → `https://otzimarketing.in` (`308` permanent redirect). Optionally configure Vercel redirect from `otzi-vvtt.vercel.app` if desired after cutover.
4. **Update Production Environment Variable:** Set `NEXT_PUBLIC_SITE_URL=https://otzimarketing.in` in Vercel **Production** Environment Variables only (keep `Preview` isolated) and redeploy.
5. **Verify Propagated SEO Outputs:** Confirm live responses for `<link rel="canonical">`, `og:url`, `og:image`, `/robots.txt` (`Sitemap:`), `/sitemap.xml`, and JSON-LD `@id`s all resolve to `https://otzimarketing.in`.
6. **Update Supabase Auth Redirects:** In **Supabase Dashboard → Authentication → URL Configuration**, set Site URL to `https://otzimarketing.in` and add `https://otzimarketing.in/auth/callback` to Redirect URLs (keep `https://otzi-vvtt.vercel.app/auth/callback` temporarily during transition).
7. **Search Console:** Verify `otzimarketing.in` property in Google Search Console & Bing Webmaster Tools and submit `https://otzimarketing.in/sitemap.xml`.
8. **Rollback:** Restore `NEXT_PUBLIC_SITE_URL=https://otzi-vvtt.vercel.app`, redeploy, and revert DNS records if cutover issues occur.
