# Antrenman defteri (workout notebook) Implementation Plan

> Work on branch `feature/workout-notebook` in the shared checkout (no worktrees). **Do not commit, merge, push or
> deploy** — the developer commits after testing (CLAUDE.md § Git shorthand).

**Goal:** A Trello-shaped training notebook on Kişisel Plan: training days as lists, moves as cards, dated sets with
progress on each card, synced per account and plan.

**Architecture:** Three tables (migration 35) served as `?_resource=workouts` inside `api/personal-plan.ts`. The
client keeps the server's notebook plus a persisted queue of unsent writes; what is shown is always
`queue applied over notebook`, so a write is visible at once and survives a dropped connection or a closed app.

**Tech Stack:** Preact + TypeScript, Tailwind v4, Vercel Function, Supabase PostgREST + RLS.

**Spec:** [`2026-12-27-workout-notebook-design.md`](../specs/2026-12-27-workout-notebook-design.md)

## Global Constraints

- No new `api/*.ts` file (12-function limit). No drag library. No test framework or test files: checks are
  `npm run build`, `npx --no-install tsc -p api/tsconfig.json` and throwaway scripts in the scratchpad.
- Migration 35 is applied by the developer, before any deploy.
- Ranges: day name 1–40, move name 1–60, reps 1–500, kg 0–500 (optional), duration 1–36000 s; `performed_on` is the
  device's local date, 2000-01-01 to server UTC today + 1.
- Copy is Turkish; sheets on `BottomSheet`; `SmoothPillTabs` inside a sheet pass `surface="card"`.
- Nothing here feeds energy, PAL or macros.

## Review Focus

1. A set logged with no connection, app closed, then reopened: still there, and sent once with no duplicate.
2. A queued write whose parent was deleted on another device: dropped with a notice, not blocking the queue forever.
3. A missing or failing endpoint (404 HTML page, 502): never treated as a rejection, so the queue is kept.
4. Another account signing in on the same browser: never sees or sends the first account's queue.
5. Deleting plan 2: its unsent writes must not land in a later plan 2.

---

### Task 1: Tables and API

**Files:** create `supabase/35-workout-notebook.sql`; modify `api/personal-plan.ts`, `vercel.json`,
`api/auth-delete-account.ts` (comment).

**Produces** (all caller-scoped, `/api/workouts`):
- `GET ?plan=1|2` → `{ days: [{ id, name, position, exercises: [{ id, day_id, name, measure, position, sets: [...] }] }] }`
- `PUT { kind: "day", id, plan, name, position }` → `{ days }`
- `PUT { kind: "exercise", id, day_id, name, measure, position }` → `{ exercises }` (all of the plan's, since a move
  touches two days)
- `PUT { kind: "set", id, exercise_id, performed_on, position, reps, weight_kg, duration_sec }` →
  `{ exercise_id, sets }`
- `PUT { kind: "order", of: "day" | "exercise", plan | day_id, ids }` → `{ days }` or `{ exercises }`
- `DELETE ?kind=day|exercise|set&id=` → the same container; `DELETE ?plan=2` → `{ ok: true }`
- 400 invalid, 404 unknown row or parent, 409 no profile / no second plan, 502 Supabase. A day never changes plan, a
  move never changes measure or plan.

- [x] Migration, rewrite, handler
- [x] `tsc -p api/tsconfig.json`; scratch script drives the handler against a fake PostgREST

### Task 2: Client model and queue

**Files:** create `src/lib/workoutLog.ts` (types, requests, pure helpers), `src/lib/workoutStore.ts` (queue, cache,
sync), `src/hooks/useWorkoutNotebook.ts`; modify `src/lib/bootCache.ts`, `src/App.tsx`, `src/hooks/useAuth.ts`.

**Produces:**
- `WorkoutOp` (`putDay | putExercise | putSet | order | delete`), `applyOp(notebook, op)`
- `sessionsOf`, `bestSet`, `summarizeSession`, `progressPoints`, `prefillFor`, `latestTraining`
- `getWorkoutStore(userId, plan)` → `{ getState, subscribe, enqueue, load, retry, clear }`; `startWorkoutSync(userId)`
- Keys: `grocery.workoutCache.v1:<userId>:<plan>` (cleared with the boot caches) and
  `grocery.workoutQueue.v1:<userId>:<plan>` (kept through sign-out, or an expired session would lose sets; removed on
  account deletion). Sending starts only once the server confirmed the identity.

- [x] Helpers, store, hook, wiring
- [x] Scratch script for the helpers and Review Focus 1–3, 5

### Task 3: Screens

**Files:** create `src/components/SeriesChart.tsx`, `WorkoutNotebookCard.tsx`, `WorkoutBoardSheet.tsx`,
`WorkoutItemMenu.tsx`, `WorkoutExerciseSheet.tsx`, `WorkoutSetForm.tsx`; modify `WeightChart.tsx` (thin wrapper over
`SeriesChart`), `src/lib/weightLog.ts` (`chartPoints` over a value series), `PersonalPlanView.tsx`, `App.tsx`
(placeholder).

- [x] Chart generalised; the weight chart looks as before
- [x] Card, board, move sheet; "Bu planı sil" also empties plan 2's notebook
- [x] `npm run build`; screens driven by a throwaway DOM script
- [x] QATEST at phone width, after migration 35 is applied

### Task 4: Docs

The files listed in the spec's "Docs to update when it ships", plus `docs/operations.md` (rewrite, migration order).
