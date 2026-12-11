-- ============================================================================
-- FoodLoop Phase 2 Migration 001: Initial Core Schema
-- Target: Supabase PostgreSQL
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. profiles (linked 1:1 with Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('restaurant', 'ngo', 'volunteer', 'admin')),
  phone text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. organizations (restaurants and NGOs owned by a profile)
CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  organization_type text NOT NULL CHECK (organization_type IN ('restaurant', 'ngo')),
  address text NOT NULL,
  latitude double precision CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude double precision CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  capacity_meals integer NOT NULL DEFAULT 0 CHECK (capacity_meals >= 0),
  accepted_food_categories text[] NOT NULL DEFAULT '{}'::text[],
  is_verified boolean NOT NULL DEFAULT false
);

-- 3. volunteers (courier profile & availability metadata)
CREATE TABLE IF NOT EXISTS public.volunteers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  latitude double precision CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude double precision CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  transport_type text NOT NULL CHECK (
    transport_type IN ('walking', 'bicycle', 'scooter', 'car', 'van', 'refrigerated_van')
  ),
  available boolean NOT NULL DEFAULT true,
  max_delivery_meals integer NOT NULL DEFAULT 25 CHECK (max_delivery_meals > 0),
  reliability_score numeric(4,2) NOT NULL DEFAULT 5.00 CHECK (
    reliability_score >= 0 AND reliability_score <= 5.00
  )
);

-- 4. food_donations (surplus food batches logged by partner restaurants)
CREATE TABLE IF NOT EXISTS public.food_donations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  food_name text NOT NULL,
  category text NOT NULL,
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
  CONSTRAINT chk_food_donations_deadline CHECK (pickup_deadline > prepared_at)
);

-- 5. donation_matches (candidate or reserved restaurant-to-NGO pairings)
CREATE TABLE IF NOT EXISTS public.donation_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  donation_id uuid NOT NULL REFERENCES public.food_donations(id) ON DELETE CASCADE,
  ngo_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  match_score numeric(5,2) CHECK (match_score IS NULL OR (match_score >= 0 AND match_score <= 100)),
  match_reason text,
  status text NOT NULL DEFAULT 'suggested' CHECK (
    status IN ('suggested', 'reserved', 'confirmed', 'declined', 'cancelled', 'completed')
  ),
  CONSTRAINT uq_donation_matches_donation_ngo UNIQUE (donation_id, ngo_id)
);

-- 6. deliveries (volunteer execution for an accepted donation match)
CREATE TABLE IF NOT EXISTS public.deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL UNIQUE REFERENCES public.donation_matches(id) ON DELETE CASCADE,
  volunteer_id uuid REFERENCES public.volunteers(id) ON DELETE SET NULL,
  pickup_time timestamptz,
  delivery_time timestamptz,
  status text NOT NULL DEFAULT 'assigned' CHECK (
    status IN ('assigned', 'en_route_pickup', 'picked_up', 'in_transit', 'delivered', 'cancelled')
  ),
  proof_image_url text,
  CONSTRAINT chk_deliveries_times CHECK (
    delivery_time IS NULL OR pickup_time IS NULL OR delivery_time >= pickup_time
  )
);

-- 7. notifications (in-app alerts per user)
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
