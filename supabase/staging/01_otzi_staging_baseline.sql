-- ==============================================================================
-- ÖTZI — Reproducible Staging Baseline Schema (Step 9.3B Hardened)
-- TARGET PROJECT ONLY: tvfrwnwplifgwlysxkot (otzi-staging, Mumbai, Free)
-- DO NOT RUN AGAINST PRODUCTION (hlcwthrcglwzoeqjdctc).
--
-- Reconciled directly from production schema introspection (.env.schema-export.json)
-- and all four existing files in supabase/migrations/ without duplicate policies,
-- columns, functions, or Supabase system objects.
-- ==============================================================================

BEGIN;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 1. Custom Enums (public schema only)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'user_role'
  ) THEN
    CREATE TYPE public.user_role AS ENUM ('admin', 'editor');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'media_type'
  ) THEN
    CREATE TYPE public.media_type AS ENUM ('image', 'video');
  END IF;
END
$$;

-- ------------------------------------------------------------------------------
-- 2. Application Tables
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.user_role NOT NULL DEFAULT 'editor'::public.user_role,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  client text,
  year int4,
  discipline text,
  asset_type text,
  platform text,
  aspect_ratio text,
  description text,
  cover_path text,
  published boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_featured boolean NOT NULL DEFAULT false,
  featured_order int4,
  cover_storage_provider text NOT NULL DEFAULT 'supabase'::text,
  CONSTRAINT check_projects_cover_storage_provider
    CHECK (cover_storage_provider = ANY (ARRAY['supabase'::text, 'cloudinary'::text])),
  CONSTRAINT check_projects_featured_order_range
    CHECK (
      (is_featured = false AND featured_order IS NULL)
      OR (is_featured = true AND featured_order >= 1 AND featured_order <= 5)
    )
);

CREATE TABLE IF NOT EXISTS public.media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  type public.media_type NOT NULL,
  storage_path text NOT NULL,
  alt_text text,
  sort_order int4 NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  storage_provider text NOT NULL DEFAULT 'supabase'::text,
  file_size int8,
  CONSTRAINT check_media_storage_provider
    CHECK (storage_provider = ANY (ARRAY['supabase'::text, 'cloudinary'::text]))
);

CREATE TABLE IF NOT EXISTS public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  organization text,
  email text NOT NULL,
  disciplines text[] NOT NULL DEFAULT '{}'::text[],
  details text NOT NULL,
  status text NOT NULL DEFAULT 'new'::text CHECK (status = ANY (ARRAY['new'::text, 'contacted'::text, 'archived'::text])),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 3. Indexes
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS projects_published_idx ON public.projects USING btree (published);
CREATE INDEX IF NOT EXISTS projects_slug_idx ON public.projects USING btree (slug);
CREATE INDEX IF NOT EXISTS idx_projects_featured_lookup
  ON public.projects USING btree (is_featured, published, asset_type, featured_order);
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_featured_order
  ON public.projects USING btree (featured_order) WHERE (is_featured = true);
CREATE INDEX IF NOT EXISTS idx_projects_cover_storage_provider
  ON public.projects USING btree (cover_storage_provider);

CREATE INDEX IF NOT EXISTS media_project_idx ON public.media USING btree (project_id);
CREATE INDEX IF NOT EXISTS media_sort_order_idx ON public.media USING btree (project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_media_storage_provider ON public.media USING btree (storage_provider);
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_project_storage_path
  ON public.media USING btree (project_id, storage_path);

CREATE INDEX IF NOT EXISTS idx_leads_status ON public.leads USING btree (status);
CREATE INDEX IF NOT EXISTS idx_leads_created_at ON public.leads USING btree (created_at DESC);

-- ------------------------------------------------------------------------------
-- 4. Core Functions & Triggers
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('admin', 'editor')
  );
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  insert into public.profiles (id)
  values (new.id);
  return new;
end;
$function$;

DROP TRIGGER IF EXISTS profiles_updated_at ON public.profiles;
CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS projects_updated_at ON public.projects;
CREATE TRIGGER projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 5. Featured Reels Integrity & RPC Functions (from 20261018220000)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_featured_reels_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  IF NEW.is_featured = true THEN
    IF NEW.published IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Only published projects can be featured.';
    END IF;
    IF NEW.asset_type IS DISTINCT FROM 'REEL' THEN
      RAISE EXCEPTION 'Only REEL projects can be featured.';
    END IF;
    SELECT COUNT(*) INTO v_count
    FROM public.projects
    WHERE is_featured = true AND id IS DISTINCT FROM NEW.id;
    IF v_count >= 5 THEN
      RAISE EXCEPTION 'Maximum of 5 featured reels reached.';
    END IF;
    IF NEW.featured_order IS NULL OR NEW.featured_order < 1 OR NEW.featured_order > 5 THEN
      NEW.featured_order := LEAST(v_count + 1, 5);
    END IF;
  ELSE
    NEW.featured_order := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_featured_reels_integrity ON public.projects;
CREATE TRIGGER trg_enforce_featured_reels_integrity
  BEFORE INSERT OR UPDATE OF is_featured, featured_order, published, asset_type
  ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.enforce_featured_reels_integrity();

CREATE OR REPLACE FUNCTION public.recompact_featured_reels_after_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  WITH ranked AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY featured_order ASC NULLS LAST, updated_at DESC) AS new_pos
    FROM public.projects
    WHERE is_featured = true AND published = true AND asset_type = 'REEL'
  )
  UPDATE public.projects p
  SET featured_order = r.new_pos
  FROM ranked r
  WHERE p.id = r.id AND p.featured_order IS DISTINCT FROM r.new_pos;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_recompact_featured_reels ON public.projects;
CREATE TRIGGER trg_recompact_featured_reels
  AFTER DELETE OR UPDATE OF is_featured, published, asset_type
  ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.recompact_featured_reels_after_change();

CREATE OR REPLACE FUNCTION public.pin_featured_reel(p_project_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_published BOOLEAN;
  v_asset_type TEXT;
  v_already_featured BOOLEAN;
  v_existing_order INTEGER;
  v_count INTEGER;
  v_next_order INTEGER;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Insufficient permissions.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('otzi_featured_reels_lock'));

  SELECT published, asset_type, COALESCE(is_featured, false), featured_order
  INTO v_published, v_asset_type, v_already_featured, v_existing_order
  FROM public.projects WHERE id = p_project_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project not found.';
  END IF;
  IF v_already_featured THEN
    RETURN v_existing_order;
  END IF;
  IF v_published IS NOT TRUE THEN
    RAISE EXCEPTION 'Only published projects can be featured.';
  END IF;
  IF v_asset_type IS DISTINCT FROM 'REEL' THEN
    RAISE EXCEPTION 'Only REEL projects can be featured.';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.projects WHERE is_featured = true;
  IF v_count >= 5 THEN
    RAISE EXCEPTION 'Maximum of 5 featured reels reached.';
  END IF;

  v_next_order := v_count + 1;
  UPDATE public.projects
  SET is_featured = true, featured_order = v_next_order, updated_at = NOW()
  WHERE id = p_project_id;

  RETURN v_next_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.unpin_featured_reel(p_project_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Insufficient permissions.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('otzi_featured_reels_lock'));

  UPDATE public.projects
  SET is_featured = false, featured_order = NULL, updated_at = NOW()
  WHERE id = p_project_id;

  WITH ranked AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY featured_order ASC NULLS LAST, updated_at DESC) AS new_pos
    FROM public.projects
    WHERE is_featured = true AND published = true AND asset_type = 'REEL'
  )
  UPDATE public.projects p
  SET featured_order = r.new_pos
  FROM ranked r
  WHERE p.id = r.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reorder_featured_reels(p_project_ids UUID[])
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_len INTEGER;
  v_valid_count INTEGER;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Insufficient permissions.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('otzi_featured_reels_lock'));

  v_len := COALESCE(array_length(p_project_ids, 1), 0);
  IF v_len > 5 THEN
    RAISE EXCEPTION 'Maximum of 5 featured reels allowed.';
  END IF;

  IF v_len > 0 THEN
    SELECT COUNT(DISTINCT id) INTO v_valid_count
    FROM public.projects
    WHERE id = ANY(p_project_ids) AND published = true AND asset_type = 'REEL';
    IF v_valid_count <> v_len THEN
      RAISE EXCEPTION 'All featured items must be unique, published REEL projects.';
    END IF;
  END IF;

  UPDATE public.projects
  SET is_featured = false, featured_order = NULL
  WHERE is_featured = true;

  IF v_len > 0 THEN
    FOR i IN 1..v_len LOOP
      UPDATE public.projects
      SET is_featured = true, featured_order = i, updated_at = NOW()
      WHERE id = p_project_ids[i];
    END LOOP;
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. Explicit API & Function Grants (Least-Privilege + Revoke PUBLIC RPCs)
-- ------------------------------------------------------------------------------
GRANT SELECT ON public.projects TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO authenticated;
GRANT ALL ON public.projects TO service_role;

GRANT SELECT ON public.media TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.media TO authenticated;
GRANT ALL ON public.media TO service_role;

GRANT SELECT ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

-- SECURITY NOTE: Anonymous INSERT on public.leads matches production parity for staging testing,
-- and remains flagged separately for post-verification remediation (Step 10+).
GRANT INSERT ON public.leads TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leads TO authenticated;
GRANT ALL ON public.leads TO service_role;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enforce_featured_reels_integrity() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.recompact_featured_reels_after_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pin_featured_reel(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.unpin_featured_reel(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reorder_featured_reels(UUID[]) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pin_featured_reel(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.unpin_featured_reel(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reorder_featured_reels(UUID[]) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 7. Row Level Security (RLS) & Policies
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;

-- profiles
DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
CREATE POLICY "Users can read own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid());

-- projects
DROP POLICY IF EXISTS "Public can read published projects" ON public.projects;
CREATE POLICY "Public can read published projects"
  ON public.projects FOR SELECT TO anon, authenticated
  USING (published = true);

DROP POLICY IF EXISTS "Staff can read all projects" ON public.projects;
CREATE POLICY "Staff can read all projects"
  ON public.projects FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "Staff can create projects" ON public.projects;
CREATE POLICY "Staff can create projects"
  ON public.projects FOR INSERT TO authenticated
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Staff can update projects" ON public.projects;
CREATE POLICY "Staff can update projects"
  ON public.projects FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Staff can delete projects" ON public.projects;
CREATE POLICY "Staff can delete projects"
  ON public.projects FOR DELETE TO authenticated
  USING (public.is_staff());

-- media
DROP POLICY IF EXISTS "Public can read published project media" ON public.media;
CREATE POLICY "Public can read published project media"
  ON public.media FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = media.project_id AND projects.published = true
    )
  );

DROP POLICY IF EXISTS "Staff can read all media" ON public.media;
CREATE POLICY "Staff can read all media"
  ON public.media FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "Staff can create media" ON public.media;
CREATE POLICY "Staff can create media"
  ON public.media FOR INSERT TO authenticated
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Staff can update media" ON public.media;
CREATE POLICY "Staff can update media"
  ON public.media FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Staff can delete media" ON public.media;
CREATE POLICY "Staff can delete media"
  ON public.media FOR DELETE TO authenticated
  USING (public.is_staff());

-- leads
DROP POLICY IF EXISTS "Allow public insert on leads" ON public.leads;
CREATE POLICY "Allow public insert on leads"
  ON public.leads FOR INSERT TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow staff select on leads" ON public.leads;
CREATE POLICY "Allow staff select on leads"
  ON public.leads FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "Allow staff update on leads" ON public.leads;
CREATE POLICY "Allow staff update on leads"
  ON public.leads FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Allow staff delete on leads" ON public.leads;
CREATE POLICY "Allow staff delete on leads"
  ON public.leads FOR DELETE TO authenticated
  USING (public.is_staff());

-- ------------------------------------------------------------------------------
-- 8. Storage Bucket ('otzi-media') & Staff Storage Policies
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('otzi-media', 'otzi-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Staff can read OTZI media" ON storage.objects;
CREATE POLICY "Staff can read OTZI media"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'otzi-media'::text AND public.is_staff());

DROP POLICY IF EXISTS "Staff can upload OTZI media" ON storage.objects;
CREATE POLICY "Staff can upload OTZI media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'otzi-media'::text AND public.is_staff());

DROP POLICY IF EXISTS "Staff can update OTZI media" ON storage.objects;
CREATE POLICY "Staff can update OTZI media"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'otzi-media'::text AND public.is_staff())
  WITH CHECK (bucket_id = 'otzi-media'::text AND public.is_staff());

DROP POLICY IF EXISTS "Staff can delete OTZI media" ON storage.objects;
CREATE POLICY "Staff can delete OTZI media"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'otzi-media'::text AND public.is_staff());

COMMIT;
