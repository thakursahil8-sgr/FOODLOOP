# FoodLoop Database & Storage Security Test Plan

Run these verification scenarios after applying `supabase/migrations_v2/001_schema.sql` through `004_reservation_and_storage.sql` to a Supabase staging project.

---

## 1. Schema & Relational Integrity Tests

| # | Test Case | Expected Result |
|---|---|---|
| S1 | Insert an organization with `organization_type = 'ngo'` for a profile whose `role = 'restaurant'` | Rejected by `trg_enforce_organization_integrity` |
| S2 | Update `organizations.owner_id` or `organizations.organization_type` as a non-admin owner | Rejected by `trg_enforce_organization_integrity` |
| S3 | Insert a `food_donations` row referencing an organization with `organization_type = 'ngo'` | Rejected by `trg_enforce_donation_restaurant_org` |
| S4 | Attempt `DELETE` on `organizations`, `food_donations`, `donation_matches`, or `deliveries` as an authenticated user | Rejected by revoked `DELETE` grant & `ON DELETE RESTRICT` |
| S5 | Insert `donation_matches` with non-object `match_reason` (e.g., JSON array `'[]'`) | Rejected by `CHECK (jsonb_typeof(match_reason) = 'object')` |

---

## 2. RLS & Privilege Escalation Tests

| # | Test Case | Expected Result |
|---|---|---|
| R1 | Authenticated user inserts `profiles` with `role = 'admin'` | Rejected by `profiles_insert_own` and `trg_guard_profile_mutation` |
| R2 | Authenticated user runs `UPDATE profiles SET role = 'admin'` on their own row | Rejected by `trg_guard_profile_mutation` |
| R3 | Organization owner runs `UPDATE organizations SET is_verified = true` | Rejected by `trg_guard_organization_verification` |
| R4 | Restaurant owner runs `UPDATE food_donations SET status = 'delivered'` on their own donation | Rejected by `trg_guard_food_donation_mutation` |
| R5 | NGO owner runs `UPDATE donation_matches SET ngo_id = '<other_ngo>'` or updates `match_score` | Rejected by `trg_guard_donation_match_mutation` |
| R6 | Volunteer runs `UPDATE volunteers SET reliability_score = 5.00` | Rejected by `trg_guard_volunteer_mutation` |
| R7 | Assigned volunteer tries `assigned -> delivered` directly, or `in_transit -> delivered` without `proof_image_url` / `delivery_time` | Rejected by `trg_guard_delivery_mutation` |
| R8 | Authenticated user queries `food_donations`, `donation_matches`, `deliveries`, and `volunteers` simultaneously | Returns scoped rows with **zero** `42P17 infinite recursion` errors |
| R9 | Unauthenticated (`anon`) client queries any table or calls `reserve_food_donation` | Rejected with `permission denied` (`REVOKE ALL ... FROM PUBLIC, anon`) |
| R10 | User A queries or updates User B's `notifications`, `profiles`, or unverified `organizations` | 0 rows visible / 0 rows affected |

---

## 3. Atomic Reservation RPC Tests (`reserve_food_donation`)

| # | Test Case | Expected Result |
|---|---|---|
| P1 | Unverified NGO or non-owner calls `reserve_food_donation(donation_id, ngo_id)` | Rejected with authorization/verification error |
| P2 | NGO calls `reserve_food_donation` for a donation with `donor_safety_confirmed = false` or expired `pickup_deadline` | Rejected cleanly; status remains unchanged |
| P3 | NGO with `capacity_meals = 30` (already holding 15 reserved meals) attempts to reserve a 20-meal donation | Rejected (`Insufficient NGO meal capacity`) |
| P4 | Existing match has `status = 'declined'` or `'cancelled'` and same NGO calls `reserve_food_donation` | Rejected (`Cannot reserve from existing match with status ...`) |
| P5 | Two verified NGOs call `reserve_food_donation` concurrently on the same `available` donation | Exactly **one** succeeds (`status = 'reserved'`); the second fails after row lock; `uq_donation_matches_single_active_ngo` prevents duplicate active rows |

---

## 4. Private Storage Bucket Tests

| # | Test Case | Expected Result |
|---|---|---|
| ST1 | Unrelated authenticated user requests signed URL / reads from `delivery-proofs/<delivery_id>/proof.jpg` | Denied by `delivery_proofs_select_delivery_participants` |
| ST2 | Restaurant owner reads `delivery-proofs/<delivery_id>/proof.jpg` for their own donation | Allowed via `can_view_delivery_proof` |
| ST3 | NGO or volunteer tries to upload into `donation-images` | Denied by `can_upload_donation_image` |
| ST4 | Restaurant uploads a `> 5 MB` file or `application/pdf` into `donation-images` | Rejected by bucket `file_size_limit` / `allowed_mime_types` |
| ST5 | Volunteer tries to upload into `delivery-proofs/<other_delivery_id>/proof.jpg` or while delivery is `'assigned'` | Denied by `can_upload_delivery_proof` |
