# Current State

_Last updated: 2026-12-24._

This file describes the current project state and how to continue from it. It is not a historical session log,
architecture document, roadmap, or task archive. The historical record of past sessions is a separate thing:
[`session-checkpoints/`](session-checkpoints/README.md). Rules live in [`CLAUDE.md`](../CLAUDE.md).

## Current Objective

Relaunch polish is finished and deployed. What remains is the owner's check on a signed-in phone of the features
that were only verified on a desktop or a local build (Next Step).

## Current State

- **Repo (verified with git, 2026-12-24):** `master` = `origin/master` = `2349930`; the working tree only has the
  usual uncommitted `.serena/project.yml`. Production runs `88bc703` (`/api/keep-alive`); everything after it on
  `master` is docs only, so all code on `master` is deployed.
- **Shipped and deployed since 2026-12-23:** plan draft restore, the "Yeni sürüm hazır" update bar, cross-device
  scope attestation, the "Yedim" eaten flag (migrations 31 and 32 applied live), Evdekiler with its slot filter
  and "Listeye ekle" (owner-tested on a phone), splash without logo and with a dark-theme fade, the macro card's
  "N plan" line, server-side profile range checks in `api/personal-plan.ts`.
- **Verified on production 2026-12-24:** the keep-alive cron reaches Supabase three times a day (edge logs; how to
  check: [`operations.md`](operations.md) § Deployment), and `/sw.js` registers under the enforcing CSP with no
  violations; an offline reload opens the app's own "Bağlantı yok" screen (signed out, desktop Chromium).
- **Update bar checked 2026-12-24** on a local production build in Chromium: "Sonra" hides it, "Yenile" reloads
  into the new version, and closing every tab without "Yenile" also activates the new version on the next open.
- **QA environment:** nothing running; `agent-session down` restored `.vercelignore` on its own (retry after the
  server stopped).
- **Worktree: one exists** — `D:/CodeSpace/grocery.worktrees/simple-test-setup` on `agents/simple-test-setup`
  (`e999c02`), despite the no-worktrees rule. Not created by these sessions; left for the owner to remove.
- **Other local branches:** many merged branches remain; left untouched. The remote-only
  `origin/docs/organize-roadmap-mvp-files` branch remains unexamined.
- **Catalog data (shipped earlier):** `supabase/29-nutrition-catalog-polish.sql` is live (103 rows, 98 active, 35
  with allergen mappings); planning macros come from `src/lib/planningMacros.ts`. Evidence:
  [10-29-02](session-checkpoints/2026-10-29-02-catalog-portions-polish.md); data decisions:
  [`data/catalog-review-2026-10-29.md`](../data/catalog-review-2026-10-29.md).

## Open items

1. **Untested with a signed-in session (deployed):** an unsaved Kişisel Plan edit surviving an app close, the
   scope answer reaching a second device, and "Yedim" on a meal slot (126 past entries were backfilled as eaten).
   The Kişisel Plan back guard was checked only with Chrome's back button, not a phone's hardware button.
2. **Session refresh deployed 2026-12-14, not yet seen live.** The server refreshes an expired access token
   (`withSessionCookies` in `lib/auth.ts`) and `src/lib/apiFetch.ts` retries once after a 401. Confirm by staying
   signed in past the 1-hour token expiry; also check sign-out and account deletion.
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
11. **Unrecognised `interest-cohort` in the Permissions-Policy header** (`vercel.json`) logs a console warning on
    production; harmless, removable in one line with the next deploy.

## Next Step

The owner tests open item 1 on a signed-in phone (draft restore after an app close, scope on a second device,
"Yedim" with the card's "+yenen" and "N plan"). Report any failures as new open items.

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
