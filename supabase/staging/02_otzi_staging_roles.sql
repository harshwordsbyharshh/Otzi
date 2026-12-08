-- ============================================================================
-- OTZI Staging — Step 9.4 Test Account Role Assignment
-- Target project: otzi-staging (tvfrwnwplifgwlysxkot) ONLY
--
-- Prerequisites:
--   1. Public email signups remain DISABLED in Authentication settings.
--   2. Manually create these 3 users in Supabase Dashboard -> Authentication -> Users
--      with "Auto Confirm User" enabled and strong unique passwords:
--        - admin@otzi-staging.example
--        - editor@otzi-staging.example
--        - nonstaff@otzi-staging.example
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_admin_id uuid;
  v_editor_id uuid;
  v_nonstaff_id uuid;
BEGIN
  SELECT id INTO v_admin_id FROM auth.users WHERE email = 'admin@otzi-staging.example';
  SELECT id INTO v_editor_id FROM auth.users WHERE email = 'editor@otzi-staging.example';
  SELECT id INTO v_nonstaff_id FROM auth.users WHERE email = 'nonstaff@otzi-staging.example';

  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'Missing auth.users row for admin@otzi-staging.example';
  END IF;
  IF v_editor_id IS NULL THEN
    RAISE EXCEPTION 'Missing auth.users row for editor@otzi-staging.example';
  END IF;
  IF v_nonstaff_id IS NULL THEN
    RAISE EXCEPTION 'Missing auth.users row for nonstaff@otzi-staging.example';
  END IF;

  INSERT INTO public.profiles (id, role)
  VALUES (v_admin_id, 'admin'::public.user_role)
  ON CONFLICT (id) DO UPDATE SET role = 'admin'::public.user_role;

  INSERT INTO public.profiles (id, role)
  VALUES (v_editor_id, 'editor'::public.user_role)
  ON CONFLICT (id) DO UPDATE SET role = 'editor'::public.user_role;

  -- Non-staff test account: remove profile row so public.is_staff() returns false
  -- without adding a non-production enum value to public.user_role.
  DELETE FROM public.profiles WHERE id = v_nonstaff_id;
END $$;

COMMIT;

-- Read-only verification of role assignments (no passwords or secrets)
SELECT
  u.email,
  p.role::text AS profile_role,
  u.email_confirmed_at IS NOT NULL AS email_confirmed
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE u.email IN (
  'admin@otzi-staging.example',
  'editor@otzi-staging.example',
  'nonstaff@otzi-staging.example'
)
ORDER BY u.email;
