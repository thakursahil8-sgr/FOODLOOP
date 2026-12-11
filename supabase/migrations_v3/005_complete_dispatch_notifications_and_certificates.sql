-- ============================================================================
-- FoodLoop v3 Migration 005:
--   1. Targeted organizations RLS INSERT...RETURNING fix + Phase 2B hardening
--   2. NGO receipt confirmation RPC (confirm_ngo_donation_receipt)
--   3. Volunteer available task listing + atomic claim RPCs
--   4. Volunteer effort scoring after every delivery + 50-delivery certificate
--   5. Automatic in-app lifecycle notifications
-- ============================================================================

-- ============================================================================
-- 1. Schema Extensions
-- ============================================================================

ALTER TABLE public.donation_matches
  ADD COLUMN IF NOT EXISTS ngo_receipt_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS ngo_receipt_confirmed_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.volunteers
  ADD COLUMN IF NOT EXISTS effort_score integer NOT NULL DEFAULT 0 CHECK (effort_score >= 0),
  ADD COLUMN IF NOT EXISTS successful_deliveries_count integer NOT NULL DEFAULT 0 CHECK (successful_deliveries_count >= 0),
  ADD COLUMN IF NOT EXISTS total_meals_delivered integer NOT NULL DEFAULT 0 CHECK (total_meals_delivered >= 0);

CREATE TABLE IF NOT EXISTS public.volunteer_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  volunteer_id uuid NOT NULL REFERENCES public.volunteers(id) ON DELETE RESTRICT,
  certificate_code text NOT NULL UNIQUE,
  milestone_deliveries integer NOT NULL CHECK (milestone_deliveries >= 50 AND milestone_deliveries % 50 = 0),
  effort_score_at_issue integer NOT NULL CHECK (effort_score_at_issue >= 0),
  total_meals_delivered integer NOT NULL CHECK (total_meals_delivered >= 0),
  recipient_name text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(recipient_name)) >= 2),
  issued_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_volunteer_milestone_cert UNIQUE (volunteer_id, milestone_deliveries)
);

CREATE INDEX IF NOT EXISTS idx_volunteer_certificates_volunteer_id
  ON public.volunteer_certificates (volunteer_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS idx_donation_matches_confirmed_dispatch
  ON public.donation_matches (status, ngo_receipt_confirmed_at)
  WHERE status = 'confirmed' AND ngo_receipt_confirmed_at IS NOT NULL;

ALTER TABLE public.volunteer_certificates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.volunteer_certificates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.volunteer_certificates TO authenticated;

DROP POLICY IF EXISTS "volunteer_certificates_select_own_or_admin" ON public.volunteer_certificates;
CREATE POLICY "volunteer_certificates_select_own_or_admin"
  ON public.volunteer_certificates FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.volunteers v
      WHERE v.id = volunteer_certificates.volunteer_id
        AND v.profile_id = auth.uid()
        AND public.is_active_profile()
    )
  );

-- ============================================================================
-- 2. Phase 2B Security Hardening & Organizations INSERT...RETURNING Fix
-- ============================================================================

CREATE OR REPLACE FUNCTION internal.get_authenticated_user_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, auth, public
AS $$
  SELECT u.raw_app_meta_data ->> 'role'
  FROM auth.users u
  WHERE u.id = auth.uid();
$$;

ALTER FUNCTION internal.get_authenticated_user_app_role() OWNER TO postgres;
REVOKE ALL ON FUNCTION internal.get_authenticated_user_app_role() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION internal.get_authenticated_user_app_role() TO authenticated;

-- 2a. Profiles guard: bind self-INSERT role strictly to trusted auth.users.raw_app_meta_data
CREATE OR REPLACE FUNCTION public.guard_profile_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, internal
AS $$
DECLARE
  v_privileged boolean := public.is_privileged_db_role();
  v_is_admin boolean := public.is_admin();
  v_auth_email text;
  v_trusted_role text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT v_privileged THEN
      IF NEW.role = 'admin' THEN
        RAISE EXCEPTION 'Unauthorized: cannot self-assign admin role.';
      END IF;

      v_trusted_role := NULLIF(pg_catalog.btrim(internal.get_authenticated_user_app_role()), '');
      IF v_trusted_role IS NULL THEN
        v_trusted_role := 'volunteer';
      ELSIF v_trusted_role = 'admin' THEN
        RAISE EXCEPTION 'Unauthorized: cannot self-assign admin role.';
      ELSIF v_trusted_role NOT IN ('restaurant', 'ngo', 'volunteer') THEN
        RAISE EXCEPTION 'Unauthorized: invalid role assignment.';
      END IF;

      IF NEW.role IS DISTINCT FROM v_trusted_role THEN
        RAISE EXCEPTION 'Unauthorized: profile role (%) does not match provisioned account role.', NEW.role;
      END IF;

      v_auth_email := internal.get_authenticated_user_email();
      IF v_auth_email IS NULL
         OR pg_catalog.lower(pg_catalog.btrim(NEW.email)) IS DISTINCT FROM pg_catalog.lower(pg_catalog.btrim(v_auth_email)) THEN
        RAISE EXCEPTION 'Unauthorized: profile email must match authenticated auth.users.email.';
      END IF;

      NEW.email := v_auth_email;
      NEW.is_active := true;
      NEW.deleted_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Unauthorized: profile id is immutable.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;

    IF NEW.role IS DISTINCT FROM OLD.role THEN
      IF NOT (v_privileged OR v_is_admin) THEN
        RAISE EXCEPTION 'Unauthorized: only administrators may change profile roles.';
      END IF;
      IF EXISTS (SELECT 1 FROM public.organizations o WHERE o.owner_id = OLD.id) THEN
        RAISE EXCEPTION 'Cannot change profile role while profile owns an organization.';
      END IF;
      IF EXISTS (SELECT 1 FROM public.volunteers v WHERE v.profile_id = OLD.id) THEN
        RAISE EXCEPTION 'Cannot change profile role while a volunteer record exists.';
      END IF;
    END IF;

    IF NOT v_privileged THEN
      IF NEW.email IS DISTINCT FROM OLD.email THEN
        RAISE EXCEPTION 'Unauthorized: email must be updated through authentication provider.';
      END IF;
      IF NOT v_is_admin THEN
        IF NEW.is_active IS DISTINCT FROM OLD.is_active
           OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
          RAISE EXCEPTION 'Unauthorized: account activation/deletion state is restricted to administrators.';
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 2b. Organizations guard: force capacity_meals = 0 on owner INSERT + lock deactivated orgs
CREATE OR REPLACE FUNCTION public.guard_organization_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, internal
AS $$
DECLARE
  v_privileged boolean := public.is_privileged_db_role();
  v_is_admin boolean := public.is_admin();
  v_active_meals integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT (v_privileged OR v_is_admin) THEN
      NEW.capacity_meals := 0;
      NEW.is_verified := false;
      NEW.is_active := true;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Unauthorized: organization id is immutable.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;

    IF NEW.organization_type IS DISTINCT FROM OLD.organization_type THEN
      IF NOT v_privileged THEN
        RAISE EXCEPTION 'Unauthorized: organization_type cannot be changed.';
      END IF;
      IF EXISTS (SELECT 1 FROM public.food_donations fd WHERE fd.restaurant_id = OLD.id)
         OR EXISTS (SELECT 1 FROM public.donation_matches dm WHERE dm.ngo_id = OLD.id) THEN
        RAISE EXCEPTION 'Cannot change organization_type while historical donations or matches exist.';
      END IF;
    END IF;

    IF NOT (v_privileged OR v_is_admin) THEN
      IF OLD.is_active = false THEN
        RAISE EXCEPTION 'Unauthorized: deactivated organizations can only be modified or reactivated by administrators.';
      END IF;
      IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
        RAISE EXCEPTION 'Unauthorized: organization ownership cannot be transferred.';
      END IF;
      IF NEW.is_verified IS DISTINCT FROM OLD.is_verified THEN
        RAISE EXCEPTION 'Unauthorized: only administrators may change organization verification status.';
      END IF;
      IF NEW.capacity_meals IS DISTINCT FROM OLD.capacity_meals THEN
        RAISE EXCEPTION 'Unauthorized: operational capacity_meals is managed by administrators.';
      END IF;
      IF OLD.is_active = true AND NEW.is_active = false THEN
        IF internal.org_has_active_operations(OLD.id) THEN
          RAISE EXCEPTION 'Cannot deactivate organization while active donations or reservations exist.';
        END IF;
      END IF;
    END IF;

    IF NEW.organization_type = 'ngo' AND NEW.capacity_meals < OLD.capacity_meals THEN
      v_active_meals := internal.ngo_active_reserved_meals(OLD.id);
      IF NEW.capacity_meals < v_active_meals THEN
        RAISE EXCEPTION 'Cannot reduce NGO capacity_meals (%) below active reserved meals (%).',
          NEW.capacity_meals, v_active_meals;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 2c. Targeted fix for organizations SELECT policy (fixes 42501 on INSERT...RETURNING + requires active profile)
DROP POLICY IF EXISTS "organizations_select_verified_or_owner" ON public.organizations;
CREATE POLICY "organizations_select_verified_or_owner"
  ON public.organizations FOR SELECT
  TO authenticated
  USING (
    (owner_id = auth.uid() AND public.is_active_profile())
    OR (is_verified = true AND is_active = true AND public.is_active_profile())
    OR public.is_admin()
  );

-- 2d. Volunteers guard: protect effort_score, successful_deliveries_count, total_meals_delivered
CREATE OR REPLACE FUNCTION public.guard_volunteer_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, internal
AS $$
DECLARE
  v_privileged boolean := public.is_privileged_db_role();
  v_is_admin boolean := public.is_admin();
  v_active_max_meals integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT (v_privileged OR v_is_admin) THEN
      NEW.reliability_score := 5.00;
      NEW.effort_score := 0;
      NEW.successful_deliveries_count := 0;
      NEW.total_meals_delivered := 0;
      NEW.is_active := true;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Unauthorized: volunteer id is immutable.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;

    IF NOT (v_privileged OR v_is_admin) THEN
      IF NEW.profile_id IS DISTINCT FROM OLD.profile_id THEN
        RAISE EXCEPTION 'Unauthorized: volunteer profile_id cannot be changed.';
      END IF;
      IF NEW.reliability_score IS DISTINCT FROM OLD.reliability_score THEN
        RAISE EXCEPTION 'Unauthorized: volunteers cannot modify reliability_score.';
      END IF;
      IF NEW.effort_score IS DISTINCT FROM OLD.effort_score
         OR NEW.successful_deliveries_count IS DISTINCT FROM OLD.successful_deliveries_count
         OR NEW.total_meals_delivered IS DISTINCT FROM OLD.total_meals_delivered THEN
        RAISE EXCEPTION 'Unauthorized: volunteer effort metrics are computed automatically from completed deliveries.';
      END IF;
      IF OLD.is_active = true AND NEW.is_active = false THEN
        IF internal.volunteer_has_active_delivery(OLD.id) THEN
          RAISE EXCEPTION 'Cannot deactivate volunteer profile while an active delivery is assigned.';
        END IF;
      END IF;
      IF NEW.max_delivery_meals < OLD.max_delivery_meals THEN
        v_active_max_meals := internal.volunteer_max_active_delivery_meals(OLD.id);
        IF NEW.max_delivery_meals < v_active_max_meals THEN
          RAISE EXCEPTION 'Cannot lower max_delivery_meals (%) below active delivery load (%).',
            NEW.max_delivery_meals, v_active_max_meals;
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================================
-- 3. Notifications Helper & Match Trigger
-- ============================================================================

CREATE OR REPLACE FUNCTION internal.notify_user(
  p_user_id uuid,
  p_title text,
  p_message text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.notifications (user_id, title, message)
  VALUES (p_user_id, p_title, p_message);
END;
$$;

ALTER FUNCTION internal.notify_user(uuid, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION internal.notify_user(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.notify_donation_match_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, internal
AS $$
DECLARE
  v_donation public.food_donations%ROWTYPE;
  v_restaurant_owner uuid;
  v_ngo_name text;
BEGIN
  SELECT * INTO v_donation FROM public.food_donations WHERE id = NEW.donation_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT owner_id INTO v_restaurant_owner FROM public.organizations WHERE id = v_donation.restaurant_id;
  SELECT name INTO v_ngo_name FROM public.organizations WHERE id = NEW.ngo_id;

  IF TG_OP = 'INSERT' AND NEW.status = 'reserved' THEN
    PERFORM internal.notify_user(
      v_restaurant_owner,
      'Donation Reserved by NGO',
      pg_catalog.format('"%s" (%s meals) was reserved by %s.', v_donation.food_name, v_donation.quantity_meals, COALESCE(v_ngo_name, 'an NGO'))
    );
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.status = 'cancelled' THEN
      PERFORM internal.notify_user(
        v_restaurant_owner,
        'Reservation Cancelled',
        pg_catalog.format('Reservation for "%s" was cancelled and the batch is available again.', v_donation.food_name)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.notify_donation_match_events() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.notify_donation_match_events() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_notify_donation_match_events ON public.donation_matches;
CREATE TRIGGER trg_notify_donation_match_events
  AFTER INSERT OR UPDATE OF status ON public.donation_matches
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_donation_match_events();

-- ============================================================================
-- 4. NGO Receipt Confirmation + Volunteer Available Tasks & Atomic Claim RPCs
-- ============================================================================

-- 4a. Only reserving active verified NGO confirms physical receipt -> unlocks volunteer tasks
CREATE OR REPLACE FUNCTION public.confirm_ngo_donation_receipt(
  p_match_id uuid
)
RETURNS public.donation_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, internal
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_donation_id uuid;
  v_ngo_id uuid;
  v_donation public.food_donations%ROWTYPE;
  v_ngo public.organizations%ROWTYPE;
  v_match public.donation_matches%ROWTYPE;
  v_caller_profile public.profiles%ROWTYPE;
  v_restaurant_owner uuid;
  v_updated public.donation_matches%ROWTYPE;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_caller_profile FROM public.profiles WHERE id = v_caller_id;
  IF NOT FOUND OR v_caller_profile.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'An active user profile is required.';
  END IF;
  IF v_caller_profile.role <> 'ngo' THEN
    RAISE EXCEPTION 'Only NGO profiles can confirm donation receipt.';
  END IF;

  SELECT dm.donation_id, dm.ngo_id
  INTO v_donation_id, v_ngo_id
  FROM public.donation_matches dm
  WHERE dm.id = p_match_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Donation match not found.';
  END IF;

  -- Canonical lock order: food_donations -> organizations -> donation_matches
  SELECT * INTO v_donation
  FROM public.food_donations
  WHERE id = v_donation_id
  FOR UPDATE;

  SELECT * INTO v_ngo
  FROM public.organizations
  WHERE id = v_ngo_id
  FOR UPDATE;

  SELECT * INTO v_match
  FROM public.donation_matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF v_ngo.owner_id IS DISTINCT FROM v_caller_id THEN
    RAISE EXCEPTION 'Unauthorized: only the reserving NGO organization owner can confirm receipt.';
  END IF;

  IF v_ngo.organization_type <> 'ngo' OR v_ngo.is_verified IS NOT TRUE OR v_ngo.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'NGO organization must be verified and active to confirm receipt.';
  END IF;

  IF v_match.status <> 'reserved' THEN
    RAISE EXCEPTION 'Cannot confirm receipt when match status is % (expected reserved).', v_match.status;
  END IF;

  IF v_donation.status <> 'reserved' THEN
    RAISE EXCEPTION 'Cannot confirm receipt when donation status is % (expected reserved).', v_donation.status;
  END IF;

  UPDATE public.donation_matches
  SET
    status = 'confirmed',
    ngo_receipt_confirmed_at = pg_catalog.now(),
    ngo_receipt_confirmed_by = v_caller_id
  WHERE id = p_match_id
  RETURNING * INTO v_updated;

  SELECT owner_id INTO v_restaurant_owner
  FROM public.organizations
  WHERE id = v_donation.restaurant_id;

  PERFORM internal.notify_user(
    v_restaurant_owner,
    'NGO Receipt Confirmed — Delivery Ready',
    pg_catalog.format('%s confirmed readiness for "%s". Volunteers can now claim delivery.', v_ngo.name, v_donation.food_name)
  );

  RETURN v_updated;
END;
$$;

ALTER FUNCTION public.confirm_ngo_donation_receipt(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.confirm_ngo_donation_receipt(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_ngo_donation_receipt(uuid) TO authenticated;

-- 4b. Route direct UPDATE on donation_matches through confirm_ngo_donation_receipt / cancel_donation_reservation
CREATE OR REPLACE FUNCTION public.guard_donation_match_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, internal
AS $$
DECLARE
  v_privileged boolean := public.is_privileged_db_role();
  v_is_admin boolean := public.is_admin();
BEGIN
  IF v_privileged OR v_is_admin THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Unauthorized: match id is immutable.';
    END IF;
    IF NEW.donation_id IS DISTINCT FROM OLD.donation_id THEN
      RAISE EXCEPTION 'Unauthorized: donation_id cannot be modified.';
    END IF;
    IF NEW.ngo_id IS DISTINCT FROM OLD.ngo_id THEN
      RAISE EXCEPTION 'Unauthorized: ngo_id cannot be modified.';
    END IF;
    IF NEW.match_score IS DISTINCT FROM OLD.match_score
       OR NEW.match_reason IS DISTINCT FROM OLD.match_reason THEN
      RAISE EXCEPTION 'Unauthorized: match_score and match_reason cannot be altered by participants.';
    END IF;
    IF NEW.ngo_receipt_confirmed_at IS DISTINCT FROM OLD.ngo_receipt_confirmed_at
       OR NEW.ngo_receipt_confirmed_by IS DISTINCT FROM OLD.ngo_receipt_confirmed_by THEN
      RAISE EXCEPTION 'NGO receipt confirmation must go through confirm_ngo_donation_receipt(match_id).';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NEW.status = 'cancelled' THEN
        RAISE EXCEPTION 'Active reservations must be cancelled via cancel_donation_reservation(match_id) for atomic locking.';
      ELSIF NEW.status = 'confirmed' THEN
        RAISE EXCEPTION 'NGO receipt confirmation must go through confirm_ngo_donation_receipt(match_id).';
      END IF;

      IF public.owns_organization(OLD.ngo_id) THEN
        IF NOT (OLD.status = 'suggested' AND NEW.status = 'declined') THEN
          RAISE EXCEPTION 'Unauthorized NGO match transition from % to %.', OLD.status, NEW.status;
        END IF;
      ELSE
        RAISE EXCEPTION 'Unauthorized match update.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4c. List confirmed unclaimed tasks exclusively for active volunteers
CREATE OR REPLACE FUNCTION public.list_available_delivery_tasks()
RETURNS TABLE (
  match_id uuid,
  donation_id uuid,
  food_name text,
  category text,
  quantity_meals integer,
  storage_method text,
  pickup_deadline timestamptz,
  ngo_receipt_confirmed_at timestamptz,
  restaurant_name text,
  restaurant_address text,
  restaurant_latitude double precision,
  restaurant_longitude double precision,
  ngo_name text,
  ngo_address text,
  ngo_latitude double precision,
  ngo_longitude double precision
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_volunteer public.volunteers%ROWTYPE;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_caller_id;
  IF NOT FOUND OR v_profile.is_active IS NOT TRUE OR v_profile.role <> 'volunteer' THEN
    RAISE EXCEPTION 'An active volunteer profile is required.';
  END IF;

  SELECT * INTO v_volunteer FROM public.volunteers WHERE profile_id = v_caller_id;
  IF NOT FOUND OR v_volunteer.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'An active volunteer record is required.';
  END IF;

  RETURN QUERY
  SELECT
    dm.id AS match_id,
    fd.id AS donation_id,
    fd.food_name,
    fd.category,
    fd.quantity_meals,
    fd.storage_method,
    fd.pickup_deadline,
    dm.ngo_receipt_confirmed_at,
    ro.name AS restaurant_name,
    ro.address AS restaurant_address,
    ro.latitude AS restaurant_latitude,
    ro.longitude AS restaurant_longitude,
    no.name AS ngo_name,
    no.address AS ngo_address,
    no.latitude AS ngo_latitude,
    no.longitude AS ngo_longitude
  FROM public.donation_matches dm
  JOIN public.food_donations fd ON fd.id = dm.donation_id
  JOIN public.organizations ro ON ro.id = fd.restaurant_id
  JOIN public.organizations no ON no.id = dm.ngo_id
  WHERE dm.status = 'confirmed'
    AND dm.ngo_receipt_confirmed_at IS NOT NULL
    AND fd.status = 'reserved'
    AND fd.pickup_deadline > pg_catalog.now()
    AND ro.is_active = true
    AND ro.is_verified = true
    AND no.is_active = true
    AND no.is_verified = true
    AND NOT EXISTS (
      SELECT 1 FROM public.deliveries del
      WHERE del.match_id = dm.id
        AND del.status <> 'cancelled'
    )
  ORDER BY fd.pickup_deadline ASC;
END;
$$;

ALTER FUNCTION public.list_available_delivery_tasks() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.list_available_delivery_tasks() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_available_delivery_tasks() TO authenticated;

-- 4d. Atomic volunteer task claiming (canonical lock order, blocks concurrent double-claim)
CREATE OR REPLACE FUNCTION public.claim_delivery_task(
  p_match_id uuid
)
RETURNS public.deliveries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, internal
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_volunteer public.volunteers%ROWTYPE;
  v_donation_id uuid;
  v_ngo_id uuid;
  v_donation public.food_donations%ROWTYPE;
  v_match public.donation_matches%ROWTYPE;
  v_restaurant_owner uuid;
  v_ngo_owner uuid;
  v_delivery public.deliveries%ROWTYPE;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_caller_id;
  IF NOT FOUND OR v_profile.is_active IS NOT TRUE OR v_profile.role <> 'volunteer' THEN
    RAISE EXCEPTION 'Only active volunteer profiles can claim delivery tasks.';
  END IF;

  SELECT * INTO v_volunteer FROM public.volunteers WHERE profile_id = v_caller_id;
  IF NOT FOUND OR v_volunteer.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'An active volunteer record is required.';
  END IF;
  IF v_volunteer.available IS NOT TRUE THEN
    RAISE EXCEPTION 'Set your volunteer availability to Available before claiming delivery tasks.';
  END IF;

  SELECT dm.donation_id, dm.ngo_id
  INTO v_donation_id, v_ngo_id
  FROM public.donation_matches dm
  WHERE dm.id = p_match_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery task not found.';
  END IF;

  -- Canonical lock order: food_donations -> organizations -> donation_matches -> deliveries
  SELECT * INTO v_donation
  FROM public.food_donations
  WHERE id = v_donation_id
  FOR UPDATE;

  PERFORM 1
  FROM public.organizations
  WHERE id = v_ngo_id
  FOR UPDATE;

  SELECT * INTO v_match
  FROM public.donation_matches
  WHERE id = p_match_id
  FOR UPDATE;

  PERFORM 1
  FROM public.deliveries
  WHERE match_id = p_match_id
  FOR UPDATE;

  IF v_match.status <> 'confirmed' OR v_match.ngo_receipt_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Delivery task is not available until the reserving NGO confirms receipt.';
  END IF;

  IF v_donation.status <> 'reserved' THEN
    RAISE EXCEPTION 'Cannot claim task when donation status is %.', v_donation.status;
  END IF;

  IF v_donation.pickup_deadline <= pg_catalog.now() THEN
    RAISE EXCEPTION 'Cannot claim task after pickup_deadline has passed.';
  END IF;

  IF v_volunteer.max_delivery_meals < v_donation.quantity_meals THEN
    RAISE EXCEPTION 'Donation quantity (% meals) exceeds your max_delivery_meals capacity (%).',
      v_donation.quantity_meals, v_volunteer.max_delivery_meals;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.deliveries d
    WHERE d.match_id = p_match_id
      AND d.status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'This delivery task has already been claimed by a volunteer.';
  END IF;

  INSERT INTO public.deliveries (match_id, volunteer_id, status)
  VALUES (p_match_id, v_volunteer.id, 'assigned')
  RETURNING * INTO v_delivery;

  SELECT owner_id INTO v_restaurant_owner FROM public.organizations WHERE id = v_donation.restaurant_id;
  SELECT owner_id INTO v_ngo_owner FROM public.organizations WHERE id = v_ngo_id;

  PERFORM internal.notify_user(
    v_restaurant_owner,
    'Volunteer Assigned for Pickup',
    pg_catalog.format('Volunteer %s claimed delivery for "%s".', v_profile.full_name, v_donation.food_name)
  );
  PERFORM internal.notify_user(
    v_ngo_owner,
    'Volunteer Assigned to Your Reservation',
    pg_catalog.format('Volunteer %s is assigned to deliver "%s".', v_profile.full_name, v_donation.food_name)
  );

  RETURN v_delivery;
END;
$$;

ALTER FUNCTION public.claim_delivery_task(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.claim_delivery_task(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_delivery_task(uuid) TO authenticated;

-- ============================================================================
-- 5. Volunteer Effort Scoring & 50-Delivery Milestone Certificate Issuance
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sync_delivery_status_upstream()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, internal
AS $$
DECLARE
  v_donation_id uuid;
  v_ngo_id uuid;
  v_donation public.food_donations%ROWTYPE;
  v_restaurant_owner uuid;
  v_ngo_owner uuid;
  v_volunteer public.volunteers%ROWTYPE;
  v_vol_name text;
  v_meal_bonus integer;
  v_timely_bonus integer;
  v_proof_bonus integer;
  v_effort_points integer;
  v_new_count integer;
  v_new_score integer;
  v_new_meals integer;
  v_milestone integer;
  v_cert_code text;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  SELECT dm.donation_id, dm.ngo_id
  INTO v_donation_id, v_ngo_id
  FROM public.donation_matches dm
  WHERE dm.id = NEW.match_id;

  IF v_donation_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_donation FROM public.food_donations WHERE id = v_donation_id;
  SELECT owner_id INTO v_restaurant_owner FROM public.organizations WHERE id = v_donation.restaurant_id;
  SELECT owner_id INTO v_ngo_owner FROM public.organizations WHERE id = v_ngo_id;

  IF NEW.status = 'picked_up' THEN
    UPDATE public.food_donations
    SET status = 'picked_up'
    WHERE id = v_donation_id AND status = 'reserved';

    PERFORM internal.notify_user(
      v_ngo_owner,
      'Food Picked Up',
      pg_catalog.format('"%s" has been picked up from the restaurant.', v_donation.food_name)
    );
  ELSIF NEW.status = 'in_transit' THEN
    UPDATE public.food_donations
    SET status = 'in_transit'
    WHERE id = v_donation_id AND status IN ('reserved', 'picked_up');

    PERFORM internal.notify_user(
      v_ngo_owner,
      'Delivery In Transit',
      pg_catalog.format('"%s" is now in transit to your NGO.', v_donation.food_name)
    );
  ELSIF NEW.status = 'delivered' THEN
    UPDATE public.food_donations
    SET status = 'delivered'
    WHERE id = v_donation_id AND status IN ('reserved', 'picked_up', 'in_transit');

    UPDATE public.donation_matches
    SET status = 'completed'
    WHERE id = NEW.match_id AND status IN ('reserved', 'confirmed');

    -- Award deterministic effort score & track milestone completions
    IF NEW.volunteer_id IS NOT NULL THEN
      SELECT * INTO v_volunteer
      FROM public.volunteers
      WHERE id = NEW.volunteer_id
      FOR UPDATE;

      IF FOUND THEN
        SELECT full_name INTO v_vol_name
        FROM public.profiles
        WHERE id = v_volunteer.profile_id;

        v_meal_bonus := LEAST(
          30,
          GREATEST(2, ((COALESCE(v_donation.quantity_meals, 1) + 9) / 10)::integer * 2)
        );
        v_timely_bonus := CASE
          WHEN NEW.delivery_time IS NOT NULL AND v_donation.pickup_deadline IS NOT NULL AND NEW.delivery_time <= v_donation.pickup_deadline THEN 5
          ELSE 0
        END;
        v_proof_bonus := CASE
          WHEN NEW.proof_image_url IS NOT NULL THEN 5
          ELSE 0
        END;
        v_effort_points := 10 + v_meal_bonus + v_timely_bonus + v_proof_bonus;

        UPDATE public.volunteers
        SET
          effort_score = effort_score + v_effort_points,
          successful_deliveries_count = successful_deliveries_count + 1,
          total_meals_delivered = total_meals_delivered + COALESCE(v_donation.quantity_meals, 0)
        WHERE id = v_volunteer.id
        RETURNING effort_score, successful_deliveries_count, total_meals_delivered
        INTO v_new_score, v_new_count, v_new_meals;

        PERFORM internal.notify_user(
          v_volunteer.profile_id,
          pg_catalog.format('+%s Effort Points Earned', v_effort_points),
          pg_catalog.format(
            'Completed delivery "%s" (%s meals). Total effort score: %s pts (%s/50 toward certificate).',
            v_donation.food_name,
            v_donation.quantity_meals,
            v_new_score,
            LEAST(v_new_count, 50)
          )
        );

        -- Guarantee 50-delivery milestone certificate (and every 50th milestone thereafter)
        IF v_new_count >= 50 THEN
          v_milestone := (v_new_count / 50) * 50;
          IF NOT EXISTS (
            SELECT 1 FROM public.volunteer_certificates vc
            WHERE vc.volunteer_id = v_volunteer.id AND vc.milestone_deliveries = 50
          ) THEN
            v_milestone := 50;
          END IF;

          IF v_new_count % 50 = 0 OR v_milestone = 50 THEN
            v_cert_code := pg_catalog.format(
              'FL-%s-%s',
              v_milestone,
              pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8))
            );

            INSERT INTO public.volunteer_certificates (
              volunteer_id,
              certificate_code,
              milestone_deliveries,
              effort_score_at_issue,
              total_meals_delivered,
              recipient_name
            )
            VALUES (
              v_volunteer.id,
              v_cert_code,
              v_milestone,
              v_new_score,
              v_new_meals,
              COALESCE(v_vol_name, 'FoodLoop Volunteer')
            )
            ON CONFLICT (volunteer_id, milestone_deliveries) DO NOTHING;

            IF FOUND THEN
              PERFORM internal.notify_user(
                v_volunteer.profile_id,
                pg_catalog.format('%s-Delivery Certificate Unlocked!', v_milestone),
                pg_catalog.format(
                  'Congratulations %s! You completed %s successful deliveries and unlocked certificate %s.',
                  COALESCE(v_vol_name, 'Hero'),
                  v_milestone,
                  v_cert_code
                )
              );
            END IF;
          END IF;
        END IF;
      END IF;
    END IF;

    PERFORM internal.notify_user(
      v_restaurant_owner,
      'Food Donation Delivered',
      pg_catalog.format('"%s" (%s meals) was delivered with proof verified.', v_donation.food_name, v_donation.quantity_meals)
    );
    PERFORM internal.notify_user(
      v_ngo_owner,
      'Delivery Completed',
      pg_catalog.format('"%s" (%s meals) has been delivered.', v_donation.food_name, v_donation.quantity_meals)
    );
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.sync_delivery_status_upstream() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.sync_delivery_status_upstream() FROM PUBLIC, anon, authenticated, service_role;
