-- ============================================================================
-- FoodLoop v3 Migration 001: Hardened Schema & Relational Integrity
-- Target: Supabase PostgreSQL
-- NOTE: Preserved separately in supabase/migrations_v3/ without altering v1/v2.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Protected internal schema for trigger-only SECURITY DEFINER helpers.
-- Excluded from PostgREST exposed schemas (db_schemas) to prevent direct /rpc/* probing.
CREATE SCHEMA IF NOT EXISTS internal;
REVOKE ALL ON SCHEMA internal FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA internal TO authenticated, service_role;

-- Clean up any legacy public getters if re-running in a v3 staging environment
DROP FUNCTION IF EXISTS public.get_profile_role(uuid);
DROP FUNCTION IF EXISTS public.get_organization_type(uuid);

-- Shared updated_at maintenance trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================================
-- 1. profiles (linked 1:1 with Supabase auth.users; historical preservation)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  full_name text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(full_name)) >= 2),
  email text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('restaurant', 'ngo', 'volunteer', 'admin')),
  phone text,
  is_active boolean NOT NULL DEFAULT true,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_profiles_id_role UNIQUE (id, role)
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. organizations (restaurants and NGOs owned by matching-role profiles)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(name)) >= 2),
  organization_type text NOT NULL CHECK (organization_type IN ('restaurant', 'ngo')),
  address text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(address)) >= 3),
  latitude double precision CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude double precision CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  capacity_meals integer NOT NULL DEFAULT 0 CHECK (capacity_meals >= 0 AND capacity_meals <= 100000),
  accepted_food_categories text[] NOT NULL DEFAULT '{}'::text[],
  is_verified boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_organizations_id_type UNIQUE (id, organization_type),
  -- Composite FK structurally guarantees owner profile role matches organization_type
  CONSTRAINT fk_organizations_owner_role_match
    FOREIGN KEY (owner_id, organization_type)
    REFERENCES public.profiles (id, role)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT
);

DROP TRIGGER IF EXISTS trg_organizations_updated_at ON public.organizations;
CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. volunteers (courier profile & availability metadata)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.volunteers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE RESTRICT,
  latitude double precision CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude double precision CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  transport_type text NOT NULL CHECK (
    transport_type IN ('walking', 'bicycle', 'scooter', 'car', 'van', 'refrigerated_van')
  ),
  available boolean NOT NULL DEFAULT true,
  max_delivery_meals integer NOT NULL DEFAULT 25 CHECK (max_delivery_meals > 0 AND max_delivery_meals <= 1000),
  reliability_score numeric(4,2) NOT NULL DEFAULT 5.00 CHECK (
    reliability_score >= 0 AND reliability_score <= 5.00
  ),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

DROP TRIGGER IF EXISTS trg_volunteers_updated_at ON public.volunteers;
CREATE TRIGGER trg_volunteers_updated_at
  BEFORE UPDATE ON public.volunteers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Narrow boolean helper in internal schema (never returns raw roles; non-PostgREST)
CREATE OR REPLACE FUNCTION internal.is_volunteer_profile(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_profile_id
      AND p.role = 'volunteer'
      AND p.is_active = true
  );
$$;

ALTER FUNCTION internal.is_volunteer_profile(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION internal.is_volunteer_profile(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION internal.is_volunteer_profile(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enforce_volunteer_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, internal
AS $$
BEGIN
  IF NOT internal.is_volunteer_profile(NEW.profile_id) THEN
    RAISE EXCEPTION 'Volunteer profile (%) must be an active profile with role = volunteer.', NEW.profile_id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_volunteer_profile_role() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_enforce_volunteer_profile_role ON public.volunteers;
CREATE TRIGGER trg_enforce_volunteer_profile_role
  BEFORE INSERT OR UPDATE OF profile_id ON public.volunteers
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_volunteer_profile_role();

-- ============================================================================
-- 4. food_donations (surplus food batches logged strictly by restaurant orgs)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.food_donations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  food_name text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(food_name)) >= 2),
  category text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(category)) >= 2),
  description text,
  quantity_meals integer NOT NULL CHECK (quantity_meals > 0),
  image_url text,
  prepared_at timestamptz NOT NULL,
  pickup_deadline timestamptz NOT NULL,
  storage_method text NOT NULL CHECK (
    storage_method IN ('ambient', 'refrigerated', 'hot_held', 'frozen')
  ),
  donor_safety_confirmed boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'available' CHECK (
    status IN ('available', 'reserved', 'picked_up', 'in_transit', 'delivered', 'expired', 'cancelled')
  ),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_food_donations_deadline CHECK (pickup_deadline > prepared_at)
);

DROP TRIGGER IF EXISTS trg_food_donations_updated_at ON public.food_donations;
CREATE TRIGGER trg_food_donations_updated_at
  BEFORE UPDATE ON public.food_donations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION internal.is_restaurant_organization(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.id = p_org_id
      AND o.organization_type = 'restaurant'
  );
$$;

ALTER FUNCTION internal.is_restaurant_organization(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION internal.is_restaurant_organization(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION internal.is_restaurant_organization(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enforce_donation_restaurant_org()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, internal
AS $$
BEGIN
  IF NOT internal.is_restaurant_organization(NEW.restaurant_id) THEN
    RAISE EXCEPTION 'food_donations.restaurant_id (%) must reference a restaurant organization.', NEW.restaurant_id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_donation_restaurant_org() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_enforce_donation_restaurant_org ON public.food_donations;
CREATE TRIGGER trg_enforce_donation_restaurant_org
  BEFORE INSERT OR UPDATE OF restaurant_id ON public.food_donations
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_donation_restaurant_org();

-- ============================================================================
-- 5. donation_matches (candidate or reserved restaurant-to-NGO pairings)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.donation_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  donation_id uuid NOT NULL REFERENCES public.food_donations(id) ON DELETE RESTRICT,
  ngo_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  match_score numeric(5,2) CHECK (match_score IS NULL OR (match_score >= 0 AND match_score <= 100)),
  match_reason jsonb CHECK (match_reason IS NULL OR pg_catalog.jsonb_typeof(match_reason) = 'object'),
  status text NOT NULL DEFAULT 'suggested' CHECK (
    status IN ('suggested', 'reserved', 'confirmed', 'declined', 'cancelled', 'completed')
  ),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_donation_matches_donation_ngo UNIQUE (donation_id, ngo_id)
);

DROP TRIGGER IF EXISTS trg_donation_matches_updated_at ON public.donation_matches;
CREATE TRIGGER trg_donation_matches_updated_at
  BEFORE UPDATE ON public.donation_matches
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION internal.is_ngo_organization(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.id = p_org_id
      AND o.organization_type = 'ngo'
  );
$$;

ALTER FUNCTION internal.is_ngo_organization(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION internal.is_ngo_organization(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION internal.is_ngo_organization(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enforce_match_ngo_org()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, internal
AS $$
BEGIN
  IF NOT internal.is_ngo_organization(NEW.ngo_id) THEN
    RAISE EXCEPTION 'donation_matches.ngo_id (%) must reference an ngo organization.', NEW.ngo_id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_match_ngo_org() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_enforce_match_ngo_org ON public.donation_matches;
CREATE TRIGGER trg_enforce_match_ngo_org
  BEFORE INSERT OR UPDATE OF ngo_id ON public.donation_matches
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_match_ngo_org();

-- ============================================================================
-- 6. deliveries (volunteer execution for an accepted donation match)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.donation_matches(id) ON DELETE RESTRICT,
  volunteer_id uuid REFERENCES public.volunteers(id) ON DELETE RESTRICT,
  pickup_time timestamptz,
  delivery_time timestamptz,
  status text NOT NULL DEFAULT 'assigned' CHECK (
    status IN ('assigned', 'en_route_pickup', 'picked_up', 'in_transit', 'delivered', 'cancelled')
  ),
  proof_image_url text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_deliveries_times CHECK (
    delivery_time IS NULL OR pickup_time IS NULL OR delivery_time >= pickup_time
  )
);

DROP TRIGGER IF EXISTS trg_deliveries_updated_at ON public.deliveries;
CREATE TRIGGER trg_deliveries_updated_at
  BEFORE UPDATE ON public.deliveries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. notifications (in-app alerts per user)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(title)) >= 1),
  message text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(message)) >= 1),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
