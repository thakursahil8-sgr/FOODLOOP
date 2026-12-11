-- ============================================================================
-- FoodLoop Corrected Migration 001: Hardened Core Schema & Integrity Triggers
-- Target: Supabase PostgreSQL
-- Note: Created separately in supabase/migrations_v2/ for comparison with v1.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at maintenance trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. profiles (linked 1:1 with Supabase auth.users)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (length(trim(full_name)) >= 2),
  email text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('restaurant', 'ngo', 'volunteer', 'admin')),
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. organizations (restaurants and NGOs owned by a matching-role profile)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) >= 2),
  organization_type text NOT NULL CHECK (organization_type IN ('restaurant', 'ngo')),
  address text NOT NULL CHECK (length(trim(address)) >= 3),
  latitude double precision CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude double precision CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  capacity_meals integer NOT NULL DEFAULT 0 CHECK (capacity_meals >= 0),
  accepted_food_categories text[] NOT NULL DEFAULT '{}'::text[],
  is_verified boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_organizations_updated_at ON public.organizations;
CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Enforce owner profile role <-> organization_type consistency
-- and prevent unauthorized changes to owner_id or organization_type.
CREATE OR REPLACE FUNCTION public.enforce_organization_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_role text;
  v_is_privileged boolean := (
    current_user IN ('postgres', 'supabase_admin')
    OR COALESCE((current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '') = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );
BEGIN
  IF TG_OP = 'UPDATE' AND NOT v_is_privileged THEN
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
      RAISE EXCEPTION 'Unauthorized: organization ownership cannot be transferred.';
    END IF;
    IF NEW.organization_type IS DISTINCT FROM OLD.organization_type THEN
      RAISE EXCEPTION 'Unauthorized: organization_type cannot be changed after creation.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.organization_type IS DISTINCT FROM OLD.organization_type THEN
    IF EXISTS (SELECT 1 FROM public.food_donations fd WHERE fd.restaurant_id = OLD.id)
       OR EXISTS (SELECT 1 FROM public.donation_matches dm WHERE dm.ngo_id = OLD.id) THEN
      RAISE EXCEPTION 'Cannot change organization_type while historical donations or matches exist.';
    END IF;
  END IF;

  SELECT role INTO v_owner_role
  FROM public.profiles
  WHERE id = NEW.owner_id;

  IF v_owner_role IS NULL THEN
    RAISE EXCEPTION 'Organization owner profile (%) does not exist.', NEW.owner_id;
  END IF;

  IF v_owner_role <> 'admin' AND v_owner_role <> NEW.organization_type THEN
    RAISE EXCEPTION 'Profile role (%) does not match organization_type (%).', v_owner_role, NEW.organization_type;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_organization_integrity ON public.organizations;
CREATE TRIGGER trg_enforce_organization_integrity
  BEFORE INSERT OR UPDATE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_organization_integrity();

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
  max_delivery_meals integer NOT NULL DEFAULT 25 CHECK (max_delivery_meals > 0),
  reliability_score numeric(4,2) NOT NULL DEFAULT 5.00 CHECK (
    reliability_score >= 0 AND reliability_score <= 5.00
  ),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_volunteers_updated_at ON public.volunteers;
CREATE TRIGGER trg_volunteers_updated_at
  BEFORE UPDATE ON public.volunteers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_volunteer_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
BEGIN
  SELECT role INTO v_role FROM public.profiles WHERE id = NEW.profile_id;
  IF v_role IS NULL OR v_role NOT IN ('volunteer', 'admin') THEN
    RAISE EXCEPTION 'Volunteer profile must have role volunteer or admin (found: %).', v_role;
  END IF;
  RETURN NEW;
END;
$$;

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
  food_name text NOT NULL CHECK (length(trim(food_name)) >= 2),
  category text NOT NULL CHECK (length(trim(category)) >= 2),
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
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_food_donations_deadline CHECK (pickup_deadline > prepared_at)
);

DROP TRIGGER IF EXISTS trg_food_donations_updated_at ON public.food_donations;
CREATE TRIGGER trg_food_donations_updated_at
  BEFORE UPDATE ON public.food_donations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Enforce food_donations.restaurant_id references an active restaurant organization
CREATE OR REPLACE FUNCTION public.enforce_donation_restaurant_org()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_type text;
BEGIN
  SELECT organization_type INTO v_org_type
  FROM public.organizations
  WHERE id = NEW.restaurant_id;

  IF v_org_type IS DISTINCT FROM 'restaurant' THEN
    RAISE EXCEPTION 'food_donations.restaurant_id must reference an organization with organization_type = restaurant.';
  END IF;

  RETURN NEW;
END;
$$;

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
  match_reason jsonb CHECK (match_reason IS NULL OR jsonb_typeof(match_reason) = 'object'),
  status text NOT NULL DEFAULT 'suggested' CHECK (
    status IN ('suggested', 'reserved', 'confirmed', 'declined', 'cancelled', 'completed')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_donation_matches_donation_ngo UNIQUE (donation_id, ngo_id)
);

DROP TRIGGER IF EXISTS trg_donation_matches_updated_at ON public.donation_matches;
CREATE TRIGGER trg_donation_matches_updated_at
  BEFORE UPDATE ON public.donation_matches
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Enforce donation_matches.ngo_id references an ngo organization
CREATE OR REPLACE FUNCTION public.enforce_match_ngo_org()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_type text;
BEGIN
  SELECT organization_type INTO v_org_type
  FROM public.organizations
  WHERE id = NEW.ngo_id;

  IF v_org_type IS DISTINCT FROM 'ngo' THEN
    RAISE EXCEPTION 'donation_matches.ngo_id must reference an organization with organization_type = ngo.';
  END IF;

  RETURN NEW;
END;
$$;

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
  match_id uuid NOT NULL UNIQUE REFERENCES public.donation_matches(id) ON DELETE RESTRICT,
  volunteer_id uuid REFERENCES public.volunteers(id) ON DELETE RESTRICT,
  pickup_time timestamptz,
  delivery_time timestamptz,
  status text NOT NULL DEFAULT 'assigned' CHECK (
    status IN ('assigned', 'en_route_pickup', 'picked_up', 'in_transit', 'delivered', 'cancelled')
  ),
  proof_image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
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
  title text NOT NULL CHECK (length(trim(title)) >= 1),
  message text NOT NULL CHECK (length(trim(message)) >= 1),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
