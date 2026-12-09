-- ============================================================================
-- OTZI — Least-Privilege Cleanup on public.leads
-- Migration: 20261209110000_revoke_excess_leads_privileges.sql
--
-- Purpose:
--   Revoke unnecessary TRUNCATE, REFERENCES, and TRIGGER privileges on
--   public.leads from PUBLIC, anon, and authenticated.
--   (PostgreSQL RLS does NOT protect TRUNCATE, so revoking TRUNCATE at the
--   privilege layer is mandatory.)
--   Preserves authenticated SELECT/UPDATE/DELETE (RLS-enforced) and
--   service_role-only INSERT.
-- ============================================================================

BEGIN;

REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.leads FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_excess_acl integer;
  v_excess_col integer;
BEGIN
  -- 1. Direct table ACL check (grantee = 0 is PostgreSQL PUBLIC pseudo-role)
  v_excess_acl := (
    SELECT count(*)
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, ARRAY[]::aclitem[])) AS acl
    WHERE n.nspname = 'public'
      AND c.relname = 'leads'
      AND acl.privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER', 'INSERT')
      AND (
        acl.grantee = 0
        OR pg_catalog.pg_get_userbyid(acl.grantee) IN ('anon', 'authenticated')
      )
  );

  IF v_excess_acl > 0 THEN
    RAISE EXCEPTION 'Assertion failed: excess table ACL privileges remain on public.leads (%).', v_excess_acl;
  END IF;

  -- 2. Effective/inherited table privileges for PUBLIC, anon, and authenticated
  IF has_table_privilege('public', 'public.leads', 'TRUNCATE')
     OR has_table_privilege('anon', 'public.leads', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.leads', 'TRUNCATE')
     OR has_table_privilege('public', 'public.leads', 'REFERENCES')
     OR has_table_privilege('anon', 'public.leads', 'REFERENCES')
     OR has_table_privilege('authenticated', 'public.leads', 'REFERENCES')
     OR has_table_privilege('public', 'public.leads', 'TRIGGER')
     OR has_table_privilege('anon', 'public.leads', 'TRIGGER')
     OR has_table_privilege('authenticated', 'public.leads', 'TRIGGER')
     OR has_table_privilege('public', 'public.leads', 'INSERT')
     OR has_table_privilege('anon', 'public.leads', 'INSERT')
     OR has_table_privilege('authenticated', 'public.leads', 'INSERT') THEN
    RAISE EXCEPTION 'Assertion failed: effective/inherited TRUNCATE/REFERENCES/TRIGGER/INSERT privilege remains.';
  END IF;

  -- 3. Effective column-level INSERT and REFERENCES privileges
  IF has_any_column_privilege('public', 'public.leads', 'INSERT')
     OR has_any_column_privilege('anon', 'public.leads', 'INSERT')
     OR has_any_column_privilege('authenticated', 'public.leads', 'INSERT')
     OR has_any_column_privilege('public', 'public.leads', 'REFERENCES')
     OR has_any_column_privilege('anon', 'public.leads', 'REFERENCES')
     OR has_any_column_privilege('authenticated', 'public.leads', 'REFERENCES') THEN
    RAISE EXCEPTION 'Assertion failed: effective column-level INSERT or REFERENCES privilege remains.';
  END IF;

  v_excess_col := (
    SELECT count(*)
    FROM information_schema.column_privileges
    WHERE table_schema = 'public'
      AND table_name = 'leads'
      AND privilege_type IN ('INSERT', 'REFERENCES')
      AND grantee IN ('PUBLIC', 'anon', 'authenticated')
  );

  IF v_excess_col > 0 THEN
    RAISE EXCEPTION 'Assertion failed: column-level INSERT/REFERENCES grants remain (%).', v_excess_col;
  END IF;

  -- 4. Preserve required authenticated & service_role permissions
  IF NOT has_table_privilege('authenticated', 'public.leads', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.leads', 'UPDATE')
     OR NOT has_table_privilege('authenticated', 'public.leads', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.leads', 'INSERT') THEN
    RAISE EXCEPTION 'Assertion failed: required authenticated or service_role privileges missing.';
  END IF;
END $$;

COMMIT;

-- Read-only post-migration verification
SELECT
  grantee,
  privilege_type
FROM information_schema.table_privileges
WHERE table_schema = 'public'
  AND table_name = 'leads'
ORDER BY grantee, privilege_type;

SELECT
  has_table_privilege('public', 'public.leads', 'TRUNCATE') AS public_truncate,
  has_table_privilege('anon', 'public.leads', 'TRUNCATE') AS anon_truncate,
  has_table_privilege('authenticated', 'public.leads', 'TRUNCATE') AS auth_truncate,
  has_table_privilege('anon', 'public.leads', 'REFERENCES') AS anon_references,
  has_table_privilege('authenticated', 'public.leads', 'REFERENCES') AS auth_references,
  has_table_privilege('anon', 'public.leads', 'TRIGGER') AS anon_trigger,
  has_table_privilege('authenticated', 'public.leads', 'TRIGGER') AS auth_trigger,
  has_any_column_privilege('anon', 'public.leads', 'INSERT') AS anon_col_insert,
  has_any_column_privilege('authenticated', 'public.leads', 'INSERT') AS auth_col_insert,
  has_any_column_privilege('anon', 'public.leads', 'REFERENCES') AS anon_col_refs,
  has_any_column_privilege('authenticated', 'public.leads', 'REFERENCES') AS auth_col_refs,
  has_table_privilege('authenticated', 'public.leads', 'SELECT') AS auth_select,
  has_table_privilege('authenticated', 'public.leads', 'UPDATE') AS auth_update,
  has_table_privilege('authenticated', 'public.leads', 'DELETE') AS auth_delete,
  has_table_privilege('service_role', 'public.leads', 'INSERT') AS service_insert;
