-- ============================================================================
-- OTZI Security Hardening — Private Media Storage Bucket (Step 9.5C)
-- Migration: 20261208130000_private_otzi_media_bucket.sql
--
-- Purpose:
--   1. Convert the 'otzi-media' Supabase Storage bucket from public to private
--      (public = false) so direct /storage/v1/object/public/otzi-media/...
--      requests no longer bypass RLS for draft or unlinked objects.
--   2. Add a provider-aware, namespace-scoped SELECT policy on storage.objects
--      for anon/authenticated restricted strictly to valid Supabase Storage
--      objects ('supabase' provider + 'projects/<project_id>/...' namespace)
--      linked to published = true projects.
--   3. Preserve all 4 existing staff storage policies (public.is_staff()).
--
-- Compatibility:
--   - Deploy compatible application code (no runtime getPublicUrl / raw path
--     fallbacks in coverResolution.ts and projects.ts) BEFORE applying.
--   - Nested RLS: anon has SELECT on public.projects (published = true) and
--     public.media (published project join), neither of which calls is_staff().
--   - Both projects.cover_storage_provider and media.storage_provider are
--     NOT NULL DEFAULT 'supabase' with CHECK ('supabase', 'cloudinary').
--
-- Rollback Strategy (Secure-by-Default):
--   Keep 'otzi-media' private (public = false) during normal recovery.
--   If public media delivery fails, first inspect SUPABASE_SERVICE_ROLE_KEY,
--   storage.objects RLS policies, and project/media storage_path prefixes.
--   Restoring public = true exposes draft/unlinked object paths and is strictly
--   an exceptional, security-sensitive emergency action requiring explicit
--   approval:
--     -- EMERGENCY BREAK-GLASS ONLY (requires explicit approval):
--     -- UPDATE storage.buckets SET public = true WHERE id = 'otzi-media';
--     -- DROP POLICY IF EXISTS "Public can read published project media objects" ON storage.objects;
-- ============================================================================

BEGIN;

-- 1. Preflight checks
DO $$
DECLARE
  v_bucket_exists boolean;
  v_objects_rls boolean;
  v_media_rls boolean;
  v_projects_rls boolean;
  v_unexpected_all integer;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'otzi-media'
  ) INTO v_bucket_exists;

  IF NOT v_bucket_exists THEN
    RAISE EXCEPTION 'Preflight failed: storage bucket "otzi-media" does not exist.';
  END IF;

  SELECT c.relrowsecurity INTO v_objects_rls
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'storage' AND c.relname = 'objects';

  SELECT c.relrowsecurity INTO v_media_rls
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'media';

  SELECT c.relrowsecurity INTO v_projects_rls
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'projects';

  IF v_objects_rls IS DISTINCT FROM true OR v_media_rls IS DISTINCT FROM true OR v_projects_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Preflight failed: RLS must be enabled on storage.objects, public.media, and public.projects.';
  END IF;

  SELECT count(*) INTO v_unexpected_all
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND cmd = 'ALL'
    AND (qual IS NULL OR qual LIKE '%otzi-media%' OR qual NOT LIKE '%bucket_id%');

  IF v_unexpected_all > 0 THEN
    RAISE EXCEPTION 'Preflight failed: unexpected ALL policy detected on storage.objects.';
  END IF;
END $$;

-- 2. Ensure minimum required SELECT grant on public.media & public.projects for anon
--    (Production previously lacked table-level SELECT on public.media for anon;
--    strict RLS "Public can read published project media" restricts rows to published=true.)
GRANT SELECT ON public.projects TO anon;
GRANT SELECT ON public.media TO anon;

-- 3. Make 'otzi-media' bucket private
UPDATE storage.buckets
SET public = false
WHERE id = 'otzi-media';

-- 3. Drop legacy broad public read policy (if present) and replace scoped policy
DROP POLICY IF EXISTS "Allow public read access on otzi-media" ON storage.objects;
DROP POLICY IF EXISTS "Public can read published project media objects" ON storage.objects;

-- 4. Create provider-aware, namespace-scoped SELECT policy for published projects
CREATE POLICY "Public can read published project media objects"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'otzi-media'::text
    AND (
      EXISTS (
        SELECT 1
        FROM public.projects p
        WHERE p.published = true
          AND p.cover_storage_provider = 'supabase'
          AND p.cover_path = storage.objects.name
          AND storage.objects.name LIKE ('projects/' || p.id::text || '/%')
      )
      OR EXISTS (
        SELECT 1
        FROM public.media m
        JOIN public.projects p ON p.id = m.project_id
        WHERE p.published = true
          AND m.storage_provider = 'supabase'
          AND m.storage_path = storage.objects.name
          AND storage.objects.name LIKE ('projects/' || p.id::text || '/%')
      )
    )
  );

-- 5. Mandatory transactional assertions (roll back on any failure)
DO $$
DECLARE
  v_is_public boolean;
  v_select_policies integer;
  v_unexpected_select integer;
  v_staff_policies integer;
  v_all_policies integer;
BEGIN
  SELECT public INTO v_is_public FROM storage.buckets WHERE id = 'otzi-media';
  IF v_is_public IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Assertion failed: otzi-media bucket must have public = false.';
  END IF;

  SELECT count(*) INTO v_select_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND cmd = 'SELECT'
    AND policyname IN ('Staff can read OTZI media', 'Public can read published project media objects');
  IF v_select_policies <> 2 THEN
    RAISE EXCEPTION 'Assertion failed: expected 2 SELECT policies for otzi-media, found %.', v_select_policies;
  END IF;

  -- Verify no other SELECT or ALL policy on storage.objects targets otzi-media or lacks a bucket_id filter
  SELECT count(*) INTO v_unexpected_select
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND cmd IN ('SELECT', 'ALL')
    AND policyname NOT IN ('Staff can read OTZI media', 'Public can read published project media objects')
    AND (qual IS NULL OR qual LIKE '%otzi-media%' OR qual NOT LIKE '%bucket_id%');
  IF v_unexpected_select > 0 THEN
    RAISE EXCEPTION 'Assertion failed: found % unexpected SELECT/ALL policy(ies) on storage.objects.', v_unexpected_select;
  END IF;

  SELECT count(*) INTO v_staff_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname IN (
      'Staff can read OTZI media',
      'Staff can upload OTZI media',
      'Staff can update OTZI media',
      'Staff can delete OTZI media'
    );
  IF v_staff_policies <> 4 THEN
    RAISE EXCEPTION 'Assertion failed: expected 4 staff storage policies, found %.', v_staff_policies;
  END IF;

  SELECT count(*) INTO v_all_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND cmd = 'ALL';
  IF v_all_policies > 0 THEN
    RAISE EXCEPTION 'Assertion failed: unexpected ALL policy on storage.objects.';
  END IF;

  IF NOT has_table_privilege('anon', 'public.media', 'SELECT') THEN
    RAISE EXCEPTION 'Assertion failed: anon must have SELECT on public.media (protected by RLS).';
  END IF;
  IF has_table_privilege('anon', 'public.media', 'INSERT')
     OR has_table_privilege('anon', 'public.media', 'UPDATE')
     OR has_table_privilege('anon', 'public.media', 'DELETE') THEN
    RAISE EXCEPTION 'Assertion failed: anon must not have write privileges on public.media.';
  END IF;
END $$;

COMMIT;

-- Read-only post-migration verification queries
SELECT
  has_table_privilege('anon', 'public.projects', 'SELECT') AS anon_projects_select,
  has_table_privilege('anon', 'public.media', 'SELECT') AS anon_media_select,
  has_table_privilege('anon', 'public.media', 'INSERT') AS anon_media_insert;
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'otzi-media';

SELECT policyname, permissive, cmd, roles, qual
FROM pg_catalog.pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
ORDER BY cmd, policyname;
