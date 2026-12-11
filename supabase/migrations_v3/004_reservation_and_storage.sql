-- ============================================================================
-- FoodLoop v3 Migration 004: Canonical-Lock RPCs & Hardened Private Storage
-- ============================================================================

-- Clean up legacy public storage helpers if upgrading within v3 staging
DROP FUNCTION IF EXISTS public.try_parse_uuid(text);
DROP FUNCTION IF EXISTS public.is_valid_image_filename(text, integer);
DROP FUNCTION IF EXISTS public.can_upload_donation_image(text);
DROP FUNCTION IF EXISTS public.can_view_donation_image(text);
DROP FUNCTION IF EXISTS public.can_modify_donation_image(text);
DROP FUNCTION IF EXISTS public.can_upload_delivery_proof(text);
DROP FUNCTION IF EXISTS public.can_view_delivery_proof(text);
DROP FUNCTION IF EXISTS public.can_delete_delivery_proof(text);

-- ============================================================================
-- 1. Atomic Single-NGO Reservation RPC
-- Canonical Lock Order: food_donations -> organizations -> donation_matches
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reserve_food_donation(
  p_donation_id uuid,
  p_ngo_id uuid
)
RETURNS public.donation_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_profile public.profiles%ROWTYPE;
  v_ngo_record public.organizations%ROWTYPE;
  v_ngo_owner_active boolean;
  v_donation_record public.food_donations%ROWTYPE;
  v_restaurant_record public.organizations%ROWTYPE;
  v_rest_owner_active boolean;
  v_existing_match public.donation_matches%ROWTYPE;
  v_match_record public.donation_matches%ROWTYPE;
  v_active_reserved_meals integer := 0;
  v_available_capacity integer := 0;
BEGIN
  -- 1. Verify authenticated, active caller profile (never trust client-supplied role/owner)
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to reserve food donations.';
  END IF;

  SELECT * INTO v_caller_profile
  FROM public.profiles
  WHERE id = v_caller_id;

  IF NOT FOUND OR v_caller_profile.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Caller profile not found or inactive.';
  END IF;

  IF v_caller_profile.role NOT IN ('ngo', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: caller profile role must be ngo or admin.';
  END IF;

  -- 2. Canonical lock order: food_donations -> organizations -> donation_matches
  SELECT * INTO v_donation_record
  FROM public.food_donations
  WHERE id = p_donation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Food donation not found.';
  END IF;

  SELECT * INTO v_ngo_record
  FROM public.organizations
  WHERE id = p_ngo_id
    AND organization_type = 'ngo'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target NGO organization not found.';
  END IF;

  SELECT p.is_active INTO v_ngo_owner_active
  FROM public.profiles p
  WHERE p.id = v_ngo_record.owner_id;

  IF v_caller_profile.role <> 'admin' AND v_ngo_record.owner_id <> v_caller_id THEN
    RAISE EXCEPTION 'Unauthorized: caller does not own the target NGO organization.';
  END IF;

  IF v_ngo_record.is_verified IS NOT TRUE
     OR v_ngo_record.is_active IS NOT TRUE
     OR v_ngo_owner_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Only verified, active NGOs with active owner accounts may reserve food donations.';
  END IF;

  -- Lock candidate matches for this donation and active reservations for this NGO
  PERFORM 1
  FROM public.donation_matches
  WHERE donation_id = p_donation_id
  FOR UPDATE;

  PERFORM 1
  FROM public.donation_matches
  WHERE ngo_id = p_ngo_id
    AND status IN ('reserved', 'confirmed')
  FOR UPDATE;

  -- 3. Verify donor restaurant and its owner profile are verified & active
  SELECT * INTO v_restaurant_record
  FROM public.organizations
  WHERE id = v_donation_record.restaurant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Donor restaurant organization not found.';
  END IF;

  SELECT p.is_active INTO v_rest_owner_active
  FROM public.profiles p
  WHERE p.id = v_restaurant_record.owner_id;

  IF v_restaurant_record.organization_type <> 'restaurant'
     OR v_restaurant_record.is_verified IS NOT TRUE
     OR v_restaurant_record.is_active IS NOT TRUE
     OR v_rest_owner_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Donor restaurant or its owner account is not verified and active.';
  END IF;

  -- 4. Validate donation availability, safety confirmation & deadline
  IF v_donation_record.status <> 'available' THEN
    RAISE EXCEPTION 'Food donation is no longer available (status: %).', v_donation_record.status;
  END IF;

  IF v_donation_record.donor_safety_confirmed IS NOT TRUE THEN
    RAISE EXCEPTION 'Donor food safety confirmation is required before reservation.';
  END IF;

  IF v_donation_record.pickup_deadline <= pg_catalog.now() THEN
    RAISE EXCEPTION 'Food donation pickup deadline has passed.';
  END IF;

  -- 5. Confirm no active/completed reservation already exists
  IF EXISTS (
    SELECT 1
    FROM public.donation_matches
    WHERE donation_id = p_donation_id
      AND status IN ('reserved', 'confirmed', 'completed')
  ) THEN
    RAISE EXCEPTION 'This donation is already reserved by another NGO.';
  END IF;

  -- 6. Verify NGO concurrent meal intake capacity
  SELECT COALESCE(SUM(fd.quantity_meals), 0)::integer INTO v_active_reserved_meals
  FROM public.donation_matches dm
  JOIN public.food_donations fd ON fd.id = dm.donation_id
  WHERE dm.ngo_id = p_ngo_id
    AND dm.status IN ('reserved', 'confirmed')
    AND fd.status IN ('reserved', 'picked_up', 'in_transit');

  v_available_capacity := v_ngo_record.capacity_meals - v_active_reserved_meals;

  IF v_available_capacity < v_donation_record.quantity_meals THEN
    RAISE EXCEPTION 'Insufficient NGO meal capacity (available: %, required: %).',
      pg_catalog.greatest(v_available_capacity, 0), v_donation_record.quantity_meals;
  END IF;

  -- 7. Validate existing match state before upsert (only 'suggested' or new row allowed)
  SELECT * INTO v_existing_match
  FROM public.donation_matches
  WHERE donation_id = p_donation_id
    AND ngo_id = p_ngo_id;

  IF FOUND THEN
    IF v_existing_match.status <> 'suggested' THEN
      RAISE EXCEPTION 'Cannot reserve from existing match with status %.', v_existing_match.status;
    END IF;

    UPDATE public.donation_matches
    SET status = 'reserved'
    WHERE id = v_existing_match.id
    RETURNING * INTO v_match_record;
  ELSE
    INSERT INTO public.donation_matches (donation_id, ngo_id, status)
    VALUES (p_donation_id, p_ngo_id, 'reserved')
    RETURNING * INTO v_match_record;
  END IF;

  -- 8. Atomically update donation status and decline competing suggested matches
  UPDATE public.food_donations
  SET status = 'reserved'
  WHERE id = p_donation_id;

  UPDATE public.donation_matches
  SET status = 'declined'
  WHERE donation_id = p_donation_id
    AND ngo_id <> p_ngo_id
    AND status = 'suggested';

  RETURN v_match_record;
END;
$$;

ALTER FUNCTION public.reserve_food_donation(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.reserve_food_donation(uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.reserve_food_donation(uuid, uuid) TO authenticated;

-- ============================================================================
-- 2. Atomic Reservation Cancellation RPC (Uses Identical Canonical Lock Order)
-- Canonical Lock Order: food_donations -> organizations -> donation_matches -> deliveries
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cancel_donation_reservation(
  p_match_id uuid
)
RETURNS public.donation_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_profile public.profiles%ROWTYPE;
  v_donation_id uuid;
  v_ngo_id uuid;
  v_donation public.food_donations%ROWTYPE;
  v_ngo public.organizations%ROWTYPE;
  v_ngo_owner_active boolean;
  v_restaurant public.organizations%ROWTYPE;
  v_rest_owner_active boolean;
  v_match public.donation_matches%ROWTYPE;
  v_is_active_admin boolean := false;
  v_is_active_ngo_owner boolean := false;
  v_is_active_restaurant_owner boolean := false;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to cancel a reservation.';
  END IF;

  SELECT * INTO v_caller_profile
  FROM public.profiles
  WHERE id = v_caller_id;

  IF NOT FOUND OR v_caller_profile.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Caller profile not found or inactive.';
  END IF;

  -- Read immutable foreign keys before acquiring locks in canonical order
  SELECT dm.donation_id, dm.ngo_id
  INTO v_donation_id, v_ngo_id
  FROM public.donation_matches dm
  WHERE dm.id = p_match_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Donation match not found.';
  END IF;

  -- Canonical lock order: food_donations -> organizations -> donation_matches -> deliveries
  SELECT * INTO v_donation
  FROM public.food_donations
  WHERE id = v_donation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Food donation not found.';
  END IF;

  SELECT * INTO v_ngo
  FROM public.organizations
  WHERE id = v_ngo_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target NGO organization not found.';
  END IF;

  SELECT * INTO v_match
  FROM public.donation_matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Donation match not found.';
  END IF;

  IF v_match.donation_id IS DISTINCT FROM v_donation_id
     OR v_match.ngo_id IS DISTINCT FROM v_ngo_id THEN
    RAISE EXCEPTION 'Donation match references changed concurrently; please retry cancellation.';
  END IF;

  PERFORM 1
  FROM public.deliveries
  WHERE match_id = p_match_id
  FOR UPDATE;

  SELECT * INTO v_restaurant
  FROM public.organizations
  WHERE id = v_donation.restaurant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Donor restaurant organization not found.';
  END IF;

  SELECT p.is_active INTO v_ngo_owner_active
  FROM public.profiles p
  WHERE p.id = v_ngo.owner_id;

  SELECT p.is_active INTO v_rest_owner_active
  FROM public.profiles p
  WHERE p.id = v_restaurant.owner_id;

  -- Verify caller is active NGO owner, active restaurant owner, or active admin
  v_is_active_admin := (
    v_caller_profile.role = 'admin'
    AND v_caller_profile.is_active IS TRUE
  );
  v_is_active_ngo_owner := (
    v_caller_profile.role = 'ngo'
    AND v_ngo.owner_id = v_caller_id
    AND v_ngo.organization_type = 'ngo'
    AND v_ngo.is_active IS TRUE
    AND v_ngo_owner_active IS TRUE
  );
  v_is_active_restaurant_owner := (
    v_caller_profile.role = 'restaurant'
    AND v_restaurant.owner_id = v_caller_id
    AND v_restaurant.organization_type = 'restaurant'
    AND v_restaurant.is_active IS TRUE
    AND v_rest_owner_active IS TRUE
  );

  IF v_is_active_admin IS NOT TRUE
     AND v_is_active_ngo_owner IS NOT TRUE
     AND v_is_active_restaurant_owner IS NOT TRUE THEN
    RAISE EXCEPTION 'Unauthorized: caller is not an active participant or administrator for this reservation.';
  END IF;

  IF v_match.status NOT IN ('reserved', 'confirmed') THEN
    RAISE EXCEPTION 'Only reserved or confirmed matches can be cancelled (current: %).', v_match.status;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.deliveries d
    WHERE d.match_id = p_match_id
      AND d.status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'Cannot cancel reservation after a volunteer delivery has been assigned or picked up.';
  END IF;

  UPDATE public.donation_matches
  SET status = 'cancelled'
  WHERE id = p_match_id
  RETURNING * INTO v_match;

  IF v_donation.status = 'reserved' THEN
    UPDATE public.food_donations
    SET status = CASE
      WHEN pickup_deadline > pg_catalog.now() THEN 'available'
      ELSE 'expired'
    END
    WHERE id = v_donation_id;
  END IF;

  RETURN v_match;
END;
$$;

ALTER FUNCTION public.cancel_donation_reservation(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.cancel_donation_reservation(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_donation_reservation(uuid) TO authenticated;

-- ============================================================================
-- 3. Private Storage Buckets (5 MB limit, image MIME types only)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'donation-images',
    'donation-images',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'delivery-proofs',
    'delivery-proofs',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ============================================================================
-- 4. Internal Canonical Storage Path & Authorization Helpers
-- Canonical paths:
--   donation-images : <restaurant_org_id>/<donation_id>/<filename>.(jpg|jpeg|png|webp)
--   delivery-proofs : <delivery_id>/<filename>.(jpg|jpeg|png|webp)
-- ============================================================================

CREATE OR REPLACE FUNCTION internal.try_parse_uuid(p_text text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
  RETURN p_text::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION internal.is_valid_image_filename(
  p_object_name text,
  p_expected_folders integer
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public, storage
AS $$
DECLARE
  v_parts text[];
  v_leaf text;
BEGIN
  IF p_object_name IS NULL
     OR pg_catalog.btrim(p_object_name) IS DISTINCT FROM p_object_name
     OR p_object_name ~ '^/'
     OR p_object_name ~ '[[:cntrl:]]'
     OR pg_catalog.strpos(p_object_name, '..') > 0
     OR pg_catalog.strpos(p_object_name, '%') > 0
     OR pg_catalog.strpos(p_object_name, pg_catalog.chr(92)) > 0 THEN
    RETURN false;
  END IF;

  v_parts := storage.foldername(p_object_name);
  IF pg_catalog.array_length(v_parts, 1) IS DISTINCT FROM p_expected_folders THEN
    RETURN false;
  END IF;

  v_leaf := storage.filename(p_object_name);
  RETURN v_leaf ~* '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.(jpg|jpeg|png|webp)$';
END;
$$;

-- donation-images: INSERT (donation must exist and belong to exact org_id)
CREATE OR REPLACE FUNCTION internal.can_upload_donation_image(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, storage, internal
AS $$
DECLARE
  v_parts text[];
  v_org_id uuid;
  v_donation_id uuid;
BEGIN
  IF NOT internal.is_valid_image_filename(p_object_name, 2) THEN
    RETURN false;
  END IF;

  v_parts := storage.foldername(p_object_name);
  v_org_id := internal.try_parse_uuid(v_parts[1]);
  v_donation_id := internal.try_parse_uuid(v_parts[2]);

  IF v_org_id IS NULL OR v_donation_id IS NULL THEN
    RETURN false;
  END IF;

  IF public.is_admin() THEN
    RETURN EXISTS (
      SELECT 1 FROM public.food_donations fd
      WHERE fd.id = v_donation_id
        AND fd.restaurant_id = v_org_id
    );
  END IF;

  RETURN public.owns_organization(v_org_id)
    AND public.is_verified_restaurant_org(v_org_id)
    AND EXISTS (
      SELECT 1 FROM public.food_donations fd
      WHERE fd.id = v_donation_id
        AND fd.restaurant_id = v_org_id
        AND fd.status = 'available'
    );
END;
$$;

-- donation-images: SELECT (scoped strictly to participants / verified NGOs for available items)
CREATE OR REPLACE FUNCTION internal.can_view_donation_image(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, storage, internal
AS $$
DECLARE
  v_parts text[];
  v_org_id uuid;
  v_donation_id uuid;
  v_donation public.food_donations%ROWTYPE;
BEGIN
  IF public.is_admin() THEN
    RETURN true;
  END IF;

  IF NOT internal.is_valid_image_filename(p_object_name, 2) THEN
    RETURN false;
  END IF;

  v_parts := storage.foldername(p_object_name);
  v_org_id := internal.try_parse_uuid(v_parts[1]);
  v_donation_id := internal.try_parse_uuid(v_parts[2]);

  IF v_org_id IS NULL OR v_donation_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_donation
  FROM public.food_donations
  WHERE id = v_donation_id
    AND restaurant_id = v_org_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  RETURN (
    public.owns_organization(v_org_id)
    OR (
      v_donation.status = 'available'
      AND v_donation.donor_safety_confirmed = true
      AND v_donation.pickup_deadline > pg_catalog.now()
      AND public.is_verified_restaurant_org(v_org_id)
      AND public.is_verified_ngo_owner()
    )
    OR public.is_ngo_owner_of_donation(v_donation.id)
    OR public.is_volunteer_assigned_to_donation(v_donation.id)
  );
END;
$$;

-- donation-images: UPDATE / DELETE (only while donation is still available, or admin)
CREATE OR REPLACE FUNCTION internal.can_modify_donation_image(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, storage, internal
AS $$
DECLARE
  v_parts text[];
  v_org_id uuid;
  v_donation_id uuid;
BEGIN
  IF public.is_admin() THEN
    RETURN true;
  END IF;

  IF NOT internal.is_valid_image_filename(p_object_name, 2) THEN
    RETURN false;
  END IF;

  v_parts := storage.foldername(p_object_name);
  v_org_id := internal.try_parse_uuid(v_parts[1]);
  v_donation_id := internal.try_parse_uuid(v_parts[2]);

  IF v_org_id IS NULL OR v_donation_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN public.owns_organization(v_org_id)
    AND EXISTS (
      SELECT 1 FROM public.food_donations fd
      WHERE fd.id = v_donation_id
        AND fd.restaurant_id = v_org_id
        AND fd.status = 'available'
    );
END;
$$;

-- delivery-proofs: INSERT (active assigned volunteer while picked_up or in_transit)
CREATE OR REPLACE FUNCTION internal.can_upload_delivery_proof(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, storage, internal
AS $$
DECLARE
  v_parts text[];
  v_delivery_id uuid;
BEGIN
  IF NOT internal.is_valid_image_filename(p_object_name, 1) THEN
    RETURN false;
  END IF;

  v_parts := storage.foldername(p_object_name);
  v_delivery_id := internal.try_parse_uuid(v_parts[1]);
  IF v_delivery_id IS NULL THEN
    RETURN false;
  END IF;

  IF public.is_admin() THEN
    RETURN EXISTS (SELECT 1 FROM public.deliveries d WHERE d.id = v_delivery_id);
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.deliveries d
    JOIN public.volunteers v ON v.id = d.volunteer_id
    JOIN public.profiles p ON p.id = v.profile_id
    WHERE d.id = v_delivery_id
      AND v.profile_id = auth.uid()
      AND v.is_active = true
      AND p.is_active = true
      AND d.status IN ('picked_up', 'in_transit')
  );
END;
$$;

-- delivery-proofs: SELECT (active assigned volunteer, matched NGO, donor restaurant, or admin)
CREATE OR REPLACE FUNCTION internal.can_view_delivery_proof(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, storage, internal
AS $$
DECLARE
  v_parts text[];
  v_delivery_id uuid;
BEGIN
  IF public.is_admin() THEN
    RETURN true;
  END IF;

  IF NOT internal.is_valid_image_filename(p_object_name, 1) THEN
    RETURN false;
  END IF;

  v_parts := storage.foldername(p_object_name);
  v_delivery_id := internal.try_parse_uuid(v_parts[1]);
  IF v_delivery_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.deliveries d
    LEFT JOIN public.volunteers v ON v.id = d.volunteer_id
    LEFT JOIN public.profiles vp ON vp.id = v.profile_id
    JOIN public.donation_matches dm ON dm.id = d.match_id
    JOIN public.food_donations fd ON fd.id = dm.donation_id
    JOIN public.organizations ngo ON ngo.id = dm.ngo_id
    JOIN public.profiles ngo_p ON ngo_p.id = ngo.owner_id
    JOIN public.organizations rest ON rest.id = fd.restaurant_id
    JOIN public.profiles rest_p ON rest_p.id = rest.owner_id
    WHERE d.id = v_delivery_id
      AND (
        (v.profile_id = auth.uid() AND v.is_active = true AND vp.is_active = true)
        OR (ngo.owner_id = auth.uid() AND ngo_p.is_active = true)
        OR (rest.owner_id = auth.uid() AND rest_p.is_active = true)
      )
  );
END;
$$;

-- delivery-proofs: DELETE (active assigned volunteer ONLY before delivered; immutable once delivered)
CREATE OR REPLACE FUNCTION internal.can_delete_delivery_proof(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, storage, internal
AS $$
DECLARE
  v_parts text[];
  v_delivery_id uuid;
BEGIN
  IF public.is_admin() THEN
    RETURN true;
  END IF;

  IF NOT internal.is_valid_image_filename(p_object_name, 1) THEN
    RETURN false;
  END IF;

  v_parts := storage.foldername(p_object_name);
  v_delivery_id := internal.try_parse_uuid(v_parts[1]);
  IF v_delivery_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.deliveries d
    JOIN public.volunteers v ON v.id = d.volunteer_id
    JOIN public.profiles p ON p.id = v.profile_id
    WHERE d.id = v_delivery_id
      AND v.profile_id = auth.uid()
      AND v.is_active = true
      AND p.is_active = true
      AND d.status IN ('picked_up', 'in_transit')
  );
END;
$$;

ALTER FUNCTION internal.try_parse_uuid(text) OWNER TO postgres;
ALTER FUNCTION internal.is_valid_image_filename(text, integer) OWNER TO postgres;
ALTER FUNCTION internal.can_upload_donation_image(text) OWNER TO postgres;
ALTER FUNCTION internal.can_view_donation_image(text) OWNER TO postgres;
ALTER FUNCTION internal.can_modify_donation_image(text) OWNER TO postgres;
ALTER FUNCTION internal.can_upload_delivery_proof(text) OWNER TO postgres;
ALTER FUNCTION internal.can_view_delivery_proof(text) OWNER TO postgres;
ALTER FUNCTION internal.can_delete_delivery_proof(text) OWNER TO postgres;

REVOKE ALL ON FUNCTION internal.try_parse_uuid(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.is_valid_image_filename(text, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.can_upload_donation_image(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.can_view_donation_image(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.can_modify_donation_image(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.can_upload_delivery_proof(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.can_view_delivery_proof(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.can_delete_delivery_proof(text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION internal.try_parse_uuid(text) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.is_valid_image_filename(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.can_upload_donation_image(text) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.can_view_donation_image(text) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.can_modify_donation_image(text) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.can_upload_delivery_proof(text) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.can_view_delivery_proof(text) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.can_delete_delivery_proof(text) TO authenticated;

-- ============================================================================
-- 5. Separate Storage Object RLS Policies (INSERT, SELECT, UPDATE, DELETE)
-- ============================================================================

-- donation-images
DROP POLICY IF EXISTS "donation_images_insert_authorized_restaurant" ON storage.objects;
CREATE POLICY "donation_images_insert_authorized_restaurant"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'donation-images'
    AND internal.can_upload_donation_image(name)
  );

DROP POLICY IF EXISTS "donation_images_select_participants" ON storage.objects;
CREATE POLICY "donation_images_select_participants"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'donation-images'
    AND internal.can_view_donation_image(name)
  );

DROP POLICY IF EXISTS "donation_images_update_restaurant_while_available" ON storage.objects;
CREATE POLICY "donation_images_update_restaurant_while_available"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'donation-images'
    AND internal.can_modify_donation_image(name)
  )
  WITH CHECK (
    bucket_id = 'donation-images'
    AND internal.can_modify_donation_image(name)
  );

DROP POLICY IF EXISTS "donation_images_delete_restaurant_while_available" ON storage.objects;
CREATE POLICY "donation_images_delete_restaurant_while_available"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'donation-images'
    AND internal.can_modify_donation_image(name)
  );

-- delivery-proofs
DROP POLICY IF EXISTS "delivery_proofs_insert_assigned_volunteer" ON storage.objects;
CREATE POLICY "delivery_proofs_insert_assigned_volunteer"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'delivery-proofs'
    AND internal.can_upload_delivery_proof(name)
  );

DROP POLICY IF EXISTS "delivery_proofs_select_delivery_participants" ON storage.objects;
CREATE POLICY "delivery_proofs_select_delivery_participants"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'delivery-proofs'
    AND internal.can_view_delivery_proof(name)
  );

DROP POLICY IF EXISTS "delivery_proofs_update_admin_only" ON storage.objects;
CREATE POLICY "delivery_proofs_update_admin_only"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'delivery-proofs'
    AND public.is_admin()
  )
  WITH CHECK (
    bucket_id = 'delivery-proofs'
    AND public.is_admin()
  );

DROP POLICY IF EXISTS "delivery_proofs_delete_before_delivered" ON storage.objects;
CREATE POLICY "delivery_proofs_delete_before_delivered"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'delivery-proofs'
    AND internal.can_delete_delivery_proof(name)
  );
