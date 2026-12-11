# FoodLoop v3 Security & Correctness Test Plan

Execute these verification tests in a Supabase **staging** environment after applying `supabase/migrations_v3/001_schema.sql` through `004_reservation_and_storage.sql`. None of these tests have been executed against a live database yet.

---

## 1. Schema, Role Consistency, Trigger Permissions & History Preservation

| # | Test Case | Expected Result |
|---|---|---|
| S1 | Authenticated volunteer inserts row into `public.volunteers`; authenticated restaurant inserts into `public.food_donations` | Succeeds (`enforce_*` triggers call `internal.is_volunteer_profile` / `internal.is_restaurant_organization` without permission denied) |
| S2 | `service_role` backend inserts into `volunteers`, `food_donations`, `donation_matches`, and `deliveries` | Succeeds (`service_role` has targeted `EXECUTE` only on required trigger helpers) |
| S3 | Authenticated user calls `POST /rest/v1/rpc/get_profile_role` or `/rpc/get_organization_type` or `/rpc/ngo_active_reserved_meals` | Fails / 404 (`public` getters removed; `internal` schema excluded from PostgREST) |
| S4 | Insert an organization (`ngo`) for a `profiles` row with `role = 'restaurant'`, or change `profiles.role` while org/volunteer exists | Rejected by `fk_organizations_owner_role_match` / `trg_guard_profile_mutation` |
| S5 | Volunteer cancels delivery (`assigned -> cancelled`); backend dispatches a new `deliveries` row for the same `match_id` | First row remains preserved (`status = 'cancelled'`); second row inserts cleanly (`uq_deliveries_active_match`); third active row is rejected |
| S6 | Attempt `INSERT INTO public.deliveries` for a `cancelled`/`declined`/`suggested` match or inactive/overloaded volunteer | Rejected by `trg_validate_delivery_insert` (`internal.validate_and_lock_delivery_dispatch`) |
| S7 | Attempt `DELETE` on `auth.users` with existing orgs/donations, or `DELETE` on historical tables as `authenticated` | Rejected by `ON DELETE RESTRICT` and revoked `DELETE` grants |

---

## 2. Privilege Escalation, Active Profile & Field-Level Guards

| # | Test Case | Expected Result |
|---|---|---|
| P1 | Authenticated user sets `SET LOCAL request.jwt.claims = '{"role":"service_role"}'` and tries `UPDATE profiles SET role = 'admin'` | Rejected (`is_privileged_db_role()` is `SECURITY INVOKER` checking `current_user`) |
| P2 | Authenticated user runs `SET LOCAL ROLE service_role` | Rejected by PostgreSQL (`permission denied to set role`) |
| P3 | Authenticated user inserts `profiles` with `email` differing from `auth.users.email`, or `role = 'admin'` | Rejected by `trg_guard_profile_mutation` / `profiles_insert_own` |
| P4 | Ordinary user updates `profiles.email`, `profiles.role`, `profiles.is_active`, or `profiles.deleted_at` | Rejected by `trg_guard_profile_mutation` |
| P5 | Soft-deleted user (`profiles.is_active = false`) attempts `SELECT`/`UPDATE` on `profiles`, `organizations`, `food_donations`, `donation_matches`, `deliveries`, or `notifications` | Denied (`0` rows / RLS check fails via `is_active_profile()` and ownership helpers) |
| P6 | Restaurant owner (`profiles.is_active = false`) has an `available` donation; verified NGO tries `SELECT` or `reserve_food_donation` | Denied (`is_verified_restaurant_org` and `reserve_food_donation` verify `owner.is_active = true`) |
| P7 | Organization owner updates `organizations.is_verified`, `owner_id`, `organization_type`, or `capacity_meals`, or inserts `capacity_meals > 100000` | Rejected by `trg_guard_organization_mutation` / `CHECK (capacity_meals <= 100000)` |
| P8 | Volunteer modifies `reliability_score`, `profile_id`, sets `is_active = false` during active delivery, or lowers `max_delivery_meals` below active load | Rejected by `trg_guard_volunteer_mutation` |
| P9 | Restaurant sets `food_donations.image_url` to external URL, other org's image, or non-existent path | Rejected by `trg_guard_food_donation_mutation` (`internal.donation_image_object_exists`) |
| P10 | Authenticated user updates `notifications.title`, `message`, or `user_id` | Rejected at PostgreSQL grant level (`GRANT UPDATE (is_read)`) and `trg_guard_notification_mutation` |
| P11 | Unauthenticated (`anon`) user queries any table, helper, or RPC | Rejected (`permission denied`) |

---

## 3. Delivery State Machine & Proof Integrity

| # | Test Case | Expected Result |
|---|---|---|
| D1 | Volunteer transitions `assigned -> picked_up` (skipping `en_route_pickup`) or `picked_up -> delivered` (skipping `in_transit`) | Rejected by `trg_guard_delivery_mutation` |
| D2 | Volunteer transitions `in_transit -> delivered` without `pickup_time`, `delivery_time >= pickup_time`, or existing `<delivery_id>/<filename>` in `delivery-proofs` | Rejected by `trg_guard_delivery_mutation` |
| D3 | Volunteer walks `assigned -> en_route_pickup -> picked_up -> in_transit -> delivered` with valid uploaded proof | Succeeds; `trg_sync_delivery_status_upstream` sets `food_donations.status = 'delivered'` and `donation_matches.status = 'completed'` |
| D4 | Volunteer modifies any field on a `delivered` row | Rejected (`Delivered records are finalized and immutable`) |

---

## 4. Concurrency & Canonical Lock-Order Cancellation Tests

| # | Test Case | Expected Result |
|---|---|---|
| C1 | Two verified NGOs call `reserve_food_donation(donation_id, ngo_id)` concurrently on the same `available` donation | Exactly one succeeds; second waits on `food_donations` lock and fails cleanly |
| C2 | Single NGO (`capacity_meals = 30`) concurrently reserves two `20`-meal donations | Second waits on NGO `organizations` lock, sees `20` reserved, fails (`Insufficient NGO meal capacity`) |
| C3 | Participant runs direct `UPDATE donation_matches SET status = 'cancelled'` bypassing RPC | Rejected by `trg_guard_donation_match_mutation` (`must be cancelled via cancel_donation_reservation`) |
| C4 | NGO or restaurant calls `cancel_donation_reservation(match_id)` concurrently with `reserve_food_donation` or `INSERT INTO deliveries` | Zero deadlocks (`40P01`) due to identical canonical lock order (`food_donations -> organizations -> donation_matches -> deliveries`); succeeds only if no non-cancelled delivery exists |
| C5 | NGO or restaurant calls `cancel_donation_reservation(match_id)` after a non-cancelled delivery is assigned or picked up | Rejected (`Cannot cancel reservation after a volunteer delivery has been assigned or picked up`) |
| C6 | Simultaneous `SELECT` across `food_donations`, `donation_matches`, `deliveries`, and `volunteers` | Succeeds with zero `42P17` recursion errors |

---

## 5. Cross-Tenant Storage & Filename Hardening Tests

| # | Test Case | Expected Result |
|---|---|---|
| ST1 | Restaurant uploads to `donation-images/<orgA>/<don_owned_by_orgB>/img.jpg` or nonexistent `<don_id>` | Rejected by `internal.can_upload_donation_image` |
| ST2 | Upload path contains leading `/`, trailing space, `%2e%2e`, `..`, backslash, or extra folders | Rejected by `internal.is_valid_image_filename` |
| ST3 | Restaurant updates/deletes in `donation-images` after donation is `reserved` or `delivered` | Rejected by `internal.can_modify_donation_image` |
| ST4 | Unrelated authenticated user reads `delivery-proofs/<delivery_id>/proof.jpg` | Rejected by `internal.can_view_delivery_proof` |
| ST5 | Volunteer updates `delivery-proofs` object or deletes proof after `status = 'delivered'` | `UPDATE` rejected (`delivery_proofs_update_admin_only`); post-delivery `DELETE` rejected (`internal.can_delete_delivery_proof`) |
| ST6 | Upload `> 5 MB` or non-image MIME (`application/pdf`, `image/svg+xml`) to either bucket | Rejected by bucket `file_size_limit` / `allowed_mime_types` |
