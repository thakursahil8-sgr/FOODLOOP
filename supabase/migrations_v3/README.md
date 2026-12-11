# FoodLoop Supabase Migrations v3

Hardened PostgreSQL schema, indexes, `internal`-scoped trigger helpers, RLS policies, canonical-lock reservation/cancellation RPCs, and private storage authorization for FoodLoop.

> **Status:** Not yet executed or live-tested against a Supabase instance. Apply to staging first and run every check in `SECURITY_TEST_PLAN.md` before production deployment.

---

## Prerequisites

1. A fresh Supabase project (PostgreSQL 15+ with `auth` and `storage` schemas enabled).
2. Execute all migration files as `postgres` (e.g., via the Supabase Dashboard **SQL Editor** or Supabase CLI migrations).
3. Ensure **`internal`** is **not** added to PostgREST's exposed schemas (`pgrst.db_schemas` should remain `public, graphql_public`). This keeps `internal.*` trigger/storage helpers unreachable via `/rest/v1/rpc/*`.

---

## Execution Order

Execute these files **in exact order**:

1. `001_schema.sql` — Creates `internal` schema, `profiles`, `organizations`, `volunteers`, `food_donations`, `donation_matches`, `deliveries`, `notifications`, `ON DELETE RESTRICT` integrity, `uq_profiles_id_role` + `fk_organizations_owner_role_match`, and `SECURITY INVOKER` structural triggers.
2. `002_indexes.sql` — Creates lookup/GIN indexes plus partial unique invariants `uq_donation_matches_single_active_ngo` and `uq_deliveries_active_match`.
3. `003_rls_and_permissions.sql` — Creates `public` non-recursive RLS helpers, `internal.*` trigger predicates, `SECURITY INVOKER` `guard_*` and `validate_delivery_insert` triggers, `sync_delivery_status_upstream`, least-privilege table/column grants (`UPDATE (is_read)` on `notifications`), and active-profile RLS policies.
4. `004_reservation_and_storage.sql` — Creates canonical-lock RPCs `reserve_food_donation(uuid, uuid)` and `cancel_donation_reservation(uuid)`, private 5 MB buckets (`donation-images`, `delivery-proofs`), hardened filename validation, and separate `INSERT`/`SELECT`/`UPDATE`/`DELETE` storage policies.

After applying all four files, run `SECURITY_TEST_PLAN.md` on staging.

---

## Rollback & Upgrade Limitations

- **Fresh Database Target:** Designed for a fresh database. Applying `v3` over an already-migrated `v1` or `v2` database requires a custom `ALTER TABLE` transition script because:
  - `001_schema.sql` removes `deliveries.match_id UNIQUE` (replaced by `uq_deliveries_active_match` in `002_indexes.sql`), adds `capacity_meals <= 100000`, `is_active`, `deleted_at`, and `fk_organizations_owner_role_match`.
  - `003_rls_and_permissions.sql` drops legacy `public` trigger helpers (`ngo_active_reserved_meals`, `sync_match_cancellation_to_donation`, etc.) and moves internal helpers to `internal.*`.
  - `004_reservation_and_storage.sql` moves storage helpers to `internal.*`.
- **No Automatic Down-Migration:** Because `ON DELETE RESTRICT` and revoked `DELETE` grants preserve historical audit trails, rolling back a live environment requires a planned forward maintenance migration rather than destructive table drops.
- **Account Soft-Deletion:** Because `profiles.id` references `auth.users(id) ON DELETE RESTRICT`, hard-deleting an Auth user who owns historical records will be rejected. Soft-delete users via `profiles.is_active = false`, `deleted_at = now()`, PII anonymization, and Supabase Auth suspension/banning.
