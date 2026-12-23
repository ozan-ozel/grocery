# Current State

_Last updated: 2026-12-22._

This file describes the current project state and how to continue from it. It is not a historical session log,
architecture document, roadmap, or task archive. The historical record of past sessions is a separate thing:
[`session-checkpoints/`](session-checkpoints/README.md). Rules live in [`CLAUDE.md`](../CLAUDE.md).

## Current Objective

Relaunch polish, deployed to production at the owner's request. The 2026-12-22 batch (`fa39c6b`: splash logo,
decimal-comma input, lighter Arduvaz theme with a theme-coloured active-tab ring, Kişisel Plan edit lock) is
live; the follow-up on `fix/personal-plan-sign-out-and-back-guard` (personal-plan caches cleared on sign-out,
back button closes edit mode) is being merged and deployed. Next is the owner's check of production.

## Current State

- **Repo (verified with git):** `master` and `origin/master` were at `ac941ba` (live) before 2026-12-23's six
  stacked branches were merged on top and pushed: `fix/agent-session-ignore-retry`, `feature/plan-draft-restore`,
  `feature/sw-update-bar`, `feature/scope-attestation-sync`, `feature/meal-eaten-flag`, `feature/evdekiler`.
  **Not deployed yet**; migrations 31 and 32 are already applied to the live database, so the deploy is unblocked.
- **Catalog polish (earlier, shipped):**
  - **Code:** the catalog code was written by a Codex session and reviewed here. `npm run build` passes.
  - **Data:** `supabase/29-nutrition-catalog-polish.sql` is applied live (103 rows, 98 active, 35 with
    allergen mappings). `data/ready-meals.json` has dry-weight portions and new canned and snack meals.
  - **Planning macros:** `src/lib/planningMacros.ts` replaces the range midpoints.
  - **Docs:** the docs and the roadmap/mvp-scope/DEC trio (DEC-056/061/066) are updated.
  - Evidence: [10-29-02](session-checkpoints/2026-10-29-02-catalog-portions-polish.md). Data decisions:
    [`data/catalog-review-2026-10-29.md`](../data/catalog-review-2026-10-29.md).
- **QA environment:** the local server and the ngrok tunnel were stopped (MOBILEDOWN). `agent-session down`
  failed to restore `.vercelignore` again; it was restored by hand and has no git diff.
- **Other local branches:** left untouched. The remote-only `origin/docs/organize-roadmap-mvp-files` branch
  remains unexamined.
- **Worktree: one exists** — `D:/CodeSpace/grocery.worktrees/simple-test-setup` on `agents/simple-test-setup`
  (`e999c02`), despite the no-worktrees rule. Not created by these sessions; left for the owner to remove.
- **Recently shipped to `master` (all pushed):** meal-plan active-plan label (`51901d9`); two personal plans
  (`0be9efc`); white home-screen icon (`140d1aa`); rename/sources/safety (`1ebe9b4`); relaunch audit (`d2adb35`); SN4 book citation in Kişisel Plan sources (`6e65f11`); meal-plan UI
  polish batch (`75abe85`); MOBILEUP/MOBILEDOWN docs (`3d0dc77`); DEC-033 protein-target consumer (`a1aad83`..`d77c0ef`).
- **Deploy state:** `GET /api/keep-alive` and the bottom of Settings show the live commit. Deploys are manual
  (see [`operations.md`](operations.md)).

## Open items

0. **Supabase keep-alive: first cron run unconfirmed.** Deployed to production on 2026-12-14; `/api/keep-alive`
   answered `{"ok":true}` there. No scheduled run (03, 11, 19 UTC) has been seen yet in Vercel's cron logs.
0b. **Session refresh deployed 2026-12-14, not yet seen live.** The server now refreshes an expired access token
   (`withSessionCookies` in `lib/auth.ts`) and `src/lib/apiFetch.ts` retries once after a 401. Confirm by staying
   signed in past the 1-hour token expiry; also check sign-out and account deletion.
0c. **CSP enforced since 2026-12-22.** No violations in a signed-in walk of every section under report-only, and a
   local load of the built app with the enforcing header worked (scripts, styles, Google Fonts, the inline theme
   script). The service worker could not be checked locally; confirm it still registers on production.
0d. **Multi-item voice entry deployed 2026-12-21, not yet tried with real phone dictation.** "artı" / "+" / comma
   split the "Ürün ekle" line (`src/lib/entryParser.ts`). Check how Android and iPhone actually write "artı".
0e. **PWA and offline shopping list: tested only against a fake local backend.** Still to try on real phones:
   Add to Home Screen, Google sign-in inside the installed iPhone app, and an offline edit in a shop. Rules:
   [`architecture.md`](architecture.md) § Offline & PWA.
0f. **Two personal plans: shipped 2026-12-22, migration 30 applied.** QATEST on local dev passed (add, rename,
   switch, reload, old-client PUT keeps plan 2, delete). Yemek Planı shows "Plan: <name>" whenever two plans
   exist, also when the active plan has no feasible auto target.
0h. **Kişisel Plan edit lock: profile edits save only on Kaydet.** Onboarding and the "Önerilmesin" exclusions
   still save as they change. The back button closes edit mode and asks first when something changed (checked
   in Chrome with the browser's back, not on a phone's hardware button); closing the app on a phone no longer
   loses an unsaved draft: it is kept on the device and offered back on the next visit (on `master`,
   not deployed or tried on a phone yet). A waiting service worker now shows a "Yeni sürüm hazır" bar
   (`feature/sw-update-bar`; checked in Chrome with a local build).
0g. **Cached personal plans are cleared on sign-out** by `clearBootCaches` (checked: 2 keys before sign-out, 0
   after, the plan reloaded from the server on sign-in). The scope attestation stays on the device.
1. **Catalog polish + account-isolation fix: owner production test pending.** Isolation-fix gaps from its QA: "Bitir" onboarding submission, concurrent switching in another tab, mobile and
   production were not tested ([10-29-01](session-checkpoints/2026-10-29-01-qatest-account-isolation.md)).
   Cross-device scope attestation: on `master`, not deployed (migration 31 applied to the
   live database 2026-12-23; untested with a signed-in session).
2. **Catalog data follow-ups** (from the review): baldo brand record, eski kaşar and karabuğday ekmeği labels
   are unverified. Tomato-sauce sardines and canned corn are not seeded without a Turkish primary label.
   DEC-061 allergen coverage stays `PARTIAL` (35/103).
3. **Owner decisions awaiting approval from the audit** (`docs/product-relaunch/00-current-state.md`):
   - PAL re-anchoring.
   - An eaten flag on `meal_entries`: on `master`, not deployed (migration 32 applied to the
     live database 2026-12-23: 126 past entries backfilled as eaten; untested with a signed-in session). Owner choices: card shows eaten + planned, "Yedim" per
     meal slot, entries before the migration day count as eaten.
   - A "Bugün ne pişirsem?" section: built as the Yemekler sheet's "Evdekiler" tab, on `master` and
     deployed (`DEC-065`, plan `docs/superpowers/plans/2026-12-23-evdekiler.md`); untested in the app. No
     migration. Follow-up on `feature/evdekiler-slot-and-missing` (not merged): slot filter and "Listeye ekle"
     for the missing foods (spec's Follow-up section).
   - The owner's profile (age 25, male equation) used in the audit is unconfirmed.
   - The macro-consistency item (default macro grams summing to ~2740 kcal against 2470) is now handled in the
     Meal Plan by `planningMacros`. Whether the audit item is closed is the owner's call.
4. **Ignore restoration: fixed, not yet seen in a real failure.** The locking process was the running `vercel dev` (`File.Replace`:
   file in use, reproduced 2026-12-23). `down` now retries the restore after stopping the server
   (on `master`); the retry was checked with a simulated lock.
5. **Schema is not reproducible from the repo:** there is no `CREATE TABLE` for `nutrition`; closing this needs a
   schema-only dump of the live table from the developer. See [`architecture.md`](architecture.md) (Persistence &
   schema map).
6. **Meal-plan entries saved before 2026-09-21 may reorder on reload** (shared `position`; no backfill). Source:
   checkpoint [09-21-01](session-checkpoints/2026-09-21-01-meal-plan-cards-clear-undo.md).
7. **Stale pointers in historical records, left alone on purpose** (old `SESSION_FOLLOWUP.md` name, retired
   architecture headings); they are snapshots.

## Next Step

The owner deploys (`npm run deploy:prod`) and tests on a signed-in phone: the "Yeni sürüm hazır" bar on the
installed app, an unsaved Kişisel Plan edit surviving an app close, the scope answer reaching a second device,
"Yedim" on a meal slot (card: "+yenen", "N plan" under it) and the Evdekiler tab in the Yemekler sheet. Report any
failures as new open items.

## Constraints and decisions that affect continuation

- **No live app roadmap.** `docs/archive/roadmap.md` is historical. Nutrition scope is `docs/roadmap_v2.md`;
  actionable debt goes in the Open items above.
- **Batch-preparation UI is out of MVP scope** (owner decision, 2026-09-21); hidden behind
  `BATCH_PREP_VISIBLE = false` in `src/components/MealPlanView.tsx`.
- **Food data rule (owner decision, 2026-10-27):** fresh, raw and dry foods from USDA via the hand-picked
  `scripts/usda-mapping.json` (no machine translation); canned/packaged goods from Turkish labels as sold; all
  gram amounts are dry/raw weights.
- **Catalog identity (migration 29):** catalog rows are retired with `is_active = false`, never deleted.
  Equivalence groups and allergen mappings come only from migration, not from a seed upload. Allergen
  mappings are added as known PRESENT only.
- **Checkpoints are historical snapshots, not the current state.** Route around them from
  [`knowledge-map.md`](knowledge-map.md) and the checkpoint index.
- The secrets boundary in `CLAUDE.md` is unchanged and applies to every task.

## Where to look

- What to read for a task: [`knowledge-map.md`](knowledge-map.md).
- How the app works: [`architecture.md`](architecture.md); how to run/deploy/QA it: [`operations.md`](operations.md).
- The relaunch audit: [`product-relaunch/00-current-state.md`](product-relaunch/00-current-state.md).
- History of a specific piece of work: the index in [`session-checkpoints/README.md`](session-checkpoints/README.md).
