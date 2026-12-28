# Current State

_Last updated: 2026-12-28._

This file describes the current project state and how to continue from it. It is not a historical session log,
architecture document, roadmap, or task archive. The historical record of past sessions is a separate thing:
[`session-checkpoints/`](session-checkpoints/README.md). Rules live in [`CLAUDE.md`](../CLAUDE.md).

## Current Objective

The training notebook, its new look, frequent foods and the calmer boot splash are deployed. Allergy
warnings in the Meal Plan's food list are deployed too. Checks on a real phone remain.

## Current State

- **Repo (2026-12-28):** before this commit, `master` = `origin/master` = `2ed957b`; production runs the merge of `feature/workout-paste-back-arrow`
  (stamp in `/api/keep-alive`). Serena was
  removed from the repo on 2026-12-27; `.serena/` stays gitignored.
- **Shipped and deployed 2026-12-28 — pasting sets, back arrows:** "Eski kayıtları yapıştır" on the training notebook's
  board and in a move's sheet reads typed or dictated sets and previews them. Views opened inside a sheet (weight entry and
  paste, a picked food, the meal form, a new batch) have the back arrow; their X closes the whole sheet. No migration.
  Checked locally at phone width; dictation itself not tried on a real phone.
- **Shipped and deployed 2026-12-28 — pasting old weights:** "Eski kayıtları yapıştır" in Kilo geçmişi and on the empty
  Kilo takibi card takes lines like `12.12 78,4`, previews them and saves up to 500 in one request. No migration.
  Checked locally at phone width, light and dark; not on a real phone.
- **Shipped and deployed 2026-12-28 — sheets and exclusions:** Kilo geçmişi, Ürünler, Yemekler and the
  batch sheets open tall at one height and close in two stages, like the notebook. The exclusion reason is asked in a
  pop-up; the 14 allergen groups cite their regulation. Yemekler says how many meals exclusions hide and why; "Sevmiyorum"
  for a group no longer hides foods never checked for it. No migration. Checked locally at phone width; light and dark.
- **Shipped and deployed 2026-12-28 — sugar and salt:** Besin Değerleri shows total sugar and
  salt per 100 g in the list and in Karşılaştır; unknown values read "bilinmiyor". `supabase/36-nutrition-sugar-salt.sql`
  adds the columns and the values (86 of 98 active foods have sugar, 93 have salt) and was applied
  2026-12-28 (counts checked through the API). No daily total. Checked locally at phone width, light and dark, with the seed's values.
- **Shipped and deployed 2026-12-28 — training board look, allergy badges:** the closed notebook card lists seven days before "+N
  gün"; a move's sheet has a back arrow to the board, and its X now closes the whole notebook; lists on the board are
  framed in their day's colour with a tint fading downwards, and move cards have an ink mark in the scribble's colour beside the name; planned foods
  that match a marked allergy carry an "Alerji" badge. No migration. Checked locally at phone
  width, light and dark.
- **Shipped and deployed 2026-12-28 — allergy warnings:** foods marked "Alerjim var" (or known to be in such
  a group) carry a written warning in the "Ürünler" list and search, and adding one asks once more. Foods whose group is
  unknown (most of the catalog) are not flagged one by one; a note on the list says no warning does not mean safe.
  No migration. Checked locally at phone width, light and dark.
- **Shipped and deployed 2026-12-27 — frequent foods and polish:** "Sık kullandıkların" at the top of the Meal Plan's
  "Ürünler" sheet, with the last amount filled in; the closed notebook card lists its days with three-letter move
  names; bottom-nav changes no longer use a View Transition, which froze the sliding pill for 170-240 ms (measured at
  6x CPU slowdown; gone after). The notebook has squared paper, a pencil scribble in each day's colour, and a closed
  card with an icon, three-letter day names and aligned moves. The boot splash shows the logo, name and bar again,
  fading in on a still background instead of jumping. `PersonalPlanView.tsx` (2,523 lines) is split into six `Plan*`
  components, rendering the same page. No migration. Checked locally at phone width, light and dark; the splash's
  hand-over from Android's own launch screen can only be judged on a phone.
- **Shipped and deployed 2026-12-27 — set entry on the training board:** "+ Set" on every card, a first set in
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
  fikirler" section (open state per device, `grocery.eveningIdeasOpen.v1`); bottom-nav switches are animated
  (`src/lib/pageTransition.ts`), the nav pill slides, and each section keeps its scroll position.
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
- **Branches and worktrees:** cleaned 2026-12-27; no worktree and no merged branch remains. The one leftover is the
  remote `origin/docs/organize-roadmap-mvp-files`: one unmerged commit (`33c72b8`, another author) that only moves the
  roadmap/MVP files to `docs/roadmap/`, overtaken by `docs/mvp-scope/`. Deleting it is the owner's call.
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

12. **Allergy warnings cover the "Alerjim var" reason only.** "Emin değilim" and old entries with no reason carry no
    warning in the Meal Plan's "Ürünler" list, though `MealFoodPicker` hides such foods. Owner's call.

13. **One allergen group marked "Alerjim var" can hide all 32 ready meals**, because most foods were never checked for it
    (item 6). Yemekler now says so. Filling the data, or an explicit "show anyway" with a warning, is the owner's call.

## Next Step

Try the notebook on a phone (soft keyboard, iOS Safari, the two-stage swipe): only a simulated phone was used.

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
