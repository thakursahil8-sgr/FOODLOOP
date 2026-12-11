-- ============================================================================
-- FoodLoop Phase 2 Migration 002: Indexes & Single-NGO Reservation Constraint
-- ============================================================================

-- Profiles
CREATE INDEX IF NOT EXISTS idx_profiles_role
  ON public.profiles (role);

-- Organizations
CREATE INDEX IF NOT EXISTS idx_organizations_owner_id
  ON public.organizations (owner_id);

CREATE INDEX IF NOT EXISTS idx_organizations_type_verified
  ON public.organizations (organization_type, is_verified);

CREATE INDEX IF NOT EXISTS idx_organizations_location
  ON public.organizations (latitude, longitude)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_organizations_categories_gin
  ON public.organizations USING gin (accepted_food_categories);

-- Volunteers
CREATE INDEX IF NOT EXISTS idx_volunteers_available_location
  ON public.volunteers (available, latitude, longitude)
  WHERE available = true;

-- Food Donations
CREATE INDEX IF NOT EXISTS idx_food_donations_restaurant_id
  ON public.food_donations (restaurant_id);

CREATE INDEX IF NOT EXISTS idx_food_donations_status_deadline
  ON public.food_donations (status, pickup_deadline);

CREATE INDEX IF NOT EXISTS idx_food_donations_created_at
  ON public.food_donations (created_at DESC);

-- Donation Matches
CREATE INDEX IF NOT EXISTS idx_donation_matches_donation_id
  ON public.donation_matches (donation_id);

CREATE INDEX IF NOT EXISTS idx_donation_matches_ngo_id_status
  ON public.donation_matches (ngo_id, status);

-- CRITICAL SECURITY/INTEGRITY GUARD:
-- Guarantees at the database level that at most ONE NGO can actively reserve
-- or complete a given food donation.
CREATE UNIQUE INDEX IF NOT EXISTS uq_donation_matches_single_active_ngo
  ON public.donation_matches (donation_id)
  WHERE status IN ('reserved', 'confirmed', 'completed');

-- Deliveries
CREATE INDEX IF NOT EXISTS idx_deliveries_volunteer_status
  ON public.deliveries (volunteer_id, status);

-- Notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, is_read, created_at DESC);
