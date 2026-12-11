-- ============================================================================
-- FoodLoop Corrected Migration 003: Hardened RLS, State Guards & Grants
-- ============================================================================

-- ============================================================================
-- 1. Secure Helper Functions (non-recursive, restricted execution)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_service_or_postgres()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    current_user IN ('postgres', 'supabase_admin')
    OR COALESCE((current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '') = 'service_role'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_organization(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.id = p_org_id
      AND o.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_verified_ngo_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.owner_id = auth.uid()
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
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.id = p_org_id
      AND o.organization_type = 'restaurant'
      AND o.is_verified = true
      AND o.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_restaurant_owner_of_donation(p_donation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.food_donations fd
    JOIN public.organizations o ON o.id = fd.restaurant_id
    WHERE fd.id = p_donation_id
      AND o.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_ngo_owner_of_donation(p_donation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.donation_matches dm
    JOIN public.organizations o ON o.id = dm.ngo_id
    WHERE dm.donation_id = p_donation_id
      AND o.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_volunteer_assigned_to_donation(p_donation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.deliveries d
    JOIN public.donation_matches dm ON dm.id = d.match_id
    JOIN public.volunteers v ON v.id = d.volunteer_id
    WHERE dm.donation_id = p_donation_id
      AND v.profile_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_volunteer_assigned_to_match(p_match_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.deliveries d
    JOIN public.volunteers v ON v.id = d.volunteer_id
    WHERE d.match_id = p_match_id
      AND v.profile_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_partner_of_volunteer(p_volunteer_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.deliveries d
    JOIN public.donation_matches dm ON dm.id = d.match_id
    JOIN public.food_donations fd ON fd.id = dm.donation_id
    JOIN public.organizations ngo ON ngo.id = dm.ngo_id
    JOIN public.organizations rest ON rest.id = fd.restaurant_id
    WHERE d.volunteer_id = p_volunteer_id
      AND (ngo.owner_id = auth.uid() OR rest.owner_id = auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_participant_of_match(p_match_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.donation_matches dm
    JOIN public.food_donations fd ON fd.id = dm.donation_id
    JOIN public.organizations ngo ON ngo.id = dm.ngo_id
    JOIN public.organizations rest ON rest.id = fd.restaurant_id
    WHERE dm.id = p_match_id
      AND (ngo.owner_id = auth.uid() OR rest.owner_id = auth.uid())
  );
$$;

-- Restrict helper execution strictly to authenticated users
REVOKE ALL ON FUNCTION public.is_service_or_postgres() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.owns_organization(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_verified_ngo_owner() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_verified_restaurant_org(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_restaurant_owner_of_donation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_ngo_owner_of_donation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_volunteer_assigned_to_donation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_volunteer_assigned_to_match(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_partner_of_volunteer(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_participant_of_match(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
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
-- 2. Mutation & State-Transition Guard Triggers
-- ============================================================================

-- 2a. Profiles: prevent privilege escalation & lock role changes
CREATE OR REPLACE FUNCTION public.guard_profile_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_service_or_postgres() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role = 'admin' THEN
      RAISE EXCEPTION 'Unauthorized: cannot self-assign admin role.';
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
    IF NEW.role IS DISTINCT FROM OLD.role AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Unauthorized: only administrators may change profile roles.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
    IF EXISTS (
      SELECT 1 FROM public.organizations o
      WHERE o.owner_id = OLD.id
        AND NEW.role <> 'admin'
        AND o.organization_type <> NEW.role
    ) THEN
      RAISE EXCEPTION 'Cannot change profile role while owning an organization of another type.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.volunteers v
      WHERE v.profile_id = OLD.id
        AND NEW.role NOT IN ('volunteer', 'admin')
    ) THEN
      RAISE EXCEPTION 'Cannot change profile role away from volunteer while a volunteer record exists.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_mutation ON public.profiles;
CREATE TRIGGER trg_guard_profile_mutation
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_mutation();

-- 2b. Organizations: prevent self-verification by non-admins
CREATE OR REPLACE FUNCTION public.guard_organization_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_service_or_postgres() OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.is_verified := false;
    NEW.is_active := true;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.is_verified IS DISTINCT FROM OLD.is_verified THEN
      RAISE EXCEPTION 'Unauthorized: only administrators may change organization verification status.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_organization_verification ON public.organizations;
CREATE TRIGGER trg_guard_organization_verification
  BEFORE INSERT OR UPDATE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_organization_verification();

-- 2c. Volunteers: prevent volunteers from altering reliability_score or profile_id
CREATE OR REPLACE FUNCTION public.guard_volunteer_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_service_or_postgres() OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.reliability_score := 5.00;
    NEW.is_active := true;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.profile_id IS DISTINCT FROM OLD.profile_id THEN
      RAISE EXCEPTION 'Unauthorized: volunteer profile_id cannot be changed.';
    END IF;
    IF NEW.reliability_score IS DISTINCT FROM OLD.reliability_score THEN
      RAISE EXCEPTION 'Unauthorized: volunteers cannot modify reliability_score.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_volunteer_mutation ON public.volunteers;
CREATE TRIGGER trg_guard_volunteer_mutation
  BEFORE INSERT OR UPDATE ON public.volunteers
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_volunteer_mutation();

-- 2d. Food donations: prevent restaurants from marking delivered or tampering post-reservation
CREATE OR REPLACE FUNCTION public.guard_food_donation_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_service_or_postgres() OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'available' THEN
      RAISE EXCEPTION 'New donations must be created with status = available.';
    END IF;
    IF NEW.pickup_deadline <= now() THEN
      RAISE EXCEPTION 'pickup_deadline must be in the future.';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id THEN
      RAISE EXCEPTION 'Unauthorized: restaurant_id cannot be changed.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;

    -- Restaurant owners may only edit/cancel while status = available
    IF OLD.status <> 'available' THEN
      RAISE EXCEPTION 'Cannot modify food donation after it leaves available status (current: %).', OLD.status;
    END IF;

    IF NEW.status NOT IN ('available', 'cancelled') THEN
      RAISE EXCEPTION 'Unauthorized status transition: restaurants cannot directly set status to %.', NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_food_donation_mutation ON public.food_donations;
CREATE TRIGGER trg_guard_food_donation_mutation
  BEFORE INSERT OR UPDATE ON public.food_donations
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_food_donation_mutation();

-- 2e. Donation matches: lock ownership/references/scores and enforce valid transitions
CREATE OR REPLACE FUNCTION public.guard_donation_match_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_service_or_postgres() OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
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
      IF public.owns_organization(OLD.ngo_id) THEN
        IF NOT (
          (OLD.status = 'suggested' AND NEW.status = 'declined')
          OR (OLD.status = 'reserved' AND NEW.status = 'cancelled')
        ) THEN
          RAISE EXCEPTION 'Unauthorized NGO match transition from % to %.', OLD.status, NEW.status;
        END IF;
      ELSIF public.is_restaurant_owner_of_donation(OLD.donation_id) THEN
        IF NOT (
          (OLD.status = 'reserved' AND NEW.status IN ('confirmed', 'cancelled'))
        ) THEN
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

DROP TRIGGER IF EXISTS trg_guard_donation_match_mutation ON public.donation_matches;
CREATE TRIGGER trg_guard_donation_match_mutation
  BEFORE UPDATE ON public.donation_matches
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_donation_match_mutation();

-- 2e-bis. Re-open donation if an active reservation is cancelled prior to pickup
CREATE OR REPLACE FUNCTION public.sync_match_cancellation_to_donation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status IN ('reserved', 'confirmed') AND NEW.status = 'cancelled' THEN
    UPDATE public.food_donations
    SET status = CASE
      WHEN pickup_deadline > now() THEN 'available'
      ELSE 'expired'
    END
    WHERE id = NEW.donation_id
      AND status = 'reserved';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_match_cancellation ON public.donation_matches;
CREATE TRIGGER trg_sync_match_cancellation
  AFTER UPDATE OF status ON public.donation_matches
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_match_cancellation_to_donation();

-- 2f. Deliveries: enforce strict volunteer state transitions & proof requirement
CREATE OR REPLACE FUNCTION public.guard_delivery_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_valid boolean := false;
BEGIN
  IF public.is_service_or_postgres() OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.match_id IS DISTINCT FROM OLD.match_id THEN
      RAISE EXCEPTION 'Unauthorized: match_id cannot be changed.';
    END IF;
    IF NEW.volunteer_id IS DISTINCT FROM OLD.volunteer_id THEN
      RAISE EXCEPTION 'Unauthorized: volunteer_id cannot be reassigned by volunteer.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: created_at is immutable.';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      v_valid := (
        (OLD.status = 'assigned' AND NEW.status IN ('en_route_pickup', 'picked_up', 'cancelled'))
        OR (OLD.status = 'en_route_pickup' AND NEW.status IN ('picked_up', 'cancelled'))
        OR (OLD.status = 'picked_up' AND NEW.status IN ('in_transit', 'delivered'))
        OR (OLD.status = 'in_transit' AND NEW.status = 'delivered')
      );

      IF NOT v_valid THEN
        RAISE EXCEPTION 'Invalid delivery status transition from % to %.', OLD.status, NEW.status;
      END IF;
    END IF;

    IF NEW.status IN ('picked_up', 'in_transit', 'delivered') AND NEW.pickup_time IS NULL THEN
      RAISE EXCEPTION 'pickup_time is required before setting delivery status to %.', NEW.status;
    END IF;

    IF NEW.status = 'delivered' THEN
      IF NEW.delivery_time IS NULL THEN
        RAISE EXCEPTION 'delivery_time is required to mark a delivery as delivered.';
      END IF;
      IF NEW.proof_image_url IS NULL OR length(trim(NEW.proof_image_url)) = 0 THEN
        RAISE EXCEPTION 'proof_image_url is required to mark a delivery as delivered.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_delivery_mutation ON public.deliveries;
CREATE TRIGGER trg_guard_delivery_mutation
  BEFORE UPDATE ON public.deliveries
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_delivery_mutation();

-- 2g. Sync delivery lifecycle transitions to food_donations & donation_matches
CREATE OR REPLACE FUNCTION public.sync_delivery_status_upstream()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

DROP TRIGGER IF EXISTS trg_sync_delivery_status_upstream ON public.deliveries;
CREATE TRIGGER trg_sync_delivery_status_upstream
  AFTER UPDATE OF status ON public.deliveries
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_delivery_status_upstream();

-- 2h. Notifications: users may only toggle is_read on their own notifications
CREATE OR REPLACE FUNCTION public.guard_notification_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_service_or_postgres() OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.message IS DISTINCT FROM OLD.message
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Unauthorized: only is_read may be updated on notifications.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_notification_mutation ON public.notifications;
CREATE TRIGGER trg_guard_notification_mutation
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_notification_mutation();

-- ============================================================================
-- 3. Enable RLS & Reset Least-Privilege Table Grants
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

-- Least-privilege table grants (no DELETE grants to authenticated; preserves history)
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.organizations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.volunteers TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.food_donations TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.donation_matches TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.deliveries TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.notifications TO authenticated;

-- ============================================================================
-- 4. Row Level Security Policies (Non-Recursive)
-- ============================================================================

-- 4.1 profiles
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid() AND role IN ('restaurant', 'ngo', 'volunteer'));

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());

-- 4.2 organizations
DROP POLICY IF EXISTS "organizations_select_verified_or_owner" ON public.organizations;
CREATE POLICY "organizations_select_verified_or_owner"
  ON public.organizations FOR SELECT
  TO authenticated
  USING (
    owner_id = auth.uid()
    OR (is_verified = true AND is_active = true)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "organizations_insert_owner" ON public.organizations;
CREATE POLICY "organizations_insert_owner"
  ON public.organizations FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND is_verified = false
    AND (
      (organization_type = 'restaurant' AND public.current_user_role() IN ('restaurant', 'admin'))
      OR (organization_type = 'ngo' AND public.current_user_role() IN ('ngo', 'admin'))
    )
  );

DROP POLICY IF EXISTS "organizations_update_owner_or_admin" ON public.organizations;
CREATE POLICY "organizations_update_owner_or_admin"
  ON public.organizations FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid() OR public.is_admin())
  WITH CHECK (owner_id = auth.uid() OR public.is_admin());

-- 4.3 volunteers
DROP POLICY IF EXISTS "volunteers_select_self_or_partner" ON public.volunteers;
CREATE POLICY "volunteers_select_self_or_partner"
  ON public.volunteers FOR SELECT
  TO authenticated
  USING (
    profile_id = auth.uid()
    OR public.is_admin()
    OR public.is_partner_of_volunteer(id)
  );

DROP POLICY IF EXISTS "volunteers_insert_self" ON public.volunteers;
CREATE POLICY "volunteers_insert_self"
  ON public.volunteers FOR INSERT
  TO authenticated
  WITH CHECK (
    profile_id = auth.uid()
    AND public.current_user_role() IN ('volunteer', 'admin')
  );

DROP POLICY IF EXISTS "volunteers_update_self_or_admin" ON public.volunteers;
CREATE POLICY "volunteers_update_self_or_admin"
  ON public.volunteers FOR UPDATE
  TO authenticated
  USING (profile_id = auth.uid() OR public.is_admin())
  WITH CHECK (profile_id = auth.uid() OR public.is_admin());

-- 4.4 food_donations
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
      AND pickup_deadline > now()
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

-- 4.5 donation_matches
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

-- 4.6 deliveries
DROP POLICY IF EXISTS "deliveries_select_participants" ON public.deliveries;
CREATE POLICY "deliveries_select_participants"
  ON public.deliveries FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.volunteers v
      WHERE v.id = deliveries.volunteer_id
        AND v.profile_id = auth.uid()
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
      SELECT 1 FROM public.volunteers v
      WHERE v.id = deliveries.volunteer_id
        AND v.profile_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.volunteers v
      WHERE v.id = deliveries.volunteer_id
        AND v.profile_id = auth.uid()
    )
  );

-- 4.7 notifications
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
