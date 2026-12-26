# 2026-12-26: Sport and daily life as an energy input ("Sporlarımı gir")

**Date:** 2026-12-26
**Branch:** `feature/sport-activity-energy`
**Status:** shipped and deployed 2026-12-26 (merge `67ae18c`, live stamp `67ae18c-dirty`); live QATEST not run

## Current Objective

- Reopen domain P (DEC-092/093) and let a plan describe activity in detail, as a PAL input only.

## Current State

- Code complete: `src/lib/activityEnergy.ts` (sourced constants, detailed PAL), `calculateTargets` wiring and
  `validateProfile` limits, `supabase/34-personal-plan-activity-detail.sql`, API validation/storage, client wire,
  Kişisel Plan UI (`ActivityDetailFields`, Seviye seç / Sporlarımı gir switch, breakdown line, sport kcal under
  Koruma, "Nasıl hesaplanıyor?" item, new Krause source group). `npm run build` and `tsc -p api` pass.
- Follow-up fixes before merge: a plan-2 save without `activity_detail` (older bundle) keeps the stored detail;
  onboarding's activity answer clears the detail; sport rows have stable keys.
- Docs: trio, architecture, CURRENT_STATE item 11, plans index row `IN_PROGRESS`.

## Important Decisions

- Two paths; option 1 (five-level dropdown) unchanged. Option 2: `PAL = 1.1 + daily + Σ sport` (Krause 16e p. 24).
- Values: daily-life options from Table 2.4 with assumed hour budgets (1.335 / 1.45 / 1.67); sport tempos from
  Appendix 10 converted with ΔPAL/h = 0.057 × (MET − 1) (fitted to Table 2.4), bike leisurely from Table 2.4.
- Single number, no range display (Krause gives points). Macros follow the nearest dropdown level.
- Sources shown in "Kaynakları göster"; Krause's year corrected to 2023.

## Next Steps

1. `supabase/34-personal-plan-activity-detail.sql` applied to Supabase 2026-12-26 (column verified).
2. Live QATEST: save/reload detail, switch plans, back to dropdown, >2.5 warning, zero sport rows.
3. Deployed 2026-12-26; plans row flipped to `SHIPPED`.
