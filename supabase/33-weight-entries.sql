-- supabase/33-weight-entries.sql
--
-- "Kilo takibi": a dated weight (and optional waist) series, one per plan. Run
-- in the Supabase SQL editor (postgres role), like migrations 19-32.
--
-- Per USER, like personal_plan and saved_meals. Deleting the app_users row
-- cascades here, so account deletion (api/auth-delete-account.ts) needs no
-- change.
--
-- plan is 1 (personal_plan's top-level columns) or 2 (personal_plan.second_plan).
-- At most one entry per user, plan and date; measured_on is the device's local
-- date. The ranges match PROFILE_RANGES in api/personal-plan.ts.
--
-- RLS uses the private-schema helper from 22-security-definer-functions-to-
-- private-schema.sql (app_private.current_app_user_id()), like saved_meals.
--
-- Idempotent: safe to re-run.

create table if not exists public.weight_entries (
  id          text primary key,
  user_id     text not null references public.app_users(id) on delete cascade,
  plan        smallint not null check (plan in (1,2)),
  measured_on date not null,
  weight_kg   numeric not null check (weight_kg between 35 and 300),
  waist_cm    numeric check (waist_cm between 40 and 250),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, plan, measured_on)
);

create index if not exists weight_entries_user_plan_date_idx
  on public.weight_entries (user_id, plan, measured_on desc);

alter table public.weight_entries enable row level security;

drop policy if exists weight_entries_all on public.weight_entries;
create policy weight_entries_all on public.weight_entries
  for all using (user_id = app_private.current_app_user_id())
  with check (user_id = app_private.current_app_user_id());
