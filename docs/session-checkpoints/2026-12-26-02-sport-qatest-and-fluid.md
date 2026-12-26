# 2026-12-26: "Sporlarımı gir" live QATEST, PAL rounding fix and sport fluid line (DEC-047)

**Date:** 2026-12-26
**Branch:** `feature/sport-fluid-and-fixes`
**Status:** done locally, uncommitted (not deployed)

## Current Objective

- Live-check the shipped "Sporlarımı gir" feature, then add the during-exercise fluid guidance (DEC-047).

## Current State

- QATEST (local `vercel dev`, agent-login, mobile viewport, test account restored to `moderate`, no detail,
  no plan 2): save/reload keeps rows (`activity_detail` round-trips, `activity` written as the nearest level),
  plan 2 on the dropdown beside a detailed plan 1, back-to-dropdown, the >2.5 warning, the 1-14 / 10-300
  block on Kaydet, zero sport rows — all pass.
- Found and fixed: `formatPal` printed 1.1 + 0.235 as "1,33" (binary rounding); now `roundPal` rounds half up.
  The breakdown line prints sport as round(total) − round(daily) so its three numbers add up.
- The "Günlük hedeflerin" summary showed the derived level ("Az aktif") in detailed mode; it now reads
  "Aktivite katsayısı 1,51" with the Krause s. 25 badge.
- DEC-047: with sports, a note under the target cards: 0.4-0.8 L per hour of training, the longest session
  scaled (50 mL steps), weigh before/after, don't drink more than is lost. New source group "Spor sırasında
  sıvı" (ACSM 2007 Sawka et al.; SN4 ch. 9 p. 330). Daily Su range unchanged.

## Files Changed

- `src/lib/activityEnergy.ts` (`roundPal`, `SPORT_FLUID_ML_PER_HOUR`, `sessionFluidMl`)
- `src/lib/mealPersonalization.ts` (`activityBreakdown.longestSessionMin`)
- `src/components/PersonalPlanView.tsx` (sources, `SportFluidNote`, summary label, breakdown sum)
- Trio: `docs/mvp-scope/hydration-mvp.md`, `docs/roadmap_v2.md`, `docs/mvp-scope/README.md`,
  `nutrition-curriculum/DEC_REGISTER.md` (DEC-047 `BLOCKED` → `PARTIAL`, counts 73 / 2); `docs/CURRENT_STATE.md`.

## Important Decisions

- Fluid is shown per session, not added to the daily range: weekly averaging would hide the per-session
  need, and the sources frame it as during/around exercise.
- No intensity or heat scaling: sweat rate varies too much between people (DEC-048/049 stay blocked).

## Next Steps

1. Commit (BCMP/CMP), then `npm run deploy:prod` when the owner asks.
