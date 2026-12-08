# ÖTZI Staging Database Initialization Procedure

> **Target Project ONLY:** `tvfrwnwplifgwlysxkot` (`otzi-staging` — Mumbai / Free)
> **NEVER** run these steps against production (`hlcwthrcglwzoeqjdctc`).

---

## 1. Reconciliation Summary (Production Schema vs. `supabase/migrations/`)

1. Production already contains the full schema from all four files in `supabase/migrations/` (`20261004170000_create_leads.sql`, `20261016020000_published_projects_public_access.sql`, `20261018220000_featured_reels.sql`, `20261118000000_add_cloudinary_storage_provider.sql`) **plus** the base objects originally created outside `supabase/migrations/` (`user_role`, `media_type`, `profiles`, `projects`, `media`, `set_updated_at()`, `is_staff()`, `handle_new_user()`, `on_auth_user_created`, staff RLS policies, and the `otzi-media` storage bucket).
2. Re-running the four incremental files blindly after a baseline would duplicate public read policies on `projects`/`media`/`storage.objects` (`Allow public read...` vs. `Public can read...`).
3. Therefore, [`01_otzi_staging_baseline.sql`](./01_otzi_staging_baseline.sql) provides a single idempotent, reconciled staging baseline matching production parity (excluding Supabase-managed `rls_auto_enable`).

---

## 2. Safe Execution Steps (When Authorized)

1. Open the **otzi-staging** project (`tvfrwnwplifgwlysxkot`) in Supabase Dashboard — verify the project ref in the browser URL is `tvfrwnwplifgwlysxkot`.
2. Open **SQL Editor → New Query**.
3. Paste [`01_otzi_staging_baseline.sql`](./01_otzi_staging_baseline.sql) and execute it.
4. Verify in **Table Editor** and **Storage**:
   - Tables created with RLS enabled: `profiles`, `projects`, `media`, `leads`.
   - Bucket `otzi-media` exists.
5. Configure **Authentication → URL Configuration** on `otzi-staging`:
   - Site URL: `http://localhost:3001`
   - Redirect URLs: `http://localhost:3001/auth/callback`
6. Create synthetic test users (`admin`, `editor`, plus an unauthorized non-staff user for negative testing) via Dashboard **Authentication → Users**:
   - Note: Production defines only `admin` and `editor` roles in `public.user_role` (never add a `viewer` enum value).
   - `on_auth_user_created` auto-creates `profiles` with default `'editor'`. Promote the admin test user via `UPDATE public.profiles SET role = 'admin' WHERE id = '<admin-uuid>';`.
   - For negative non-staff authorization testing, delete the `profiles` row of the unauthorized test user (`DELETE FROM public.profiles WHERE id = '<non-staff-uuid>';`) so `is_staff()` returns `false`.
   - Keep **public email signups disabled** in Supabase Auth settings (invite-only) so arbitrary signups cannot receive default `'editor'` access.

---

## 3. Security Remediation Note (Separate Approval Required)

- `01_otzi_staging_baseline.sql` preserves `GRANT INSERT ON public.leads TO anon` and `"Allow public insert on leads"` for parity with current production behavior.
- Removing anonymous direct `INSERT` in favor of server-only `createServiceRoleClient()` + Cloudflare Turnstile + distributed rate limiting remains isolated for subsequent remediation testing on `otzi-staging`.
