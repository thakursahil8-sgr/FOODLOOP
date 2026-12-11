-- ============================================================================
-- FoodLoop v3 Migration 003: Hardened RLS, Internal Helpers, Guards & Grants
-- ============================================================================

-- Remove deprecated public trigger helpers & reverse-locking trigger if upgrading
DROP TRIGGER IF EXISTS trg_sync_match_cancellation ON public.donation_matches;
DROP FUNCTION IF EXISTS public.sync_match_cancellation_to_donation();
DROP FUNCTION IF EXISTS public.ngo_active_reserved_meals(uuid);
DROP FUNCTION IF EXISTS public.org_has_active_operations(uuid);
DROP FUNCTION IF EXISTS public.has_active_delivery_for_match(uuid);
DROP FUNCTION IF EXISTS public.is_donation_reservable_for_confirm(uuid);
DROP FUNCTION IF EXISTS public.volunteer_has_active_delivery(uuid);
DROP FUNCTION IF EXISTS public.volunteer_max_active_delivery_meals(uuid);
DROP FUNCTION IF EXISTS public.delivery_proof_object_exists(text);

-- ============================================================================
-- 1. Privilege Detection & Public Non-Recursive RLS Helpers
-- ============================================================================

-- Must remain SECURITY INVOKER so current_user reflects the active DB role
-- ('authenticated', 'anon', 'service_role', 'postgres') and never trusts JWT GUCs.
CREATE OR REPLACE FUNCTION public.is_privileged_db_role()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
  SELECT current_user IN ('postgres', 'supabase_admin', 'service_role');
$$;

CREATE OR REPLACE FUNCTION public.is_active_profile()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'admin'
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_organization(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    JOIN public.profiles p ON p.id = o.owner_id
    WHERE o.id = p_org_id
      AND o.owner_id = auth.uid()
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_verified_ngo_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    JOIN public.profiles p ON p.id = o.owner_id
    WHERE o.owner_id = auth.uid()
      AND p.is_active = true
      AND o.organization_type = 'ngo'
      AND o.is_verified = true
      AND o.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_verified_restaurant_org(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    JOIN public.profiles owner_p ON owner_p.id = o.owner_id
    WHERE o.id = p_org_id
      AND o.organization_type = 'restaurant'
      AND o.is_verified = true
      AND o.is_active = true
      AND owner_p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_restaurant_owner_of_donation(p_donation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.food_donations fd
    JOIN public.organizations o ON o.id = fd.restaurant_id
    JOIN public.profiles p ON p.id = o.owner_id
    WHERE fd.id = p_donation_id
      AND o.owner_id = auth.uid()
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_ngo_owner_of_donation(p_donation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.donation_matches dm
    JOIN public.organizations o ON o.id = dm.ngo_id
    JOIN public.profiles p ON p.id = o.owner_id
    WHERE dm.donation_id = p_donation_id
      AND o.owner_id = auth.uid()
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_volunteer_assigned_to_donation(p_donation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.deliveries d
    JOIN public.donation_matches dm ON dm.id = d.match_id
    JOIN public.volunteers v ON v.id = d.volunteer_id
    JOIN public.profiles p ON p.id = v.profile_id
    WHERE dm.donation_id = p_donation_id
      AND v.profile_id = auth.uid()
      AND v.is_active = true
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_volunteer_assigned_to_match(p_match_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.deliveries d
    JOIN public.volunteers v ON v.id = d.volunteer_id
    JOIN public.profiles p ON p.id = v.profile_id
    WHERE d.match_id = p_match_id
      AND v.profile_id = auth.uid()
      AND v.is_active = true
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_partner_of_volunteer(p_volunteer_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.deliveries d
    JOIN public.donation_matches dm ON dm.id = d.match_id
    JOIN public.food_donations fd ON fd.id = dm.donation_id
    JOIN public.organizations ngo ON ngo.id = dm.ngo_id
    JOIN public.profiles ngo_p ON ngo_p.id = ngo.owner_id
    JOIN public.organizations rest ON rest.id = fd.restaurant_id
    JOIN public.profiles rest_p ON rest_p.id = rest.owner_id
    WHERE d.volunteer_id = p_volunteer_id
      AND (
        (ngo.owner_id = auth.uid() AND ngo_p.is_active = true)
        OR (rest.owner_id = auth.uid() AND rest_p.is_active = true)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_participant_of_match(p_match_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.donation_matches dm
    JOIN public.food_donations fd ON fd.id = dm.donation_id
    JOIN public.organizations ngo ON ngo.id = dm.ngo_id
    JOIN public.profiles ngo_p ON ngo_p.id = ngo.owner_id
    JOIN public.organizations rest ON rest.id = fd.restaurant_id
    JOIN public.profiles rest_p ON rest_p.id = rest.owner_id
    WHERE dm.id = p_match_id
      AND (
        (ngo.owner_id = auth.uid() AND ngo_p.is_active = true)
        OR (rest.owner_id = auth.uid() AND rest_p.is_active = true)
      )
  );
$$;

-- Explicit ownership & least-privilege EXECUTE grants for public RLS helpers
ALTER FUNCTION public.is_active_profile() OWNER TO postgres;
ALTER FUNCTION public.current_user_role() OWNER TO postgres;
ALTER FUNCTION public.is_admin() OWNER TO postgres;
ALTER FUNCTION public.owns_organization(uuid) OWNER TO postgres;
ALTER FUNCTION public.is_verified_ngo_owner() OWNER TO postgres;
ALTER FUNCTION public.is_verified_restaurant_org(uuid) OWNER TO postgres;
ALTER FUNCTION public.is_restaurant_owner_of_donation(uuid) OWNER TO postgres;
ALTER FUNCTION public.is_ngo_owner_of_donation(uuid) OWNER TO postgres;
ALTER FUNCTION public.is_volunteer_assigned_to_donation(uuid) OWNER TO postgres;
ALTER FUNCTION public.is_volunteer_assigned_to_match(uuid) OWNER TO postgres;
ALTER FUNCTION public.is_partner_of_volunteer(uuid) OWNER TO postgres;
ALTER FUNCTION public.is_participant_of_match(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.is_privileged_db_role() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_active_profile() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.owns_organization(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_verified_ngo_owner() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_verified_restaurant_org(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_restaurant_owner_of_donation(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_ngo_owner_of_donation(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_volunteer_assigned_to_donation(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_volunteer_assigned_to_match(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_partner_of_volunteer(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_participant_of_match(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Only functions called by SECURITY INVOKER triggers during service_role writes
-- receive service_role EXECUTE (never blindly granted to all helpers).
GRANT EXECUTE ON FUNCTION public.is_privileged_db_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.is_active_profile() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.owns_organization(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_verified_ngo_owner() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_verified_restaurant_org(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_restaurant_owner_of_donation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_ngo_owner_of_donation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_volunteer_assigned_to_donation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_volunteer_assigned_to_match(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_partner_of_volunteer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_participant_of_match(uuid) TO authenticated;

-- ============================================================================
-- 2. Protected internal.* Helpers (Non-PostgREST Schema)
-- ============================================================================

-- Reads only the caller's own email from auth.users (never takes an arbitrary UUID)
CREATE OR REPLACE FUNCTION internal.get_authenticated_user_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, auth, public
AS $$
  SELECT u.email FROM auth.users u WHERE u.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION internal.ngo_active_reserved_meals(p_ngo_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COALESCE(SUM(fd.quantity_meals), 0)::integer
  FROM public.donation_matches dm
  JOIN public.food_donations fd ON fd.id = dm.donation_id
  WHERE dm.ngo_id = p_ngo_id
    AND dm.status IN ('reserved', 'confirmed')
    AND fd.status IN ('reserved', 'picked_up', 'in_transit');
$$;

CREATE OR REPLACE FUNCTION internal.org_has_active_operations(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT (
    EXISTS (
      SELECT 1 FROM public.food_donations fd
      WHERE fd.restaurant_id = p_org_id
        AND fd.status IN ('available', 'reserved', 'picked_up', 'in_transit')
    )
    OR EXISTS (
      SELECT 1 FROM public.donation_matches dm
      JOIN public.food_donations fd ON fd.id = dm.donation_id
      WHERE dm.ngo_id = p_org_id
        AND dm.status IN ('reserved', 'confirmed')
        AND fd.status IN ('reserved', 'picked_up', 'in_transit')
    )
  );
$$;

CREATE OR REPLACE FUNCTION internal.is_donation_reservable_for_confirm(p_donation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.food_donations fd
    WHERE fd.id = p_donation_id
      AND fd.status = 'reserved'
      AND fd.pickup_deadline > pg_catalog.now()
  );
$$;

CREATE OR REPLACE FUNCTION internal.volunteer_has_active_delivery(p_volunteer_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.deliveries d
    WHERE d.volunteer_id = p_volunteer_id
      AND d.status IN ('assigned', 'en_route_pickup', 'picked_up', 'in_transit')
  );
$$;

CREATE OR REPLACE FUNCTION internal.volunteer_max_active_delivery_meals(p_volunteer_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COALESCE(MAX(fd.quantity_meals), 0)::integer
  FROM public.deliveries d
  JOIN public.donation_matches dm ON dm.id = d.match_id
  JOIN public.food_donations fd ON fd.id = dm.donation_id
  WHERE d.volunteer_id = p_volunteer_id
    AND d.status IN ('assigned', 'en_route_pickup', 'picked_up', 'in_transit');
$$;

CREATE OR REPLACE FUNCTION internal.donation_image_object_exists(p_object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, storage
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM storage.objects obj
    WHERE obj.bucket_id = 'donation-images'
      AND obj.name = p_object_name
  );
$$;

CREATE OR REPLACE FUNCTION internal.delivery_proof_object_exists(p_object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, storage
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM storage.objects obj
    WHERE obj.bucket_id = 'delivery-proofs'
      AND obj.name = p_object_name
  );
$$;

-- Canonical lock-ordered validation for delivery insertion (food_donations -> organizations -> donation_matches -> deliveries)
CREATE OR REPLACE FUNCTION internal.validate_and_lock_delivery_dispatch(
  p_match_id uuid,
  p_volunteer_id uuid,
  p_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_donation_id uuid;
  v_ngo_id uuid;
  v_donation public.food_donations%ROWTYPE;
  v_match public.donation_matches%ROWTYPE;
  v_volunteer public.volunteers%ROWTYPE;
  v_vol_profile_active boolean;
BEGIN
  IF p_status <> 'assigned' THEN
    RAISE EXCEPTION 'New deliveries must start with status = assigned (got %).', p_status;
  END IF;

  IF p_volunteer_id IS NULL THEN
    RAISE EXCEPTION 'New deliveries require a non-null volunteer_id.';
  END IF;

  SELECT dm.donation_id, dm.ngo_id
  INTO v_donation_id, v_ngo_id
  FROM public.donation_matches dm
  WHERE dm.id = p_match_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target donation_match (%) not found.', p_match_id;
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

  IF v_match.status NOT IN ('reserved', 'confirmed') THEN
    RAISE EXCEPTION 'Cannot dispatch delivery for match with status %.', v_match.status;
  END IF;

  IF v_donation.status <> 'reserved' THEN
    RAISE EXCEPTION 'Cannot dispatch delivery when food donation status is %.', v_donation.status;
  END IF;

  IF v_donation.pickup_deadline <= pg_catalog.now() THEN
    RAISE EXCEPTION 'Cannot dispatch delivery after pickup_deadline has passed.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.deliveries d
    WHERE d.match_id = p_match_id
      AND d.status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'An active delivery is already assigned for this match.';
  END IF;

  SELECT * INTO v_volunteer
  FROM public.volunteers
  WHERE id = p_volunteer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Volunteer (%) not found.', p_volunteer_id;
  END IF;

  SELECT p.is_active INTO v_vol_profile_active
  FROM public.profiles p
  WHERE p.id = v_volunteer.profile_id;

  IF v_volunteer.is_active IS NOT TRUE
     OR v_volunteer.available IS NOT TRUE
     OR v_vol_profile_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Assigned volunteer must be active and available.';
  END IF;

  IF v_volunteer.max_delivery_meals < v_donation.quantity_meals THEN
    RAISE EXCEPTION 'Volunteer max_delivery_meals (%) is below donation quantity (%).',
      v_volunteer.max_delivery_meals, v_donation.quantity_meals;
  END IF;
END;
$$;

ALTER FUNCTION internal.get_authenticated_user_email() OWNER TO postgres;
ALTER FUNCTION internal.ngo_active_reserved_meals(uuid) OWNER TO postgres;
ALTER FUNCTION internal.org_has_active_operations(uuid) OWNER TO postgres;
ALTER FUNCTION internal.is_donation_reservable_for_confirm(uuid) OWNER TO postgres;
ALTER FUNCTION internal.volunteer_has_active_delivery(uuid) OWNER TO postgres;
ALTER FUNCTION internal.volunteer_max_active_delivery_meals(uuid) OWNER TO postgres;
ALTER FUNCTION internal.donation_image_object_exists(text) OWNER TO postgres;
ALTER FUNCTION internal.delivery_proof_object_exists(text) OWNER TO postgres;
ALTER FUNCTION internal.validate_and_lock_delivery_dispatch(uuid, uuid, text) OWNER TO postgres;

REVOKE ALL ON FUNCTION internal.get_authenticated_user_email() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.ngo_active_reserved_meals(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.org_has_active_operations(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.is_donation_reservable_for_confirm(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.volunteer_has_active_delivery(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.volunteer_max_active_delivery_meals(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.donation_image_object_exists(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.delivery_proof_object_exists(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.validate_and_lock_delivery_dispatch(uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION internal.get_authenticated_user_email() TO authenticated;
GRANT EXECUTE ON FUNCTION internal.ngo_active_reserved_meals(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION internal.org_has_active_operations(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.is_donation_reservable_for_confirm(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.volunteer_has_active_delivery(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.volunteer_max_active_delivery_meals(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.donation_image_object_exists(text) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.delivery_proof_object_exists(text) TO authenticated;
GRANT EXECUTE ON FUNCTION internal.validate_and_lock_delivery_dispatch(uuid, uuid, text) TO authenticated, service_role;

-- ============================================================================
-- 3. SECURITY INVOKER Mutation & State-Transition Guard Triggers
-- ============================================================================

-- 3a. Profiles: verify auth.users.email on INSERT; lock sensitive fields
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
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT v_privileged THEN
      IF NEW.role = 'admin' THEN
        RAISE EXCEPTION 'Unauthorized: cannot self-assign admin role.';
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

REVOKE ALL ON FUNCTION public.guard_profile_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_profile_mutation ON public.profiles;
CREATE TRIGGER trg_guard_profile_mutation
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_mutation();

-- 3b. Organizations: lock ownership, type, verification, and operational capacity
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

REVOKE ALL ON FUNCTION public.guard_organization_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_organization_mutation ON public.organizations;
CREATE TRIGGER trg_guard_organization_mutation
  BEFORE INSERT OR UPDATE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_organization_mutation();

-- 3c. Volunteers: protect reliability_score, profile_id, and active delivery capacity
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

REVOKE ALL ON FUNCTION public.guard_volunteer_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_volunteer_mutation ON public.volunteers;
CREATE TRIGGER trg_guard_volunteer_mutation
  BEFORE INSERT OR UPDATE ON public.volunteers
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_volunteer_mutation();

-- 3d. Food donations: validate image_url path/ownership & lock post-reservation edits
CREATE OR REPLACE FUNCTION public.guard_food_donation_mutation()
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

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'available' THEN
      RAISE EXCEPTION 'New donations must be created with status = available.';
    END IF;
    IF NEW.pickup_deadline <= pg_catalog.now() THEN
      RAISE EXCEPTION 'pickup_deadline must be in the future.';
    END IF;
    IF NEW.image_url IS NOT NULL THEN
      IF pg_catalog.strpos(NEW.image_url, '..') > 0
         OR NEW.image_url !~* ('^' || NEW.restaurant_id::text || '/' || NEW.id::text || '/[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.(jpg|jpeg|png|webp)$') THEN
        RAISE EXCEPTION 'image_url must follow canonical path <restaurant_id>/<donation_id>/<filename>.(jpg|jpeg|png|webp).';
      END IF;
      IF NOT internal.donation_image_object_exists(NEW.image_url) THEN
        RAISE EXCEPTION 'Referenced image_url does not exist in donation-images storage bucket.';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Unauthorized: donation id is immutable.';
    END IF;
    IF NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id THEN
      RAISE EXCEPTION 'Unauthorized: restaurant_id cannot be changed.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;

    IF OLD.status <> 'available' THEN
      RAISE EXCEPTION 'Cannot modify food donation after it leaves available status (current: %).', OLD.status;
    END IF;

    IF NEW.status NOT IN ('available', 'cancelled') THEN
      RAISE EXCEPTION 'Unauthorized status transition: restaurants cannot directly set status to %.', NEW.status;
    END IF;

    IF NEW.image_url IS NOT NULL THEN
      IF pg_catalog.strpos(NEW.image_url, '..') > 0
         OR NEW.image_url !~* ('^' || OLD.restaurant_id::text || '/' || OLD.id::text || '/[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.(jpg|jpeg|png|webp)$') THEN
        RAISE EXCEPTION 'image_url must follow canonical path <restaurant_id>/<donation_id>/<filename>.(jpg|jpeg|png|webp).';
      END IF;
      IF NOT internal.donation_image_object_exists(NEW.image_url) THEN
        RAISE EXCEPTION 'Referenced image_url does not exist in donation-images storage bucket.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_food_donation_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_food_donation_mutation ON public.food_donations;
CREATE TRIGGER trg_guard_food_donation_mutation
  BEFORE INSERT OR UPDATE ON public.food_donations
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_food_donation_mutation();

-- 3e. Donation matches: lock fields; direct cancellation routed via canonical RPC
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
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NEW.status = 'cancelled' THEN
        RAISE EXCEPTION 'Active reservations must be cancelled via cancel_donation_reservation(match_id) for atomic locking.';
      END IF;

      IF public.owns_organization(OLD.ngo_id) THEN
        IF NOT (OLD.status = 'suggested' AND NEW.status = 'declined') THEN
          RAISE EXCEPTION 'Unauthorized NGO match transition from % to %.', OLD.status, NEW.status;
        END IF;
      ELSIF public.is_restaurant_owner_of_donation(OLD.donation_id) THEN
        IF OLD.status = 'reserved' AND NEW.status = 'confirmed' THEN
          IF NOT internal.is_donation_reservable_for_confirm(OLD.donation_id) THEN
            RAISE EXCEPTION 'Cannot confirm match: donation is not in reserved status or pickup deadline passed.';
          END IF;
        ELSE
          RAISE EXCEPTION 'Unauthorized restaurant match transition from % to %.', OLD.status, NEW.status;
        END IF;
      ELSE
        RAISE EXCEPTION 'Unauthorized match update.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_donation_match_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_donation_match_mutation ON public.donation_matches;
CREATE TRIGGER trg_guard_donation_match_mutation
  BEFORE UPDATE ON public.donation_matches
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_donation_match_mutation();

-- 3f. Deliveries: INSERT validation (canonical lock order) + sequential UPDATE guards
CREATE OR REPLACE FUNCTION public.validate_delivery_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, internal
AS $$
BEGIN
  PERFORM internal.validate_and_lock_delivery_dispatch(NEW.match_id, NEW.volunteer_id, NEW.status);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_delivery_insert() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_validate_delivery_insert ON public.deliveries;
CREATE TRIGGER trg_validate_delivery_insert
  BEFORE INSERT ON public.deliveries
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_delivery_insert();

CREATE OR REPLACE FUNCTION public.guard_delivery_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, internal
AS $$
DECLARE
  v_privileged boolean := public.is_privileged_db_role();
  v_is_admin boolean := public.is_admin();
  v_valid boolean := false;
BEGIN
  IF v_privileged OR v_is_admin THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Unauthorized: delivery id is immutable.';
    END IF;
    IF NEW.match_id IS DISTINCT FROM OLD.match_id THEN
      RAISE EXCEPTION 'Unauthorized: match_id cannot be changed.';
    END IF;
    IF NEW.volunteer_id IS DISTINCT FROM OLD.volunteer_id THEN
      RAISE EXCEPTION 'Unauthorized: volunteer_id cannot be reassigned by volunteer.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;

    -- Strict sequential lifecycle (no skipping en_route_pickup or in_transit)
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      v_valid := (
        (OLD.status = 'assigned' AND NEW.status IN ('en_route_pickup', 'cancelled'))
        OR (OLD.status = 'en_route_pickup' AND NEW.status IN ('picked_up', 'cancelled'))
        OR (OLD.status = 'picked_up' AND NEW.status = 'in_transit')
        OR (OLD.status = 'in_transit' AND NEW.status = 'delivered')
      );

      IF NOT v_valid THEN
        RAISE EXCEPTION 'Invalid delivery status transition from % to %.', OLD.status, NEW.status;
      END IF;
    END IF;

    IF OLD.status IN ('picked_up', 'in_transit', 'delivered')
       AND NEW.pickup_time IS DISTINCT FROM OLD.pickup_time THEN
      RAISE EXCEPTION 'Unauthorized: pickup_time cannot be modified after pickup.';
    END IF;

    IF NEW.status IN ('picked_up', 'in_transit', 'delivered') AND NEW.pickup_time IS NULL THEN
      RAISE EXCEPTION 'pickup_time is required for delivery status %.', NEW.status;
    END IF;

    IF OLD.status = 'delivered' THEN
      RAISE EXCEPTION 'Delivered records are finalized and immutable.';
    END IF;

    IF NEW.proof_image_url IS NOT NULL THEN
      IF pg_catalog.strpos(NEW.proof_image_url, '..') > 0
         OR NEW.proof_image_url !~* ('^' || OLD.id::text || '/[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.(jpg|jpeg|png|webp)$') THEN
        RAISE EXCEPTION 'proof_image_url must follow canonical path <delivery_id>/<filename>.(jpg|jpeg|png|webp).';
      END IF;
      IF NOT internal.delivery_proof_object_exists(NEW.proof_image_url) THEN
        RAISE EXCEPTION 'Referenced proof_image_url does not exist in delivery-proofs storage bucket.';
      END IF;
    END IF;

    IF NEW.status = 'delivered' THEN
      IF NEW.delivery_time IS NULL THEN
        RAISE EXCEPTION 'delivery_time is required to mark a delivery as delivered.';
      END IF;
      IF NEW.delivery_time < NEW.pickup_time THEN
        RAISE EXCEPTION 'delivery_time cannot precede pickup_time.';
      END IF;
      IF NEW.proof_image_url IS NULL THEN
        RAISE EXCEPTION 'proof_image_url is required to mark a delivery as delivered.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_delivery_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_delivery_mutation ON public.deliveries;
CREATE TRIGGER trg_guard_delivery_mutation
  BEFORE UPDATE ON public.deliveries
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_delivery_mutation();

-- 3g. Sync delivery lifecycle transitions to food_donations & donation_matches
CREATE OR REPLACE FUNCTION public.sync_delivery_status_upstream()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_donation_id uuid;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  SELECT dm.donation_id INTO v_donation_id
  FROM public.donation_matches dm
  WHERE dm.id = NEW.match_id;

  IF v_donation_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'picked_up' THEN
    UPDATE public.food_donations
    SET status = 'picked_up'
    WHERE id = v_donation_id AND status = 'reserved';
  ELSIF NEW.status = 'in_transit' THEN
    UPDATE public.food_donations
    SET status = 'in_transit'
    WHERE id = v_donation_id AND status IN ('reserved', 'picked_up');
  ELSIF NEW.status = 'delivered' THEN
    UPDATE public.food_donations
    SET status = 'delivered'
    WHERE id = v_donation_id AND status IN ('reserved', 'picked_up', 'in_transit');

    UPDATE public.donation_matches
    SET status = 'completed'
    WHERE id = NEW.match_id AND status IN ('reserved', 'confirmed');
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.sync_delivery_status_upstream() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.sync_delivery_status_upstream() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_sync_delivery_status_upstream ON public.deliveries;
CREATE TRIGGER trg_sync_delivery_status_upstream
  AFTER UPDATE OF status ON public.deliveries
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_delivery_status_upstream();

-- 3h. Notifications: defense-in-depth trigger alongside column-level UPDATE (is_read) grant
CREATE OR REPLACE FUNCTION public.guard_notification_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF public.is_privileged_db_role() OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.message IS DISTINCT FROM OLD.message
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Unauthorized: only is_read may be updated on notifications.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_notification_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_notification_mutation ON public.notifications;
CREATE TRIGGER trg_guard_notification_mutation
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_notification_mutation();

-- ============================================================================
-- 4. Enable RLS & Reset Least-Privilege Table Grants
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.organizations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.volunteers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.food_donations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.donation_matches FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.deliveries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.notifications FROM PUBLIC, anon, authenticated;

-- Least-privilege table grants (zero DELETE grants for authenticated; preserves history)
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.organizations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.volunteers TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.food_donations TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.donation_matches TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.deliveries TO authenticated;
GRANT SELECT, UPDATE (is_read) ON TABLE public.notifications TO authenticated;

-- ============================================================================
-- 5. Row Level Security Policies (Non-Recursive, Active-Profile Enforced)
-- ============================================================================

-- 5.1 profiles
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((id = auth.uid() AND is_active = true) OR public.is_admin());

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid() AND role IN ('restaurant', 'ngo', 'volunteer'));

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((id = auth.uid() AND is_active = true) OR public.is_admin())
  WITH CHECK ((id = auth.uid() AND is_active = true) OR public.is_admin());

-- 5.2 organizations
DROP POLICY IF EXISTS "organizations_select_verified_or_owner" ON public.organizations;
CREATE POLICY "organizations_select_verified_or_owner"
  ON public.organizations FOR SELECT
  TO authenticated
  USING (
    public.owns_organization(id)
    OR (is_verified = true AND is_active = true)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "organizations_insert_owner" ON public.organizations;
CREATE POLICY "organizations_insert_owner"
  ON public.organizations FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND public.is_active_profile()
    AND is_verified = false
    AND is_active = true
    AND (
      (organization_type = 'restaurant' AND public.current_user_role() = 'restaurant')
      OR (organization_type = 'ngo' AND public.current_user_role() = 'ngo')
    )
  );

DROP POLICY IF EXISTS "organizations_update_owner_or_admin" ON public.organizations;
CREATE POLICY "organizations_update_owner_or_admin"
  ON public.organizations FOR UPDATE
  TO authenticated
  USING (public.owns_organization(id) OR public.is_admin())
  WITH CHECK (public.owns_organization(id) OR public.is_admin());

-- 5.3 volunteers
DROP POLICY IF EXISTS "volunteers_select_self_or_partner" ON public.volunteers;
CREATE POLICY "volunteers_select_self_or_partner"
  ON public.volunteers FOR SELECT
  TO authenticated
  USING (
    (profile_id = auth.uid() AND public.is_active_profile())
    OR public.is_admin()
    OR public.is_partner_of_volunteer(id)
  );

DROP POLICY IF EXISTS "volunteers_insert_self" ON public.volunteers;
CREATE POLICY "volunteers_insert_self"
  ON public.volunteers FOR INSERT
  TO authenticated
  WITH CHECK (
    profile_id = auth.uid()
    AND public.is_active_profile()
    AND public.current_user_role() = 'volunteer'
  );

DROP POLICY IF EXISTS "volunteers_update_self_or_admin" ON public.volunteers;
CREATE POLICY "volunteers_update_self_or_admin"
  ON public.volunteers FOR UPDATE
  TO authenticated
  USING ((profile_id = auth.uid() AND is_active = true AND public.is_active_profile()) OR public.is_admin())
  WITH CHECK ((profile_id = auth.uid() AND public.is_active_profile()) OR public.is_admin());

-- 5.4 food_donations
DROP POLICY IF EXISTS "food_donations_select_scoped" ON public.food_donations;
CREATE POLICY "food_donations_select_scoped"
  ON public.food_donations FOR SELECT
  TO authenticated
  USING (
    public.owns_organization(restaurant_id)
    OR public.is_admin()
    OR (
      status = 'available'
      AND donor_safety_confirmed = true
      AND pickup_deadline > pg_catalog.now()
      AND public.is_verified_restaurant_org(restaurant_id)
      AND public.is_verified_ngo_owner()
    )
    OR public.is_ngo_owner_of_donation(id)
    OR public.is_volunteer_assigned_to_donation(id)
  );

DROP POLICY IF EXISTS "food_donations_insert_restaurant" ON public.food_donations;
CREATE POLICY "food_donations_insert_restaurant"
  ON public.food_donations FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (
      public.owns_organization(restaurant_id)
      AND public.is_verified_restaurant_org(restaurant_id)
      AND status = 'available'
    )
  );

DROP POLICY IF EXISTS "food_donations_update_restaurant_or_admin" ON public.food_donations;
CREATE POLICY "food_donations_update_restaurant_or_admin"
  ON public.food_donations FOR UPDATE
  TO authenticated
  USING (public.owns_organization(restaurant_id) OR public.is_admin())
  WITH CHECK (public.owns_organization(restaurant_id) OR public.is_admin());

-- 5.5 donation_matches
DROP POLICY IF EXISTS "donation_matches_select_participants" ON public.donation_matches;
CREATE POLICY "donation_matches_select_participants"
  ON public.donation_matches FOR SELECT
  TO authenticated
  USING (
    public.owns_organization(ngo_id)
    OR public.is_restaurant_owner_of_donation(donation_id)
    OR public.is_volunteer_assigned_to_match(id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "donation_matches_update_participants" ON public.donation_matches;
CREATE POLICY "donation_matches_update_participants"
  ON public.donation_matches FOR UPDATE
  TO authenticated
  USING (
    public.owns_organization(ngo_id)
    OR public.is_restaurant_owner_of_donation(donation_id)
    OR public.is_admin()
  )
  WITH CHECK (
    public.owns_organization(ngo_id)
    OR public.is_restaurant_owner_of_donation(donation_id)
    OR public.is_admin()
  );

-- 5.6 deliveries
DROP POLICY IF EXISTS "deliveries_select_participants" ON public.deliveries;
CREATE POLICY "deliveries_select_participants"
  ON public.deliveries FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.volunteers v
      WHERE v.id = deliveries.volunteer_id
        AND v.profile_id = auth.uid()
        AND v.is_active = true
        AND public.is_active_profile()
    )
    OR public.is_participant_of_match(match_id)
  );

DROP POLICY IF EXISTS "deliveries_update_assigned_volunteer_or_admin" ON public.deliveries;
CREATE POLICY "deliveries_update_assigned_volunteer_or_admin"
  ON public.deliveries FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.volunteers v
      WHERE v.id = deliveries.volunteer_id
        AND v.profile_id = auth.uid()
        AND v.is_active = true
        AND public.is_active_profile()
    )
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.volunteers v
      WHERE v.id = deliveries.volunteer_id
        AND v.profile_id = auth.uid()
        AND v.is_active = true
        AND public.is_active_profile()
    )
  );

-- 5.7 notifications
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  TO authenticated
  USING ((user_id = auth.uid() AND public.is_active_profile()) OR public.is_admin());

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING ((user_id = auth.uid() AND public.is_active_profile()) OR public.is_admin())
  WITH CHECK ((user_id = auth.uid() AND public.is_active_profile()) OR public.is_admin());
