# ÖTZI — Admin CMS Operator Guide

## 1. Accessing the Studio Console
- Navigate to `/admin/login` and sign in with an authorized operator account (`profiles.role` must be `"admin"` or `"editor"`).
- Use **Forgot Access Key?** to trigger a recovery email linking back to `/auth/callback` → `/admin/reset-password`.
- **Note:** Admin routes emit `noindex, nofollow, noarchive` headers and are excluded from search indexing.

## 2. Managing Productions (`/admin/projects`)
1. Click **CREATE PROJECT** to open `/admin/projects/new`.
2. Fill the 4 sequential sections (`01. PRODUCTION IDENTIFIER`, `02. FORMAT & TAXONOMY`, `03. EDITORIAL NARRATIVE & BRIEF`, `04. PUBLISHING STATE & CONTROLS`).
3. Save the initial draft to enable the **Media Assets & Production Cover** suite (`/admin/projects/[id]/edit`).
4. Upload images (`.jpg`, `.jpeg`, `.png`, `.webp`, max `10 MB`) or videos (`.mp4`, `.webm`, max `100 MB`).
   - Images/videos upload directly to private studio storage (Cloudinary authenticated storage when configured, or Supabase Storage fallback).
   - Use **SET AS COVER** to choose the active card cover; deleting a project automatically purges attached storage objects across both providers before removing database rows.
5. Toggle **Published** when ready to expose the project on `/`, `/work`, `/work/[slug]`, and `/sitemap.xml`.

## 3. Featured Reels Management (`/admin/projects`)
- Only **published** projects with asset type `REEL` can be pinned (maximum `5` featured reels).
- Reorder pinned reels using the controls and click **SAVE ORDER →**. Featured Reel #1 occupies the primary slot on the homepage portfolio grid.

## 4. Managing Client Leads (`/admin/leads`)
- View incoming `/contact` inquiries, filter by status (`all`, `new`, `contacted`, `archived`), update lead status, or delete spam/resolved entries.
- Selected client services (including **Custom Web Development**) display directly as discipline tags on each lead card.
