# 2026-12-27: Training notebook ("Antrenman defteri")

**Date:** 2026-12-27
**Branch:** `feature/workout-notebook`
**Status:** merged and deployed 2026-12-27 (`93248f1`); migration 35 applied live; follow-up (last
section) merged and deployed the same day (`9516b2d`)

## Current Objective

- Build the notebook from
  [`2026-12-27-workout-notebook-design.md`](../superpowers/specs/2026-12-27-workout-notebook-design.md): training
  days as lists, moves as cards, dated sets with progress, synced per account and plan.

## Current State

- Built: three tables, `/api/workouts` inside `api/personal-plan.ts`, the client model with a persisted unsent queue,
  the Kişisel Plan card and its two sheets, and `WeightChart` generalised into `SeriesChart`.
- Checked with throwaway scripts, deleted afterwards: the migration (run twice) and the real handler on an in-memory
  Postgres behind a small PostgREST stand-in; the queue across dropped connections, error pages, a reopened app,
  another account and a deleted parent; and the screens on a DOM library (add, log, repeat, backfill, edit form
  errors, delete, offline retry, reorder, move, rename). `npm run build` and the api typecheck pass.
- `supabase/35-workout-notebook.sql` was applied to the live project by Claude through the SQL editor, at the
  owner's request; tables, RLS, policies and indexes verified by query.
- **Not checked:** the API against the real PostgREST, and how any of it looks or feels in a browser or on a phone.

## Important Decisions

- What is shown is always "server notebook + unsent queue". The queue survives sign-out and an expired session (keyed
  by user, sent only once the server confirms that user); the device copy of the notebook is cleared with the other
  boot caches.
- A 400 or 404 from this API drops the write with a notice; every other failure keeps it.
- `DEC_REGISTER.md` is untouched: the notebook implements no DEC and feeds nothing into energy, PAL or macros, so
  the trio rule's third file has nothing to record.
- No drag-and-drop in v1; the menus reorder and move.

## Next Step

Deployed 2026-12-27 (merge `93248f1`). Not checked: a real phone (soft keyboard, iOS Safari), dark theme, plan 2 live.

## QATEST and agent sign-in (same day)

- QATEST passed at 390 px on local dev against the live database: days, moves, sets, a refused value, a past-dated
  set with chart and record, a set kept offline and across a reload then sent once, reorder, move, rename, delete.
  The weight chart's SVG matched the previous component's except for the gradient id. Trial records were deleted.
- Found and fixed there: the day name at the top of a move's sheet was cut off.
- `agent-login` no longer needs a secret or a developer step (owner decision). The endpoint itself allows only
  `*@local.dev` accounts, only loopback requests, and never a deployment; `scripts/agent-mint.mjs` was removed.
  Forged ngrok-style requests, a LAN address, real email domains and cross-site requests all got a 404; a real ngrok
  tunnel was not opened. The refusal on a deployment is by code only, not exercised.

## Follow-up: set entry on the board (same day, `feature/workout-set-entry`)

- Owner feedback from a phone: the board gave no visible way to enter a set, the lists were too wide, and the sheet
  closed too easily. Now: "+ Set" on every card, a first set in "+ Hareket", narrow lists, a two-stage sheet.
- Fixed on the way: labels in sheets pointed at fields on the page behind (`useId` in portals); native scrollbars and
  the date icon stayed light in the dark theme (`color-scheme`).
- Checked at 390 px on local dev with simulated touch: both stages, the flick and the long drag; reps and time moves
  with a first set; dark theme; plan 2's own notebook, emptied with the plan.
- Also checked, older open items: a plan-2 goal and weight saved together survive a reload; an unsaved plan edit is
  offered back in a reopened tab; "Yedim" survives a reload; a session whose stored expiry was set to the past is
  refreshed on the next open.
- Not checked: a real phone (soft keyboard, iOS Safari).

## Follow-up: look, splash and split (same day, `feature/frequent-foods`)

- Owner picked from four drawn options: squared paper, an icon, and day colours as pencil scribbles; the closed card uses
  three-letter day names so the moves line up.
- Boot splash: the logo, name and bar are back at the owner's request. The earlier jump came from a second logo taking the
  place of Android's own; now the content fades in on the same white. In a production build the splash never moved and
  its opacity never dropped.
- `PersonalPlanView.tsx` split into six components. The closed, open and editing pages rendered the same markup before
  and after; saving, excluding a food and source jumps were exercised.
- Not checked: a real phone.
