-- Second, switchable personal plan per account (max 2).
-- Adds two columns to public.personal_plan; the existing columns stay plan 1.
--   second_plan : jsonb, null = no second plan. Shape:
--     { name, equation_sex, age_years, height_cm, weight_kg, activity, goal, waist_cm }
--     (same names and meanings as the top-level columns; waist_cm nullable).
--   active_plan : smallint, 1 or 2 = which plan drives the meal plan's targets.
-- Food and allergen exclusions stay top-level and are shared by both plans.
-- Run after 15. Apply before deploying the code that reads it
-- (GET /api/personal-plan selects the new columns and fails on a pre-30 table).
-- Additive and idempotent: applying it early is safe for the current code, and
-- rolling the code back needs no SQL change.
-- RLS: nothing to add (same table, same personal_plan_all policy); account
-- deletion already cascades the row.

alter table public.personal_plan
  add column if not exists second_plan jsonb;

alter table public.personal_plan
  add column if not exists active_plan smallint not null default 1;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'personal_plan_active_plan_check'
      and conrelid = 'public.personal_plan'::regclass
  ) then
    alter table public.personal_plan
      add constraint personal_plan_active_plan_check
      check (active_plan in (1, 2));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'personal_plan_active_needs_second'
      and conrelid = 'public.personal_plan'::regclass
  ) then
    alter table public.personal_plan
      add constraint personal_plan_active_needs_second
      check (active_plan = 1 or second_plan is not null);
  end if;
end
$$;
