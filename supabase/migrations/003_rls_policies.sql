-- ============================================================================
-- FoodLoop Phase 2 Migration 003: Row Level Security (RLS) & Access Policies
-- ============================================================================

-- Helper: fetch current authenticated user's role cleanly without RLS recursion
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

-- Helper: check if current user owns a given organization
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

-- Helper: check if current user is an owner of a verified NGO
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
  );
$$;

-- Guard triggers to prevent privilege escalation by regular users
CREATE OR REPLACE FUNCTION public.guard_profile_role_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.role = 'admin' THEN
    RAISE EXCEPTION 'Cannot self-assign admin role.';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
    IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Only administrators may change profile roles.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_role ON public.profiles;
CREATE TRIGGER trg_guard_profile_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_role_change();

CREATE OR REPLACE FUNCTION public.guard_organization_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.is_verified := false;
    ELSIF TG_OP = 'UPDATE' AND NEW.is_verified IS DISTINCT FROM OLD.is_verified THEN
      RAISE EXCEPTION 'Only administrators may verify organizations.';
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

-- ============================================================================
-- Enable Row Level Security on all 7 tables
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 1. profiles policies
-- ============================================================================
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid() AND role <> 'admin');

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.current_user_role() = 'admin')
  WITH CHECK (id = auth.uid() OR public.current_user_role() = 'admin');

-- ============================================================================
-- 2. organizations policies
-- ============================================================================
DROP POLICY IF EXISTS "organizations_select_verified_or_owner" ON public.organizations;
CREATE POLICY "organizations_select_verified_or_owner"
  ON public.organizations FOR SELECT
  TO authenticated
  USING (
    owner_id = auth.uid()
    OR is_verified = true
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "organizations_insert_owner" ON public.organizations;
CREATE POLICY "organizations_insert_owner"
  ON public.organizations FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND (
      (organization_type = 'restaurant' AND public.current_user_role() IN ('restaurant', 'admin'))
      OR (organization_type = 'ngo' AND public.current_user_role() IN ('ngo', 'admin'))
    )
  );

DROP POLICY IF EXISTS "organizations_update_owner_or_admin" ON public.organizations;
CREATE POLICY "organizations_update_owner_or_admin"
  ON public.organizations FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid() OR public.current_user_role() = 'admin')
  WITH CHECK (owner_id = auth.uid() OR public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "organizations_delete_owner_or_admin" ON public.organizations;
CREATE POLICY "organizations_delete_owner_or_admin"
  ON public.organizations FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid() OR public.current_user_role() = 'admin');

-- ============================================================================
-- 3. volunteers policies
-- ============================================================================
DROP POLICY IF EXISTS "volunteers_select_self_or_partner_in_delivery" ON public.volunteers;
CREATE POLICY "volunteers_select_self_or_partner_in_delivery"
  ON public.volunteers FOR SELECT
  TO authenticated
  USING (
    profile_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.deliveries d
      JOIN public.donation_matches dm ON dm.id = d.match_id
      JOIN public.food_donations fd ON fd.id = dm.donation_id
      WHERE d.volunteer_id = volunteers.id
        AND (public.owns_organization(dm.ngo_id) OR public.owns_organization(fd.restaurant_id))
    )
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
  USING (profile_id = auth.uid() OR public.current_user_role() = 'admin')
  WITH CHECK (profile_id = auth.uid() OR public.current_user_role() = 'admin');

-- ============================================================================
-- 4. food_donations policies
-- ============================================================================
DROP POLICY IF EXISTS "food_donations_select_scoped" ON public.food_donations;
CREATE POLICY "food_donations_select_scoped"
  ON public.food_donations FOR SELECT
  TO authenticated
  USING (
    public.owns_organization(restaurant_id)
    OR public.current_user_role() = 'admin'
    OR (
      status = 'available'
      AND donor_safety_confirmed = true
      AND public.is_verified_ngo_owner()
    )
    OR EXISTS (
      SELECT 1
      FROM public.donation_matches dm
      WHERE dm.donation_id = food_donations.id
        AND public.owns_organization(dm.ngo_id)
    )
    OR EXISTS (
      SELECT 1
      FROM public.deliveries d
      JOIN public.donation_matches dm ON dm.id = d.match_id
      JOIN public.volunteers v ON v.id = d.volunteer_id
      WHERE dm.donation_id = food_donations.id
        AND v.profile_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "food_donations_insert_restaurant" ON public.food_donations;
CREATE POLICY "food_donations_insert_restaurant"
  ON public.food_donations FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.organizations o
      WHERE o.id = restaurant_id
        AND o.owner_id = auth.uid()
        AND o.organization_type = 'restaurant'
    )
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "food_donations_update_restaurant_or_admin" ON public.food_donations;
CREATE POLICY "food_donations_update_restaurant_or_admin"
  ON public.food_donations FOR UPDATE
  TO authenticated
  USING (public.owns_organization(restaurant_id) OR public.current_user_role() = 'admin')
  WITH CHECK (public.owns_organization(restaurant_id) OR public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "food_donations_delete_available_owner" ON public.food_donations;
CREATE POLICY "food_donations_delete_available_owner"
  ON public.food_donations FOR DELETE
  TO authenticated
  USING (
    (public.owns_organization(restaurant_id) AND status = 'available')
    OR public.current_user_role() = 'admin'
  );

-- ============================================================================
-- 5. donation_matches policies
-- ============================================================================
DROP POLICY IF EXISTS "donation_matches_select_participants" ON public.donation_matches;
CREATE POLICY "donation_matches_select_participants"
  ON public.donation_matches FOR SELECT
  TO authenticated
  USING (
    public.owns_organization(ngo_id)
    OR public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.food_donations fd
      WHERE fd.id = donation_matches.donation_id
        AND public.owns_organization(fd.restaurant_id)
    )
    OR EXISTS (
      SELECT 1
      FROM public.deliveries d
      JOIN public.volunteers v ON v.id = d.volunteer_id
      WHERE d.match_id = donation_matches.id
        AND v.profile_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "donation_matches_insert_admin_only" ON public.donation_matches;
CREATE POLICY "donation_matches_insert_admin_only"
  ON public.donation_matches FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "donation_matches_update_participants" ON public.donation_matches;
CREATE POLICY "donation_matches_update_participants"
  ON public.donation_matches FOR UPDATE
  TO authenticated
  USING (
    public.owns_organization(ngo_id)
    OR public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.food_donations fd
      WHERE fd.id = donation_matches.donation_id
        AND public.owns_organization(fd.restaurant_id)
    )
  )
  WITH CHECK (
    public.owns_organization(ngo_id)
    OR public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.food_donations fd
      WHERE fd.id = donation_matches.donation_id
        AND public.owns_organization(fd.restaurant_id)
    )
  );

-- ============================================================================
-- 6. deliveries policies
-- ============================================================================
DROP POLICY IF EXISTS "deliveries_select_participants" ON public.deliveries;
CREATE POLICY "deliveries_select_participants"
  ON public.deliveries FOR SELECT
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.volunteers v
      WHERE v.id = deliveries.volunteer_id
        AND v.profile_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.donation_matches dm
      JOIN public.food_donations fd ON fd.id = dm.donation_id
      WHERE dm.id = deliveries.match_id
        AND (public.owns_organization(dm.ngo_id) OR public.owns_organization(fd.restaurant_id))
    )
  );

DROP POLICY IF EXISTS "deliveries_insert_admin_only" ON public.deliveries;
CREATE POLICY "deliveries_insert_admin_only"
  ON public.deliveries FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "deliveries_update_assigned_volunteer_or_admin" ON public.deliveries;
CREATE POLICY "deliveries_update_assigned_volunteer_or_admin"
  ON public.deliveries FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.volunteers v
      WHERE v.id = deliveries.volunteer_id
        AND v.profile_id = auth.uid()
    )
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.volunteers v
      WHERE v.id = deliveries.volunteer_id
        AND v.profile_id = auth.uid()
    )
  );

-- ============================================================================
-- 7. notifications policies
-- ============================================================================
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "notifications_insert_admin_only" ON public.notifications;
CREATE POLICY "notifications_insert_admin_only"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() OR public.current_user_role() = 'admin')
  WITH CHECK (user_id = auth.uid() OR public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "notifications_delete_own" ON public.notifications;
CREATE POLICY "notifications_delete_own"
  ON public.notifications FOR DELETE
  TO authenticated
  USING (user_id = auth.uid() OR public.current_user_role() = 'admin');
