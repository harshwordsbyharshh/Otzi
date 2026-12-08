-- ============================================================================
-- OTZI Security Hardening — Lead Submission Persistence (Step 9.5B)
-- Migration: 20261208100000_harden_leads_insert.sql
--
-- Purpose:
--   Remove direct anonymous and non-staff authenticated INSERT access on
--   public.leads (table-level, column-level, and RLS policy) so all public
--   contact submissions pass exclusively through the Next.js server action
--   using the server-only service_role client.
--
-- Compatibility:
--   - Reconciled with production schema export and staging baseline.
--   - Preserves legitimate staff SELECT, UPDATE, and DELETE policies on leads.
--   - Prerequisite: SUPABASE_SERVICE_ROLE_KEY must be configured in server env
--     BEFORE applying this migration so /contact continues to work.
--
-- Rollback Strategy:
--   Do NOT reopen anonymous INSERT on public.leads as a normal rollback.
--   If /contact submissions fail after applying this migration, verify that
--   SUPABASE_SERVICE_ROLE_KEY is set on the server runtime and restart/redeploy.
-- ============================================================================

BEGIN;

-- 1. Preflight: Ensure public.leads exists and has RLS enabled
DO $$
DECLARE
  v_rls_enabled boolean;
BEGIN
  SELECT c.relrowsecurity
  INTO v_rls_enabled
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'leads' AND c.relkind = 'r';

  IF v_rls_enabled IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Preflight failed: public.leads must exist with RLS enabled.';
  END IF;
END $$;

-- 2. Revoke table-level INSERT privileges from PUBLIC, anon, and authenticated
REVOKE INSERT ON public.leads FROM PUBLIC, anon, authenticated;

-- 3. Revoke any explicit column-level INSERT privileges on public.leads
DO $$
DECLARE
  col_grant record;
BEGIN
  FOR col_grant IN
    SELECT DISTINCT grantee, column_name
    FROM information_schema.column_privileges
    WHERE table_schema = 'public'
      AND table_name = 'leads'
      AND privilege_type = 'INSERT'
      AND grantee IN ('PUBLIC', 'anon', 'authenticated')
  LOOP
    EXECUTE format(
      'REVOKE INSERT (%I) ON public.leads FROM %s',
      col_grant.column_name,
      CASE WHEN col_grant.grantee = 'PUBLIC' THEN 'PUBLIC' ELSE quote_ident(col_grant.grantee) END
    );
  END LOOP;
END $$;

-- 4. Drop the permissive public insert RLS policy
DROP POLICY IF EXISTS "Allow public insert on leads" ON public.leads;

-- 5. Ensure server-only service_role retains INSERT access
GRANT INSERT ON public.leads TO service_role;

-- 6. Mandatory transactional security assertions (roll back on any failure)
DO $$
DECLARE
  v_col_grants integer;
  v_insert_policies integer;
  v_staff_policies integer;
  v_rpc_inserts integer;
BEGIN
  IF has_table_privilege('public', 'public.leads', 'INSERT') THEN
    RAISE EXCEPTION 'Assertion failed: PUBLIC still has INSERT on public.leads.';
  END IF;
  IF has_table_privilege('anon', 'public.leads', 'INSERT') THEN
    RAISE EXCEPTION 'Assertion failed: anon still has INSERT on public.leads.';
  END IF;
  IF has_table_privilege('authenticated', 'public.leads', 'INSERT') THEN
    RAISE EXCEPTION 'Assertion failed: authenticated still has INSERT on public.leads.';
  END IF;
  IF has_any_column_privilege('anon', 'public.leads', 'INSERT') THEN
    RAISE EXCEPTION 'Assertion failed: anon retains column-level INSERT on public.leads.';
  END IF;
  IF has_any_column_privilege('authenticated', 'public.leads', 'INSERT') THEN
    RAISE EXCEPTION 'Assertion failed: authenticated retains column-level INSERT on public.leads.';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.leads', 'INSERT') THEN
    RAISE EXCEPTION 'Assertion failed: service_role lost INSERT on public.leads.';
  END IF;

  SELECT count(*) INTO v_col_grants
  FROM information_schema.column_privileges
  WHERE table_schema = 'public'
    AND table_name = 'leads'
    AND privilege_type = 'INSERT'
    AND grantee IN ('PUBLIC', 'anon', 'authenticated');
  IF v_col_grants > 0 THEN
    RAISE EXCEPTION 'Assertion failed: % column-level INSERT grant(s) remain on public.leads.', v_col_grants;
  END IF;

  SELECT count(*) INTO v_insert_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public' AND tablename = 'leads' AND cmd IN ('INSERT', 'ALL');
  IF v_insert_policies > 0 THEN
    RAISE EXCEPTION 'Assertion failed: % INSERT/ALL policy(ies) remain on public.leads.', v_insert_policies;
  END IF;

  SELECT count(*) INTO v_staff_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public' AND tablename = 'leads' AND cmd IN ('SELECT', 'UPDATE', 'DELETE');
  IF v_staff_policies < 3 THEN
    RAISE EXCEPTION 'Assertion failed: expected staff SELECT/UPDATE/DELETE policies on public.leads, found %.', v_staff_policies;
  END IF;

  -- Supplementary heuristic scan (not definitive proof that alternate RPCs cannot exist)
  SELECT count(*) INTO v_rpc_inserts
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosrc ~* 'insert\s+into\s+(public\.)?leads';
  IF v_rpc_inserts > 0 THEN
    RAISE EXCEPTION 'Assertion failed: heuristic scan found % function(s) inserting into public.leads.', v_rpc_inserts;
  END IF;
END $$;

COMMIT;

-- Read-only post-migration verification queries
SELECT
  has_table_privilege('public', 'public.leads', 'INSERT') AS public_can_insert,
  has_table_privilege('anon', 'public.leads', 'INSERT') AS anon_can_insert,
  has_table_privilege('authenticated', 'public.leads', 'INSERT') AS authenticated_can_insert,
  has_any_column_privilege('anon', 'public.leads', 'INSERT') AS anon_any_col_insert,
  has_any_column_privilege('authenticated', 'public.leads', 'INSERT') AS auth_any_col_insert,
  has_table_privilege('service_role', 'public.leads', 'INSERT') AS service_role_can_insert,
  (
    SELECT count(*)
    FROM information_schema.column_privileges
    WHERE table_schema = 'public'
      AND table_name = 'leads'
      AND privilege_type = 'INSERT'
      AND grantee IN ('PUBLIC', 'anon', 'authenticated')
  ) AS column_level_insert_grants;

SELECT schemaname, tablename, policyname, cmd, roles
FROM pg_catalog.pg_policies
WHERE schemaname = 'public' AND tablename = 'leads'
ORDER BY cmd, policyname;
