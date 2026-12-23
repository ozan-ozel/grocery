-- Planned vs eaten in the meal plan ("Yedim" on a meal slot or a suggestion).
--   eaten_at : timestamptz, null = planned, not yet eaten.
-- Owner decision 2026-12-23: entries dated before the day this runs count as
-- eaten (past days keep their totals); today's and later entries start as
-- planned. The backfill runs only in the run that adds the column, so a re-run
-- never marks a since-planned past entry as eaten.
-- Run after 31. Apply before deploying the code that reads it
-- (GET /api/meal-entries selects the column and fails on a pre-32 table).
-- RLS: nothing to add (same table, same meal_entries_all policy).

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'meal_entries'
      and column_name = 'eaten_at'
  ) then
    alter table public.meal_entries add column eaten_at timestamptz;
    update public.meal_entries
      set eaten_at = created_at
      where date < (now() at time zone 'Europe/Istanbul')::date;
  end if;
end
$$;
