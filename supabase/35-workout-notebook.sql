-- supabase/35-workout-notebook.sql
--
-- "Antrenman defteri": training days (lists), moves (cards) and dated sets, one
-- notebook per plan. Run in the Supabase SQL editor (postgres role), like
-- migrations 19-34. Apply before deploying the code that uses it: removing plan
-- 2 empties its notebook first, so without the tables that removal fails.
--
-- Per USER, like weight_entries. Deleting the app_users row cascades here, so
-- account deletion (api/auth-delete-account.ts) needs no change.
--
-- plan is 1 or 2, on the day only; moves and sets follow their parent.
-- performed_on is the device's local date. A set is either reps (+ optional kg)
-- or a duration; that it matches the move's measure is checked in
-- api/personal-plan.ts, which knows the move.
--
-- RLS uses app_private.current_app_user_id(), like weight_entries.
--
-- Idempotent: safe to re-run.

create table if not exists public.workout_days (
  id         text primary key,
  user_id    text not null references public.app_users(id) on delete cascade,
  plan       smallint not null check (plan in (1,2)),
  name       text not null check (char_length(name) between 1 and 40),
  position   integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workout_exercises (
  id         text primary key,
  user_id    text not null references public.app_users(id) on delete cascade,
  day_id     text not null references public.workout_days(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  measure    text not null check (measure in ('reps','time')),
  position   integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workout_sets (
  id           text primary key,
  user_id      text not null references public.app_users(id) on delete cascade,
  exercise_id  text not null references public.workout_exercises(id) on delete cascade,
  performed_on date not null,
  position     integer not null default 0,
  reps         integer check (reps between 1 and 500),
  weight_kg    numeric check (weight_kg between 0 and 500),
  duration_sec integer check (duration_sec between 1 and 36000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint workout_sets_one_measure check (
    (reps is not null and duration_sec is null)
    or (duration_sec is not null and reps is null and weight_kg is null)
  )
);

create index if not exists workout_days_user_plan_idx
  on public.workout_days (user_id, plan);
create index if not exists workout_exercises_day_position_idx
  on public.workout_exercises (day_id, position);
create index if not exists workout_sets_exercise_date_idx
  on public.workout_sets (exercise_id, performed_on desc);

alter table public.workout_days enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.workout_sets enable row level security;

drop policy if exists workout_days_all on public.workout_days;
create policy workout_days_all on public.workout_days
  for all using (user_id = app_private.current_app_user_id())
  with check (user_id = app_private.current_app_user_id());

drop policy if exists workout_exercises_all on public.workout_exercises;
create policy workout_exercises_all on public.workout_exercises
  for all using (user_id = app_private.current_app_user_id())
  with check (user_id = app_private.current_app_user_id());

drop policy if exists workout_sets_all on public.workout_sets;
create policy workout_sets_all on public.workout_sets
  for all using (user_id = app_private.current_app_user_id())
  with check (user_id = app_private.current_app_user_id());
