-- ============================================================================
-- FoodLoop Phase 2 Migration 004: Atomic Single-NGO Reservation & Storage
-- ============================================================================

-- Atomic reservation RPC:
-- Uses row-level locking (FOR UPDATE) + uq_donation_matches_single_active_ngo
-- so concurrent NGO reservation attempts can NEVER double-book a donation.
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
  v_is_service boolean := (current_setting('request.jwt.claim.role', true) = 'service_role');
  v_ngo_record public.organizations%ROWTYPE;
  v_donation_record public.food_donations%ROWTYPE;
  v_match_record public.donation_matches%ROWTYPE;
BEGIN
  -- 1. Verify NGO exists, is verified, and belongs to caller (unless service_role)
  SELECT * INTO v_ngo_record
  FROM public.organizations
  WHERE id = p_ngo_id
    AND organization_type = 'ngo';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target NGO organization not found.';
  END IF;

  IF v_ngo_record.is_verified IS NOT TRUE THEN
    RAISE EXCEPTION 'Only verified NGOs may reserve food donations.';
  END IF;

  IF NOT v_is_service AND (v_caller_id IS NULL OR v_ngo_record.owner_id <> v_caller_id) THEN
    RAISE EXCEPTION 'Unauthorized: you do not own this NGO organization.';
  END IF;

  -- 2. Lock the food donation row to serialize concurrent reservations
  SELECT * INTO v_donation_record
  FROM public.food_donations
  WHERE id = p_donation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Food donation not found.';
  END IF;

  IF v_donation_record.status <> 'available' THEN
    RAISE EXCEPTION 'This food donation has already been reserved or closed (status: %).', v_donation_record.status;
  END IF;

  IF v_donation_record.donor_safety_confirmed IS NOT TRUE THEN
    RAISE EXCEPTION 'Donation safety confirmation is required before reservation.';
  END IF;

  IF v_donation_record.pickup_deadline <= now() THEN
    RAISE EXCEPTION 'Donation pickup deadline has already passed.';
  END IF;

  -- 3. Mark donation as reserved
  UPDATE public.food_donations
  SET status = 'reserved'
  WHERE id = p_donation_id;

  -- 4. Upsert the winning NGO match as reserved
  --    uq_donation_matches_single_active_ngo enforces single-NGO uniqueness
  INSERT INTO public.donation_matches (donation_id, ngo_id, status)
  VALUES (p_donation_id, p_ngo_id, 'reserved')
  ON CONFLICT (donation_id, ngo_id)
  DO UPDATE SET status = 'reserved'
  RETURNING * INTO v_match_record;

  -- 5. Close any remaining suggested candidate matches for this donation
  UPDATE public.donation_matches
  SET status = 'declined'
  WHERE donation_id = p_donation_id
    AND ngo_id <> p_ngo_id
    AND status = 'suggested';

  RETURN v_match_record;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_food_donation(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_food_donation(uuid, uuid) TO authenticated;

-- ============================================================================
-- Supabase Storage Buckets & Policies
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('donation-images', 'donation-images', false),
  ('delivery-proofs', 'delivery-proofs', false)
ON CONFLICT (id) DO NOTHING;

-- Authenticated users can upload donation photos into their own folder (<user_id>/...)
DROP POLICY IF EXISTS "donation_images_insert_own_folder" ON storage.objects;
CREATE POLICY "donation_images_insert_own_folder"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'donation-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "donation_images_select_authenticated" ON storage.objects;
CREATE POLICY "donation_images_select_authenticated"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'donation-images');

DROP POLICY IF EXISTS "donation_images_delete_own_folder" ON storage.objects;
CREATE POLICY "donation_images_delete_own_folder"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'donation-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Volunteers upload delivery proof images into their own folder (<user_id>/...)
DROP POLICY IF EXISTS "delivery_proofs_insert_own_folder" ON storage.objects;
CREATE POLICY "delivery_proofs_insert_own_folder"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'delivery-proofs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "delivery_proofs_select_authenticated" ON storage.objects;
CREATE POLICY "delivery_proofs_select_authenticated"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'delivery-proofs');
