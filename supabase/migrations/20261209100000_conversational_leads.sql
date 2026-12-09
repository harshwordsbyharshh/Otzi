-- ============================================================================
-- OTZI — Conversational Lead Generation & Private Realtime Broadcast (Phase 1)
-- Migration: 20261209100000_conversational_leads.sql
--
-- Purpose:
--   1. Extend public.leads backward-compatibly for the 4-step conversational
--      enquiry form while preserving all historical lead rows untouched.
--   2. Enforce strict, NULL-safe conditional database constraints for new
--      conversational submissions (submission_id, full_name, E.164 phone,
--      disciplines, industry, timeline, source_path, privacy metadata) while
--      allowing historical rows to retain NULLs and legacy disciplines.
--   3. Enable authorized staff-only Private Realtime Broadcast via
--      realtime.messages RLS (public.is_staff()) without adding public.leads
--      to supabase_realtime.
--
-- Compatibility:
--   - Preserves service_role-only INSERT, is_staff() SELECT/UPDATE, and
--     is_admin() DELETE on public.leads.
--   - Never rewrites or fabricates historical contact info or consent.
-- ============================================================================

BEGIN;

-- 1. Preflight checks: RLS enabled on public.leads & realtime.messages, row count capture
CREATE TEMP TABLE _preflight_leads_state (
  row_count integer NOT NULL
) ON COMMIT DROP;

DO $$
DECLARE
  v_leads_rls boolean;
  v_rt_rls boolean;
  v_row_count integer;
  v_unexpected_rt_policies integer;
BEGIN
  SELECT c.relrowsecurity
  INTO v_leads_rls
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'leads' AND c.relkind = 'r';

  IF v_leads_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Preflight failed: public.leads must exist with RLS enabled.';
  END IF;

  IF to_regclass('realtime.messages') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: realtime.messages table is required for private broadcast RLS.';
  END IF;

  SELECT c.relrowsecurity
  INTO v_rt_rls
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'realtime' AND c.relname = 'messages' AND c.relkind IN ('r', 'p');

  IF v_rt_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Preflight failed: RLS must be enabled on realtime.messages.';
  END IF;

  -- Ensure no existing broad permissive policy on realtime.messages exposes admin-leads
  SELECT count(*) INTO v_unexpected_rt_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'realtime'
    AND tablename = 'messages'
    AND policyname <> 'Staff can receive private admin-leads broadcasts'
    AND permissive = 'PERMISSIVE'
    AND cmd IN ('SELECT', 'INSERT', 'ALL')
    AND (qual IS NULL OR qual LIKE '%admin-leads%' OR qual NOT LIKE '%realtime.topic()%');

  IF v_unexpected_rt_policies > 0 THEN
    RAISE EXCEPTION 'Preflight failed: found % broad permissive policy(ies) on realtime.messages.', v_unexpected_rt_policies;
  END IF;

  SELECT count(*) INTO v_row_count FROM public.leads;
  INSERT INTO _preflight_leads_state (row_count) VALUES (v_row_count);
END $$;

-- 2. Allow optional email and optional project details for conversational leads
ALTER TABLE public.leads
  ALTER COLUMN email DROP NOT NULL,
  ALTER COLUMN details DROP NOT NULL;

-- 3. Add backward-compatible conversational lead columns (no fabricated defaults)
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS industry text,
  ADD COLUMN IF NOT EXISTS timeline text,
  ADD COLUMN IF NOT EXISTS source_path text,
  ADD COLUMN IF NOT EXISTS submission_id uuid,
  ADD COLUMN IF NOT EXISTS privacy_notice_version text,
  ADD COLUMN IF NOT EXISTS privacy_acknowledged_at timestamptz;

-- 4. Add/replace CHECK constraints (NULL-safe via COALESCE(..., false))
ALTER TABLE public.leads
  DROP CONSTRAINT IF EXISTS check_leads_industry,
  DROP CONSTRAINT IF EXISTS check_leads_timeline,
  DROP CONSTRAINT IF EXISTS check_leads_phone_format,
  DROP CONSTRAINT IF EXISTS check_leads_source_path,
  DROP CONSTRAINT IF EXISTS check_leads_contact_present,
  DROP CONSTRAINT IF EXISTS check_leads_no_empty_nullable_strings,
  DROP CONSTRAINT IF EXISTS check_leads_conversational_required;

ALTER TABLE public.leads
  ADD CONSTRAINT check_leads_industry CHECK (
    industry IS NULL
    OR industry IN (
      'Healthcare / Clinic / Hospital',
      'Real Estate',
      'Jewellery',
      'Retail & E-commerce',
      'Professional Services',
      'Other'
    )
  ),
  ADD CONSTRAINT check_leads_timeline CHECK (
    timeline IS NULL
    OR timeline IN (
      'As soon as possible',
      'Within 30 days',
      'Within 1–3 months',
      'Just exploring'
    )
  ),
  ADD CONSTRAINT check_leads_phone_format CHECK (
    phone IS NULL
    OR phone ~ '^\+[1-9][0-9]{6,14}$'
  ),
  ADD CONSTRAINT check_leads_source_path CHECK (
    source_path IS NULL
    OR COALESCE((
      left(source_path, 1) = '/'
      AND char_length(source_path) <= 255
      AND position('?' IN source_path) = 0
      AND position('#' IN source_path) = 0
    ), false)
  ),
  ADD CONSTRAINT check_leads_contact_present CHECK (
    email IS NOT NULL OR phone IS NOT NULL
  ),
  ADD CONSTRAINT check_leads_conversational_required CHECK (
    (
      submission_id IS NULL
      AND phone IS NULL
      AND industry IS NULL
      AND timeline IS NULL
      AND source_path IS NULL
      AND privacy_notice_version IS NULL
      AND privacy_acknowledged_at IS NULL
    )
    OR COALESCE((
      submission_id IS NOT NULL
      AND full_name IS NOT NULL AND btrim(full_name) <> '' AND char_length(full_name) <= 150
      AND phone IS NOT NULL AND phone ~ '^\+[1-9][0-9]{6,14}$'
      AND disciplines IS NOT NULL AND cardinality(disciplines) >= 1
      AND industry IS NOT NULL
      AND timeline IS NOT NULL
      AND source_path IS NOT NULL
      AND left(source_path, 1) = '/'
      AND char_length(source_path) <= 255
      AND position('?' IN source_path) = 0
      AND position('#' IN source_path) = 0
      AND privacy_notice_version IS NOT NULL AND btrim(privacy_notice_version) <> ''
      AND privacy_acknowledged_at IS NOT NULL
      AND (email IS NULL OR btrim(email) <> '')
      AND (organization IS NULL OR btrim(organization) <> '')
      AND (details IS NULL OR btrim(details) <> '')
    ), false)
  );

-- 5. Indexes for idempotency and status-filtered admin queries
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_submission_id_unique
  ON public.leads (submission_id)
  WHERE submission_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_status_created_at
  ON public.leads (status, created_at DESC);

-- 6. Private Realtime Broadcast authorization (SELECT-only for authenticated staff;
--    no INSERT policy for clients, so clients cannot spoof admin-leads broadcasts)
DROP POLICY IF EXISTS "Staff can receive private admin-leads broadcasts" ON realtime.messages;
CREATE POLICY "Staff can receive private admin-leads broadcasts"
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (
    realtime.topic() = 'admin-leads'
    AND realtime.messages.extension = 'broadcast'
    AND public.is_staff()
  );

-- 7. Mandatory transactional assertions (ACL inspection + policy & publication checks)
DO $$
DECLARE
  v_before integer;
  v_after integer;
  v_in_realtime boolean := false;
  v_rt_select_count integer;
  v_rt_insert_count integer;
  v_bad_table_insert integer;
  v_bad_col_insert integer;
BEGIN
  SELECT row_count INTO v_before FROM _preflight_leads_state;
  SELECT count(*) INTO v_after FROM public.leads;
  IF v_after <> v_before THEN
    RAISE EXCEPTION 'Assertion failed: public.leads row count changed (% -> %).', v_before, v_after;
  END IF;

  -- Direct PostgreSQL ACL inspection (grantee = 0 is PUBLIC) + role privilege checks
  SELECT count(*) INTO v_bad_table_insert
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, ARRAY[]::aclitem[])) AS acl
  WHERE n.nspname = 'public'
    AND c.relname = 'leads'
    AND acl.privilege_type = 'INSERT'
    AND (
      acl.grantee = 0
      OR pg_catalog.pg_get_userbyid(acl.grantee) IN ('anon', 'authenticated')
    );
  IF v_bad_table_insert > 0 THEN
    RAISE EXCEPTION 'Assertion failed: PUBLIC/anon/authenticated retains table INSERT ACL on public.leads.';
  END IF;

  SELECT count(*) INTO v_bad_col_insert
  FROM information_schema.column_privileges
  WHERE table_schema = 'public'
    AND table_name = 'leads'
    AND privilege_type = 'INSERT'
    AND grantee IN ('PUBLIC', 'anon', 'authenticated');
  IF v_bad_col_insert > 0 THEN
    RAISE EXCEPTION 'Assertion failed: PUBLIC/anon/authenticated retains column INSERT on public.leads.';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.leads', 'INSERT') THEN
    RAISE EXCEPTION 'Assertion failed: service_role lost INSERT on public.leads.';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication WHERE pubname = 'supabase_realtime') THEN
    SELECT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'leads'
    ) INTO v_in_realtime;
    IF v_in_realtime THEN
      RAISE EXCEPTION 'Assertion failed: public.leads must NOT be in supabase_realtime.';
    END IF;
  END IF;

  SELECT count(*) INTO v_rt_select_count
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'realtime'
    AND tablename = 'messages'
    AND policyname = 'Staff can receive private admin-leads broadcasts'
    AND cmd = 'SELECT';
  IF v_rt_select_count <> 1 THEN
    RAISE EXCEPTION 'Assertion failed: private broadcast SELECT policy missing on realtime.messages.';
  END IF;

  SELECT count(*) INTO v_rt_insert_count
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'realtime'
    AND tablename = 'messages'
    AND cmd IN ('INSERT', 'ALL')
    AND (qual LIKE '%admin-leads%' OR with_check LIKE '%admin-leads%' OR (qual IS NULL AND with_check IS NULL));
  IF v_rt_insert_count > 0 THEN
    RAISE EXCEPTION 'Assertion failed: unexpected client INSERT/ALL policy on realtime.messages for admin-leads.';
  END IF;
END $$;

COMMIT;
