# Current State

_Last updated: 2026-12-27._

This file describes the current project state and how to continue from it. It is not a historical session log,
architecture document, roadmap, or task archive. The historical record of past sessions is a separate thing:
[`session-checkpoints/`](session-checkpoints/README.md). Rules live in [`CLAUDE.md`](../CLAUDE.md).

## Current Objective

The training notebook is deployed; its follow-up (set entry on the board, narrow lists, two-stage sheet) is built
and checked locally, not deployed. Checks on a real phone remain.

## Current State

- **Repo (2026-12-27):** before this commit, `master` = `origin/master` = `d78dcde`, docs and the Serena removal only since `93248f1` (merge of
  `feature/workout-notebook`: the training notebook and the secret-free, local-only `agent-login`). Production runs
  `93248f1` (stamp `93248f1-dirty`, `/api/keep-alive`), which also carries the update badge (`9a2ff1a`). Serena was
  removed from the repo on 2026-12-27; `.serena/` stays gitignored.
- **Built 2026-12-27 on `feature/workout-set-entry`, not deployed:** "+ Set" on every card, a first set in
  "+ Hareket", narrow lists, a board sheet that closes in two stages, sheet labels tied to their own fields, dark
  native scrollbars. No migration. Checked at phone width with simulated touch.
- **Shipped and deployed 2026-12-27 — training notebook ("Antrenman defteri"):** training days, moves and dated sets
  on Kişisel Plan, with an unsent-writes queue. `supabase/35-workout-notebook.sql` **applied to Supabase
  2026-12-27** (tables, RLS, indexes verified); local QATEST at phone width **passed**
  2026-12-27. What it does: [`architecture.md`](architecture.md) § Personal meal planning → Training notebook; record:
  [12-27-01](session-checkpoints/2026-12-27-01-workout-notebook.md).
- **Shipped and deployed 2026-12-27:** sheets and modals portaled to `<body>` (the bottom nav no longer cuts them
  off) and animated on every close path; whole Kilo takibi card opens the history; Profil header toggles; press
  glow on collapsible cards; no red flash when "Nasıl hesaplanıyor?" / "Kaynaklar" close; the gradient edge stops
  after four sweeps; the nav pill moves on the press; redesigned weight chart. Build-checked; not checked live.
- **Shipped and deployed 2026-12-26:** Meal Plan's evening suggestions are a closed-by-default "Akşam için
  fikirler" section (open state per device, `grocery.eveningIdeasOpen.v1`); bottom-nav switches animate with a
  View Transition (`src/lib/pageTransition.ts`), the nav pill slides, and each section keeps its scroll position.
  Build-checked; not checked live.
- **Shipped and deployed 2026-12-25 — polish after the weight log:** a foldable Profil card on Kişisel Plan, four
  earlier entries beside the weight chart, a confirm before an entry overwrites another on the same day, unclipped
  focus rings in the weight sheets, and loading skeletons matched to their pages (a Kilo takibi skeleton; Besin
  Değerleri follows the URL's scope; Kişisel Plan and Yemek Planı spacing). Then: the profile Kaydet asks before
  replacing a different entry for today, focus rings unclipped in five more sheets, a "Güncellemeleri denetle"
  row with the build time in Settings, and `interest-cohort` dropped from the Permissions-Policy header (gone on
  production). Last: the weight card shows "Son 30 günde kayıt yok" instead of an empty chart, close value
  labels on the chart are kept apart, and the leave dialog's Kaydet also asks before replacing today's entry.
  Build-checked; not checked live.
- **Shipped and deployed 2026-12-25 — weight log:** `supabase/33-weight-entries.sql` **applied to Supabase**; a local
  live QATEST **passed** (entries, plan sync, a stale profile PUT ignored, plan-2 isolation, deleting plan 2 clears
  its entries). A final review's fixes followed (a failed entry stays pending per plan and is resent, conditional plan-2
  sync); those fixes are build-checked but not exercised live. What it does: [`architecture.md`](architecture.md) § Personal meal planning → Weight log; plan:
  [`2026-12-25-weight-log.md`](superpowers/plans/2026-12-25-weight-log.md). Any other environment needs migration 33
  before this code runs there (every profile save returns 502 without it).
- **Shipped and deployed since 2026-12-23:** plan draft restore, the "Yeni sürüm hazır" update bar, cross-device
  scope attestation, the "Yedim" eaten flag (migrations 31 and 32 applied live), Evdekiler with its slot filter
  and "Listeye ekle" (owner-tested on a phone), splash without logo and with a dark-theme fade, the macro card's
  "N plan" line, server-side profile range checks in `api/personal-plan.ts`.
- **Verified on production 2026-12-24:** the keep-alive cron reaches Supabase three times a day (edge logs; how to
  check: [`operations.md`](operations.md) § Deployment), and `/sw.js` registers under the enforcing CSP with no
  violations; an offline reload opens the app's own "Bağlantı yok" screen (signed out, desktop Chromium).
- **Update bar checked 2026-12-24** on a local production build in Chromium: "Sonra" hides it, "Yenile" reloads
  into the new version, and closing every tab without "Yenile" also activates the new version on the next open.
- **QA environment:** nothing running; the 2026-12-27 local session was stopped with `agent-session down` and
  `.vercelignore` is restored (deploy-safe).
- **Worktree: one exists** — `D:/CodeSpace/grocery.worktrees/simple-test-setup` on `agents/simple-test-setup`
  (`e999c02`), despite the no-worktrees rule. Not created by these sessions; left for the owner to remove.
- **Other local branches:** many merged branches remain; left untouched. The remote-only
  `origin/docs/organize-roadmap-mvp-files` branch remains unexamined.
- **Catalog data (shipped earlier):** `supabase/29-nutrition-catalog-polish.sql` is live (103 rows, 98 active, 35
  with allergen mappings); planning macros come from `src/lib/planningMacros.ts`. Evidence:
  [10-29-02](session-checkpoints/2026-10-29-02-catalog-portions-polish.md); data decisions:
  [`data/catalog-review-2026-10-29.md`](../data/catalog-review-2026-10-29.md).

## Open items

1. **Untested with a signed-in session (deployed):** the scope answer reaching a second device. (Draft restore after
   a closed tab and "Yedim" on a meal slot passed locally 2026-12-27.)
   The Kişisel Plan back guard was checked only with Chrome's back button, not a phone's hardware button.
2. **Session refresh: checked locally 2026-12-27, not on production.** With the stored expiry set to the past, the
   next open refreshed the session (`withSessionCookies` in `lib/auth.ts`) with no 401. A real 1-hour wait, sign-out
   and account deletion remain unchecked.
3. **Multi-item voice entry (deployed 2026-12-21) not tried with real phone dictation.** "artı" / "+" / comma split
   the "Ürün ekle" line (`src/lib/entryParser.ts`). Check how Android and iPhone actually write "artı".
4. **PWA on real phones:** Add to Home Screen, Google sign-in inside the installed iPhone app, and an offline edit
   in a shop were tested only against a fake local backend. Rules: [`architecture.md`](architecture.md) § Offline
   & PWA.
5. **Account-isolation fix: gaps from its QA** — "Bitir" onboarding submission, concurrent switching in another
   tab, mobile and production were not tested
   ([10-29-01](session-checkpoints/2026-10-29-01-qatest-account-isolation.md)).
6. **Catalog data follow-ups** (from the review): baldo brand record, eski kaşar and karabuğday ekmeği labels are
   unverified. Tomato-sauce sardines and canned corn are not seeded without a Turkish primary label. DEC-061
   allergen coverage stays `PARTIAL` (35/103).
7. **Owner decisions from the audit** (`docs/product-relaunch/00-current-state.md`): PAL re-anchoring; the owner's
   profile used in the audit (age 25, male equation) is unconfirmed; whether the macro-consistency item (handled
   in the Meal Plan by `planningMacros`) is closed.
8. **Schema is not reproducible from the repo:** there is no `CREATE TABLE` for `nutrition`; closing this needs a
   schema-only dump of the live table from the developer. See [`architecture.md`](architecture.md) (Persistence &
   schema map).
9. **Meal-plan entries saved before 2026-09-21 may reorder on reload** (shared `position`; no backfill). Source:
   checkpoint [09-21-01](session-checkpoints/2026-09-21-01-meal-plan-cards-clear-undo.md).
10. **Stale pointers in historical records, left alone on purpose** (old `SESSION_FOLLOWUP.md` name, retired
    architecture headings); they are snapshots.
11. **Sport/activity as an energy input — shipped and deployed 2026-12-26 (merge `67ae18c`); live QATEST passed 2026-12-26.**
    Kişisel Plan's "Sporlarımı gir" path (Krause 16e values,
    [`sport-training-mvp.md`](mvp-scope/sport-training-mvp.md), [plan](superpowers/plans/2026-12-26-sport-activity-energy.md)).
    `supabase/34-personal-plan-activity-detail.sql` **applied to Supabase 2026-12-26** (column verified). Shipped before a live check (owner's
    call, app not public yet). QATEST (local, mobile viewport) passed: save/reload, plan 2 on the dropdown
    beside a detailed plan 1, back-to-dropdown, the >2.5 warning, the 1-14/10-300 block, zero sport rows. It
    found "1,335" printing as "1,33" — fixed with the DEC-047 fluid line, merged (`3a499c0`) and deployed
    2026-12-26. Nothing open here.

## Next Step

Merge and deploy `feature/workout-set-entry`, then try the notebook on a phone (soft keyboard, iOS Safari, the
two-stage swipe): only a simulated phone was used.

Then switch bottom-nav tabs: the page slides in from the new tab's side, the pill lands exactly on each
tab, and scroll positions come back.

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
