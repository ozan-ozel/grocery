-- "Sporlarımı gir": the detailed activity input, per plan
-- (docs/superpowers/specs/2026-12-26-sport-activity-energy-design.md, DEC-092).
--   activity_detail : jsonb, null = option 1 (the five-level activity dropdown).
--     Shape: { daily: 'seated'|'mixed'|'on_feet',
--              sports: [{ sport: 'walk'|'bike'|'swim'|'run',
--                         tempo: 'light'|'moderate'|'vigorous',
--                         sessions_per_week: 1-14, minutes: 10-300 }] }  (max 8 sports)
--     Validated by api/personal-plan.ts, not by a check constraint.
-- Plan 1 uses this column; plan 2 carries the same object as
-- second_plan.activity_detail (no DDL needed for that).
-- Run after 33. Apply before deploying the code that reads it
-- (GET /api/personal-plan selects the column and fails on a pre-34 table).
-- Additive and idempotent: applying it early is safe for the current code, and
-- rolling the code back needs no SQL change.
-- RLS: nothing to add (same table, same personal_plan_all policy); account
-- deletion already cascades the row.

alter table public.personal_plan
  add column if not exists activity_detail jsonb;
