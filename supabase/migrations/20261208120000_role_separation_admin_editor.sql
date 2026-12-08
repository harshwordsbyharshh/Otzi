-- ============================================================================
-- OTZI Security Hardening — Admin vs. Editor Role Separation (Step 9.5B)
-- Migration: 20261208120000_role_separation_admin_editor.sql
--
-- Purpose:
--   Enforce database-layer separation between 'admin' and 'editor' roles:
--     - Both ('admin', 'editor') retain project create/edit/publish, media
--       management, featured-reel RPCs, and lead view/status update.
--     - ONLY 'admin' can permanently delete projects (and cascade-delete
--       attached media rows) or permanently delete customer enquiries (leads).
--
-- Compatibility:
--   - Reconciled with production schema export and staging baseline.
--   - Confirmed 0 existing ALL policies on projects or leads; fails fast if
--     any unexpected ALL policy is detected instead of dropping it blindly.
--
-- Rollback Strategy:
--   Restore "Staff can delete projects" and "Allow staff delete on leads"
--   policies using public.is_staff() if staff-wide deletion is ever required.
-- ============================================================================

BEGIN;

-- 1. Preflight: Verify tables exist, RLS is enabled, and no unexpected ALL policies exist
DO $$
DECLARE
  v_projects_rls boolean;
  v_leads_rls boolean;
  v_all_policies integer;
BEGIN
  IF to_regclass('public.profiles') IS NULL
     OR to_regclass('public.projects') IS NULL
     OR to_regclass('public.leads') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required tables (profiles, projects, leads) must exist.';
  END IF;

  SELECT c.relrowsecurity INTO v_projects_rls
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'projects';

  SELECT c.relrowsecurity INTO v_leads_rls
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'leads';

  IF v_projects_rls IS DISTINCT FROM true OR v_leads_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Preflight failed: RLS must be enabled on both public.projects and public.leads.';
  END IF;

  SELECT count(*) INTO v_all_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public'
    AND tablename IN ('projects', 'leads')
    AND cmd = 'ALL';

  IF v_all_policies > 0 THEN
    RAISE EXCEPTION 'Preflight failed: unexpected ALL policy detected on projects or leads; replace explicitly before removing.';
  END IF;
END $$;

-- 2. Admin-only helper function (SECURITY DEFINER with hardened empty search_path)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'admin'::public.user_role
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- 3. Replace exact staff DELETE policies with admin-only DELETE policies
DROP POLICY IF EXISTS "Staff can delete projects" ON public.projects;
DROP POLICY IF EXISTS "Admin can delete projects" ON public.projects;
CREATE POLICY "Admin can delete projects"
  ON public.projects FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Allow staff delete on leads" ON public.leads;
DROP POLICY IF EXISTS "Admin can delete leads" ON public.leads;
CREATE POLICY "Admin can delete leads"
  ON public.leads FOR DELETE TO authenticated
  USING (public.is_admin());

-- 4. Mandatory transactional security assertions (roll back on any failure)
DO $$
DECLARE
  v_non_admin_delete integer;
  v_admin_delete_count integer;
  v_editor_projects_policies integer;
  v_editor_leads_policies integer;
  v_is_admin_ok boolean;
BEGIN
  -- Assert only the two expected admin-only DELETE policies exist
  SELECT count(*) INTO v_non_admin_delete
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public'
    AND tablename IN ('projects', 'leads')
    AND cmd IN ('DELETE', 'ALL')
    AND (
      policyname NOT IN ('Admin can delete projects', 'Admin can delete leads')
      OR qual NOT LIKE '%is_admin()%'
    );
  IF v_non_admin_delete > 0 THEN
    RAISE EXCEPTION 'Assertion failed: found % non-admin DELETE/ALL policy(ies) on projects or leads.', v_non_admin_delete;
  END IF;

  SELECT count(*) INTO v_admin_delete_count
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public'
    AND tablename IN ('projects', 'leads')
    AND cmd = 'DELETE'
    AND policyname IN ('Admin can delete projects', 'Admin can delete leads');
  IF v_admin_delete_count <> 2 THEN
    RAISE EXCEPTION 'Assertion failed: expected 2 admin-only DELETE policies, found %.', v_admin_delete_count;
  END IF;

  -- Assert editor-retained policies remain intact
  SELECT count(*) INTO v_editor_projects_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public' AND tablename = 'projects' AND cmd IN ('SELECT', 'INSERT', 'UPDATE');
  IF v_editor_projects_policies < 4 THEN
    RAISE EXCEPTION 'Assertion failed: expected SELECT/INSERT/UPDATE policies on projects, found %.', v_editor_projects_policies;
  END IF;

  SELECT count(*) INTO v_editor_leads_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public' AND tablename = 'leads' AND cmd IN ('SELECT', 'UPDATE');
  IF v_editor_leads_policies < 2 THEN
    RAISE EXCEPTION 'Assertion failed: expected staff SELECT/UPDATE policies on leads, found %.', v_editor_leads_policies;
  END IF;

  SELECT count(*) = 1 INTO v_is_admin_ok
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'is_admin'
    AND p.prosecdef = true
    AND p.proconfig IS NOT NULL
    AND pg_catalog.pg_get_userbyid(p.proowner) IN ('postgres', 'supabase_admin')
    AND NOT has_function_privilege('public', p.oid, 'EXECUTE')
    AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE');
  IF NOT v_is_admin_ok THEN
    RAISE EXCEPTION 'Assertion failed: public.is_admin() security configuration invalid.';
  END IF;
END $$;

COMMIT;

-- Read-only post-migration verification queries
SELECT
  p.proname,
  pg_catalog.pg_get_userbyid(p.proowner) AS owner,
  p.prosecdef AS security_definer,
  p.proconfig AS function_config,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'is_admin';

SELECT schemaname, tablename, policyname, permissive, cmd, roles, qual
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('projects', 'leads')
  AND cmd IN ('DELETE', 'ALL')
ORDER BY tablename, policyname;
