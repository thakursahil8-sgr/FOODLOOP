-- ============================================================================
-- FoodLoop Corrected Migration 004: Hardened Reservation RPC & Private Storage
-- ============================================================================

-- ============================================================================
-- 1. Atomic Single-NGO Reservation RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reserve_food_donation(
  p_donation_id uuid,
  p_ngo_id uuid
)
RETURNS public.donation_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role text;
  v_ngo_record public.organizations%ROWTYPE;
  v_donation_record public.food_donations%ROWTYPE;
  v_restaurant_record public.organizations%ROWTYPE;
  v_existing_match public.donation_matches%ROWTYPE;
  v_match_record public.donation_matches%ROWTYPE;
  v_active_reserved_meals integer := 0;
  v_available_capacity integer := 0;
BEGIN
  -- 1. Must be an authenticated user (never trust client-supplied role/owner params)
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to reserve food donations.';
  END IF;

  SELECT role INTO v_caller_role
  FROM public.profiles
  WHERE id = v_caller_id;

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('ngo', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: caller profile role must be ngo or admin.';
  END IF;

  -- 2. Lock the food donation row FIRST (consistent lock order prevents deadlocks)
  SELECT * INTO v_donation_record
  FROM public.food_donations
  WHERE id = p_donation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Food donation not found.';
  END IF;

  -- 3. Lock the NGO organization row to serialize concurrent capacity checks
  SELECT * INTO v_ngo_record
  FROM public.organizations
  WHERE id = p_ngo_id
    AND organization_type = 'ngo'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target NGO organization not found.';
  END IF;

  IF v_caller_role <> 'admin' AND v_ngo_record.owner_id <> v_caller_id THEN
    RAISE EXCEPTION 'Unauthorized: caller does not own the target NGO organization.';
  END IF;

  IF v_ngo_record.is_verified IS NOT TRUE OR v_ngo_record.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Only verified, active NGOs may reserve food donations.';
  END IF;

  -- 4. Lock any existing matches for this donation
  PERFORM 1
  FROM public.donation_matches
  WHERE donation_id = p_donation_id
  FOR UPDATE;

  -- 5. Verify donor restaurant is verified & active
  SELECT * INTO v_restaurant_record
  FROM public.organizations
  WHERE id = v_donation_record.restaurant_id;

  IF NOT FOUND OR v_restaurant_record.is_verified IS NOT TRUE OR v_restaurant_record.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Donor restaurant is not verified or active.';
  END IF;

  -- 6. Validate donation availability, safety confirmation & deadline
  IF v_donation_record.status <> 'available' THEN
    RAISE EXCEPTION 'Food donation is no longer available (status: %).', v_donation_record.status;
  END IF;

  IF v_donation_record.donor_safety_confirmed IS NOT TRUE THEN
    RAISE EXCEPTION 'Donor food safety confirmation is required before reservation.';
  END IF;

  IF v_donation_record.pickup_deadline <= now() THEN
    RAISE EXCEPTION 'Food donation pickup deadline has passed.';
  END IF;

  -- 7. Ensure no other NGO already holds an active/completed reservation
  IF EXISTS (
    SELECT 1
    FROM public.donation_matches
    WHERE donation_id = p_donation_id
      AND status IN ('reserved', 'confirmed', 'completed')
  ) THEN
    RAISE EXCEPTION 'This donation is already reserved by another NGO.';
  END IF;

  -- 8. Verify NGO has sufficient available meal capacity
  SELECT COALESCE(SUM(fd.quantity_meals), 0) INTO v_active_reserved_meals
  FROM public.donation_matches dm
  JOIN public.food_donations fd ON fd.id = dm.donation_id
  WHERE dm.ngo_id = p_ngo_id
    AND dm.status IN ('reserved', 'confirmed')
    AND fd.status IN ('reserved', 'picked_up', 'in_transit');

  v_available_capacity := v_ngo_record.capacity_meals - v_active_reserved_meals;

  IF v_available_capacity < v_donation_record.quantity_meals THEN
    RAISE EXCEPTION 'Insufficient NGO meal capacity (available: %, required: %).',
      GREATEST(v_available_capacity, 0), v_donation_record.quantity_meals;
  END IF;

  -- 9. Validate existing match status before upsert (only 'suggested' or new row allowed)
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

  -- 10. Atomically update donation status and decline competing suggested matches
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

REVOKE ALL ON FUNCTION public.reserve_food_donation(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_food_donation(uuid, uuid) TO authenticated;

-- ============================================================================
-- 2. Private Storage Buckets (5 MB limit, image MIME types only)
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
-- 3. Storage Authorization Helpers (path format enforcement)
-- Expected paths:
--   donation-images : <restaurant_org_id>/<donation_id>/<filename>
--   delivery-proofs : <delivery_id>/<filename>
-- ============================================================================

CREATE OR REPLACE FUNCTION public.try_parse_uuid(p_text text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  RETURN p_text::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_upload_donation_image(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_parts text[] := storage.foldername(p_object_name);
  v_org_id uuid;
BEGIN
  IF array_length(v_parts, 1) < 2 THEN
    RETURN false;
  END IF;

  v_org_id := public.try_parse_uuid(v_parts[1]);
  IF v_org_id IS NULL OR public.try_parse_uuid(v_parts[2]) IS NULL THEN
    RETURN false;
  END IF;

  RETURN public.is_admin()
    OR (
      public.owns_organization(v_org_id)
      AND public.is_verified_restaurant_org(v_org_id)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.can_view_donation_image(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_parts text[] := storage.foldername(p_object_name);
  v_org_id uuid;
  v_donation_id uuid;
  v_donation public.food_donations%ROWTYPE;
BEGIN
  IF public.is_admin() THEN
    RETURN true;
  END IF;

  IF array_length(v_parts, 1) < 2 THEN
    RETURN false;
  END IF;

  v_org_id := public.try_parse_uuid(v_parts[1]);
  v_donation_id := public.try_parse_uuid(v_parts[2]);

  IF v_org_id IS NULL THEN
    RETURN false;
  END IF;

  -- Restaurant owner can view their own uploaded donation photos
  IF public.owns_organization(v_org_id) THEN
    RETURN true;
  END IF;

  IF v_donation_id IS NULL THEN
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
    (
      v_donation.status = 'available'
      AND v_donation.donor_safety_confirmed = true
      AND v_donation.pickup_deadline > now()
      AND public.is_verified_restaurant_org(v_org_id)
      AND public.is_verified_ngo_owner()
    )
    OR public.is_ngo_owner_of_donation(v_donation.id)
    OR public.is_volunteer_assigned_to_donation(v_donation.id)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.can_upload_delivery_proof(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_parts text[] := storage.foldername(p_object_name);
  v_delivery_id uuid;
BEGIN
  IF public.is_admin() THEN
    RETURN true;
  END IF;

  IF array_length(v_parts, 1) < 1 THEN
    RETURN false;
  END IF;

  v_delivery_id := public.try_parse_uuid(v_parts[1]);
  IF v_delivery_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.deliveries d
    JOIN public.volunteers v ON v.id = d.volunteer_id
    WHERE d.id = v_delivery_id
      AND v.profile_id = auth.uid()
      AND d.status IN ('picked_up', 'in_transit')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.can_view_delivery_proof(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_parts text[] := storage.foldername(p_object_name);
  v_delivery_id uuid;
BEGIN
  IF public.is_admin() THEN
    RETURN true;
  END IF;

  IF array_length(v_parts, 1) < 1 THEN
    RETURN false;
  END IF;

  v_delivery_id := public.try_parse_uuid(v_parts[1]);
  IF v_delivery_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.deliveries d
    LEFT JOIN public.volunteers v ON v.id = d.volunteer_id
    JOIN public.donation_matches dm ON dm.id = d.match_id
    JOIN public.food_donations fd ON fd.id = dm.donation_id
    JOIN public.organizations ngo ON ngo.id = dm.ngo_id
    JOIN public.organizations rest ON rest.id = fd.restaurant_id
    WHERE d.id = v_delivery_id
      AND (
        v.profile_id = auth.uid()
        OR ngo.owner_id = auth.uid()
        OR rest.owner_id = auth.uid()
      )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.try_parse_uuid(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_upload_donation_image(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_view_donation_image(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_upload_delivery_proof(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_view_delivery_proof(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.can_upload_donation_image(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_donation_image(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_upload_delivery_proof(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_delivery_proof(text) TO authenticated;

-- ============================================================================
-- 4. Storage Object RLS Policies
-- ============================================================================

-- donation-images
DROP POLICY IF EXISTS "donation_images_insert_authorized_restaurant" ON storage.objects;
CREATE POLICY "donation_images_insert_authorized_restaurant"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'donation-images'
    AND public.can_upload_donation_image(name)
  );

DROP POLICY IF EXISTS "donation_images_select_participants" ON storage.objects;
CREATE POLICY "donation_images_select_participants"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'donation-images'
    AND public.can_view_donation_image(name)
  );

DROP POLICY IF EXISTS "donation_images_delete_restaurant_or_admin" ON storage.objects;
CREATE POLICY "donation_images_delete_restaurant_or_admin"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'donation-images'
    AND public.can_upload_donation_image(name)
  );

-- delivery-proofs
DROP POLICY IF EXISTS "delivery_proofs_insert_assigned_volunteer" ON storage.objects;
CREATE POLICY "delivery_proofs_insert_assigned_volunteer"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'delivery-proofs'
    AND public.can_upload_delivery_proof(name)
  );

DROP POLICY IF EXISTS "delivery_proofs_select_delivery_participants" ON storage.objects;
CREATE POLICY "delivery_proofs_select_delivery_participants"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'delivery-proofs'
    AND public.can_view_delivery_proof(name)
  );
