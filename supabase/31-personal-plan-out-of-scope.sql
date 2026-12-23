-- DEC-012 self-attestation ("I am under 18 / pregnant / breastfeeding / in
-- eating-disorder treatment"), kept per account instead of per browser.
--   out_of_scope : boolean, null = not answered on any device yet.
--                  true hides every calorie/macro target (see
--                  src/hooks/useScopeAttestation.ts).
-- Run after 30. Apply before deploying the code that reads it
-- (GET /api/personal-plan selects the column and fails on a pre-31 table).
-- Additive and idempotent: applying it early is safe for the current code, and
-- rolling the code back needs no SQL change (the browser copy still works).
-- RLS: nothing to add (same table, same personal_plan_all policy); account
-- deletion already cascades the row.

alter table public.personal_plan
  add column if not exists out_of_scope boolean;
