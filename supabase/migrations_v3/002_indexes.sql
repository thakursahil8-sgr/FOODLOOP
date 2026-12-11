-- ============================================================================
-- FoodLoop v3 Migration 002: Indexes & Single-Reservation / Active-Delivery Guards
-- ============================================================================

-- Profiles
CREATE INDEX IF NOT EXISTS idx_profiles_role_active
  ON public.profiles (role, is_active);

-- Organizations
CREATE INDEX IF NOT EXISTS idx_organizations_owner_id
  ON public.organizations (owner_id);

CREATE INDEX IF NOT EXISTS idx_organizations_type_verified_active
  ON public.organizations (organization_type, is_verified, is_active);

CREATE INDEX IF NOT EXISTS idx_organizations_location
  ON public.organizations (latitude, longitude)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_organizations_categories_gin
  ON public.organizations USING gin (accepted_food_categories);

-- Volunteers
CREATE INDEX IF NOT EXISTS idx_volunteers_available_active_location
  ON public.volunteers (available, is_active, latitude, longitude)
  WHERE available = true AND is_active = true;

-- Food Donations
CREATE INDEX IF NOT EXISTS idx_food_donations_restaurant_id
  ON public.food_donations (restaurant_id);

CREATE INDEX IF NOT EXISTS idx_food_donations_status_deadline
  ON public.food_donations (status, pickup_deadline);

CREATE INDEX IF NOT EXISTS idx_food_donations_available_safe
  ON public.food_donations (pickup_deadline)
  WHERE status = 'available' AND donor_safety_confirmed = true;

CREATE INDEX IF NOT EXISTS idx_food_donations_created_at
  ON public.food_donations (created_at DESC);

-- Donation Matches
CREATE INDEX IF NOT EXISTS idx_donation_matches_donation_id
  ON public.donation_matches (donation_id);

CREATE INDEX IF NOT EXISTS idx_donation_matches_ngo_id_status
  ON public.donation_matches (ngo_id, status);

CREATE INDEX IF NOT EXISTS idx_donation_matches_reason_gin
  ON public.donation_matches USING gin (match_reason)
  WHERE match_reason IS NOT NULL;

-- CRITICAL DATABASE-LEVEL INVARIANT:
-- Guarantees at most ONE NGO holds an active or completed reservation
-- for any food donation, even under concurrent transactions.
CREATE UNIQUE INDEX IF NOT EXISTS uq_donation_matches_single_active_ngo
  ON public.donation_matches (donation_id)
  WHERE status IN ('reserved', 'confirmed', 'completed');

-- Deliveries
CREATE INDEX IF NOT EXISTS idx_deliveries_volunteer_status
  ON public.deliveries (volunteer_id, status);

CREATE INDEX IF NOT EXISTS idx_deliveries_match_id
  ON public.deliveries (match_id);

-- Preserves cancelled delivery history while allowing volunteer reassignment:
-- at most one non-cancelled delivery can be active per match_id.
CREATE UNIQUE INDEX IF NOT EXISTS uq_deliveries_active_match
  ON public.deliveries (match_id)
  WHERE status <> 'cancelled';

-- Notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, is_read, created_at DESC);
