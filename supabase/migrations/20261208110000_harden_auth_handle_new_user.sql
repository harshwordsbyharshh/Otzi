-- ============================================================================
-- OTZI Security Hardening — Authentication & Staff Provisioning (Step 9.5B)
-- Migration: 20261208110000_harden_auth_handle_new_user.sql
--
-- Purpose:
--   Eliminate automatic 'editor' staff role assignment in handle_new_user().
--   Newly created auth.users rows receive NO public.profiles row and NO staff
--   privileges by default. Preserves all existing admin and editor profiles.
--
-- Compatibility:
--   - Reconciled with production schema export and staging baseline.
--   - Anonymous public policies do NOT depend on public.is_staff().
--   - Does NOT trust user-editable auth.users metadata for role assignment.
--
-- Rollback Strategy:
--   Provision any missing legitimate staff account explicitly via:
--     INSERT INTO public.profiles (id, role) VALUES ('<user-uuid>', 'editor');
--   Do not restore automatic staff assignment on signup.
-- ============================================================================

BEGIN;

-- 1. Preflight: Verify public.profiles, existing staff count, and trigger binding
CREATE TEMP TABLE _preflight_staff_counts (
  admin_count integer NOT NULL,
  editor_count integer NOT NULL
) ON COMMIT DROP;

DO $$
DECLARE
  v_admin_count integer;
  v_editor_count integer;
  v_trigger_bound boolean;
BEGIN
  IF to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: public.profiles table does not exist.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger t
    JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
    JOIN pg_catalog.pg_namespace pn ON pn.oid = p.pronamespace
    WHERE n.nspname = 'auth'
      AND c.relname = 'users'
      AND t.tgname = 'on_auth_user_created'
      AND NOT t.tgisinternal
      AND pn.nspname = 'public'
      AND p.proname = 'handle_new_user'
  ) INTO v_trigger_bound;

  IF NOT v_trigger_bound THEN
    RAISE EXCEPTION 'Preflight failed: trigger on_auth_user_created on auth.users -> public.handle_new_user() not found.';
  END IF;

  SELECT
    count(*) FILTER (WHERE role = 'admin'::public.user_role),
    count(*) FILTER (WHERE role = 'editor'::public.user_role)
  INTO v_admin_count, v_editor_count
  FROM public.profiles;

  INSERT INTO _preflight_staff_counts (admin_count, editor_count)
  VALUES (v_admin_count, v_editor_count);
END $$;

-- 2. Replace handle_new_user() with hardened no-op (no automatic staff row)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Intentionally no-op: staff privileges must be provisioned explicitly
  -- in public.profiles. Never read raw_user_meta_data for role assignment.
  RETURN NEW;
END;
$$;

-- 3. Harden is_staff() search_path with fully qualified references
CREATE OR REPLACE FUNCTION public.is_staff()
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
      AND p.role IN ('admin'::public.user_role, 'editor'::public.user_role)
  );
$$;

-- 4. Lock down function execution privileges
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated, service_role;

-- 5. Mandatory transactional assertions (roll back on any failure)
DO $$
DECLARE
  v_before record;
  v_after_admin integer;
  v_after_editor integer;
  v_secdef_ok boolean;
BEGIN
  SELECT admin_count, editor_count INTO v_before FROM _preflight_staff_counts;

  SELECT
    count(*) FILTER (WHERE role = 'admin'::public.user_role),
    count(*) FILTER (WHERE role = 'editor'::public.user_role)
  INTO v_after_admin, v_after_editor
  FROM public.profiles;

  IF v_after_admin <> v_before.admin_count OR v_after_editor <> v_before.editor_count THEN
    RAISE EXCEPTION 'Assertion failed: staff profile counts changed unexpectedly.';
  END IF;

  IF has_function_privilege('public', 'public.handle_new_user()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Assertion failed: handle_new_user() remains directly executable.';
  END IF;

  IF has_function_privilege('public', 'public.is_staff()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.is_staff()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Assertion failed: is_staff() remains executable by PUBLIC or anon.';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.is_staff()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Assertion failed: authenticated lost EXECUTE on is_staff().';
  END IF;

  SELECT count(*) = 2 INTO v_secdef_ok
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname IN ('handle_new_user', 'is_staff')
    AND p.prosecdef = true
    AND p.proconfig IS NOT NULL
    AND pg_catalog.pg_get_userbyid(p.proowner) IN ('postgres', 'supabase_admin');

  IF NOT v_secdef_ok THEN
    RAISE EXCEPTION 'Assertion failed: SECURITY DEFINER, search_path, or trusted owner missing.';
  END IF;
END $$;

COMMIT;

-- Read-only post-migration verification queries
SELECT
  p.role::text AS role,
  count(*) AS profile_count
FROM public.profiles p
GROUP BY p.role
ORDER BY p.role;

SELECT
  p.proname,
  pg_catalog.pg_get_userbyid(p.proowner) AS owner,
  p.prosecdef AS security_definer,
  p.proconfig AS function_config,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('handle_new_user', 'is_staff')
ORDER BY p.proname;
