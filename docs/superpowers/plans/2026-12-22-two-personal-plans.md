# Two Personal Plans Implementation Plan

> **For agentic workers:** execute this plan task by task in the shared checkout on branch
> `feature/two-personal-plans` (plain branch, no worktrees). Steps use checkbox (`- [ ]`) syntax.
> **Do not commit, merge, push or deploy** — the developer commits after testing (CLAUDE.md § Git shorthand).

**Goal:** Let one account keep up to two named personal plans (for example "Kilo verme" and "Koruma") and
switch which one drives the meal plan's daily targets.

**Architecture:** The existing `personal_plan` row (one per user) stays plan 1. Two additive columns hold the
optional second plan's body fields and which plan is active. Food and allergen exclusions stay top-level and are
shared by both plans (same person, same allergies). The client keeps both plans in one shared store, and
`useMealPersonalization` keeps returning `profile` = the active plan's fields + the shared exclusions, so every
existing consumer (meal plan, remaining-today, onboarding) works unchanged.

**Tech Stack:** Preact + TypeScript (Vite), Vercel Function `api/personal-plan.ts`, Supabase PostgREST + RLS.

**Spec:** this file (the design was agreed in chat on 2026-12-22: approach 1 — two separate named plans,
switchable, second plan starts as a copy of the active one, exclusions shared).

## Global Constraints

- Max **2** plans per account. No third plan, no plan list beyond two.
- No new `api/*.ts` file (Vercel Hobby 12-function limit). Everything stays in `api/personal-plan.ts`.
- No test framework or test files. Verification = `npm run build`, `npx --no-install tsc -p api/tsconfig.json`,
  and throwaway scripts in the session scratchpad that are deleted afterwards.
- Never read or touch `.env*` files or secret values; never run `agent-mint`, `node --env-file`, `vercel env pull`.
- The SQL migration is applied by the developer by hand in the Supabase SQL editor. Do not try to run it.
- User-facing copy is Turkish. Tabs use `SmoothPillTabs` (`src/components/ui/smooth-pill.tsx`), `surface="page"`
  here (the switcher sits on the page background, not in a card).
- Plan name: trimmed, at most 40 characters — longer names are **cut**, never rejected (existing rows and old
  clients may hold longer ones). An empty name falls back to `"Plan 1"` / `"Plan 2"` before saving.
- **Only user actions save.** Painting from the cache or from the server never schedules a PUT. A device that has
  not loaded the server copy this session never sends `second_plan` / `active_plan` (see Task 4) — otherwise a
  device whose cache predates plan 2 would delete it.
- Old clients (cached PWA bundles) that PUT without the new fields must not wipe the second plan.

## Review Focus

1. A PUT from an old client (no `second_plan` / `active_plan` keys) must leave both columns untouched — the API
   only writes keys that are present in the body.
2. Switching plans while a debounced save is pending must persist the final state once, not an old snapshot —
   one shared store per user, one debounce timer.
3. `PersonalPlanView`, `MealPlanView`, `useRemainingToday` and `App`'s onboarding each mount their own `useMealPersonalization`;
   after a switch in Kişisel Plan, all of them must show the newly active plan without a reload.
4. Deleting plan 2 while it is active must fall back to plan 1 and the meal plan's targets must follow.
5. The untouched `DEFAULT_PROFILE` must still never be saved to the server (the Meal Plan's setup prompt depends
   on it — see the comment in `useMealPersonalization`).

---

### Task 1: Database migration

**Files:**
- Create: `supabase/30-personal-plan-second-plan.sql`

- [ ] **Step 1: Write the migration** (idempotent, additive only):
  - `alter table public.personal_plan add column if not exists second_plan jsonb;` — null = no second plan.
    Shape: `{ name, equation_sex, age_years, height_cm, weight_kg, activity, goal, waist_cm }` (same names and
    meanings as the top-level columns, `waist_cm` nullable).
  - `alter table public.personal_plan add column if not exists active_plan smallint not null default 1;`
  - Add check constraint `personal_plan_active_plan_check` (`active_plan in (1, 2)`) inside a `do $$ … $$`
    block that skips it if it already exists. Add a second check
    `personal_plan_active_needs_second` (`active_plan = 1 or second_plan is not null`), same guard.
  - Header comment: what it adds, "run after 15", "apply before deploying the code that reads it". It is additive,
    so applying it early is safe for the current code, and rolling the code back needs no SQL change.
  - RLS: none needed (same table, same `personal_plan_all` policy). Account deletion already cascades the row.

### Task 2: API — read and write the new columns

**Files:**
- Modify: `api/personal-plan.ts` (`PersonalPlanRow`, `SELECT_COLS`, `handleWrite`, header comment)

**Interfaces:**
- Produces (wire format): `PersonalPlanRow` gains `second_plan: SecondPlanRow | null` and `active_plan: 1 | 2`,
  where `SecondPlanRow = { name: string; equation_sex: string; age_years: number; height_cm: number;
  weight_kg: number; activity: string; goal: string; waist_cm: number | null }`.
  `PUT` accepts optional `second_plan` (object or `null`) and optional `active_plan` (1 | 2).

- [ ] **Step 1:** Add both columns to `SELECT_COLS` and to `PersonalPlanRow`.
- [ ] **Step 2:** Add `parseSecondPlan(value: unknown): SecondPlanRow | null | "invalid"` reusing the same rules
  as the top-level body fields (non-empty trimmed name ≤ 40 chars, `VALID_SEX`, `VALID_ACTIVITY`, `VALID_GOAL`,
  finite numbers, optional `waist_cm`). Unknown keys are dropped.
- [ ] **Step 3:** In `handleWrite`: the two new keys travel together. If either is present, both must be
  (400 otherwise); validate them and add both to the payload; 400 if `active_plan === 2` and `second_plan` is
  `null`. If neither is present (old client), put neither in the payload — PostgREST's merge-duplicates upsert
  then leaves both columns untouched. Cut the top-level name and the second plan's name to 40 characters
  (`.slice(0, 40)` after trim) instead of rejecting.
- [ ] **Step 4:** Update the header comment (two plans, shared exclusions, old clients keep working).
- [ ] **Step 5:** Run `npx --no-install tsc -p api/tsconfig.json` → no output, exit 0.

### Task 3: Client model and wire mapping

**Files:**
- Modify: `src/lib/mealPersonalization.ts` (types only)
- Create: `src/lib/personalPlans.ts` (pure functions, no React, no I/O)
- Modify: `src/lib/personalPlan.ts` (`fromRow`, `fetchPersonalPlan`, `savePersonalPlan`)

**Interfaces (Produces):**
```ts
// mealPersonalization.ts
export type PlanBody = Omit<PersonalProfile, "foodExclusions" | "allergenExclusions">;
export type PlanSlot = 1 | 2;
export type PersonalPlans = {
  primary: PlanBody;
  second: PlanBody | null;
  active: PlanSlot;
  foodExclusions: FoodExclusion[];
  allergenExclusions: AllergenClassExclusion[];
};

// personalPlans.ts
export const MAX_PLANS = 2;
export const PLAN_NAME_MAX = 40;
export function plansFromProfile(profile: PersonalProfile): PersonalPlans;      // active 1, second null
export function activeProfile(plans: PersonalPlans): PersonalProfile;           // active body + shared exclusions
export function applyProfile(plans: PersonalPlans, next: PersonalProfile): PersonalPlans; // body → active slot, exclusions → shared
export function addSecondPlan(plans: PersonalPlans, name: string): PersonalPlans;    // copy of active body, given name, active 2; no-op if second exists
export function removeSecondPlan(plans: PersonalPlans): PersonalPlans;               // second null, active 1
export function switchPlan(plans: PersonalPlans, slot: PlanSlot): PersonalPlans;     // no-op if slot 2 and second null
export function planName(plans: PersonalPlans, slot: PlanSlot): string;              // trimmed name or "Plan 1"/"Plan 2"
export function normalizePlans(plans: PersonalPlans): PersonalPlans;                 // trims names, applies fallbacks, ≤ 40 chars, active 1 if second null

// personalPlan.ts
// null = the server has no row; undefined = the request failed (today both are null — split them).
export function fetchPersonalPlan(userId: string): Promise<PersonalPlans | null | undefined>;
// includeStructure false → the body leaves out second_plan and active_plan entirely.
export async function savePersonalPlan(plans: PersonalPlans, includeStructure: boolean): Promise<boolean>;
```

- [ ] **Step 1:** Add the types. Keep `PersonalProfile` as it is.
- [ ] **Step 2:** Write `src/lib/personalPlans.ts` with the functions above. All return new objects; none mutate.
- [ ] **Step 3:** `fromRow` returns `PersonalPlans` (`second_plan` → `second`, missing/unknown `active_plan` → 1,
  `active_plan` 2 with null `second_plan` → 1). `savePersonalPlan` sends the top-level fields from `primary`
  (not from the active plan) and the shared exclusions, plus — only when `includeStructure` — `second_plan`
  (snake_case, or `null`) and `active_plan`. Keep the in-flight de-duplication in `fetchPersonalPlan`.
- [ ] **Step 4:** `personalPlans.ts` may only use type imports or relative imports (esbuild does not know the `@/`
  alias). Throwaway check: bundle `src/lib/personalPlans.ts` with
  `npx --no-install esbuild src/lib/personalPlans.ts --format=esm --outfile=<scratchpad>/pp.mjs` and run a small
  node script that asserts: `activeProfile(plansFromProfile(p))` deep-equals `p`; `addSecondPlan` copies the
  active body and sets active 2; an edit via `applyProfile` on plan 2 leaves `primary` untouched and changes the
  shared exclusions for both; `removeSecondPlan` while active 2 → active 1; `switchPlan(…, 2)` with no second is
  a no-op; `normalizePlans` turns `"  "` into `"Plan 2"` and cuts a 50-char name to 40. Print `N/N ok`.
  Delete both files afterwards.

### Task 4: One shared store in `useMealPersonalization`

**Files:**
- Modify: `src/hooks/useMealPersonalization.ts`

**Interfaces:**
- Consumes: Task 3.
- Produces — the hook keeps every field it returns today (`profile`, `hasSavedProfile`, `remoteChecked`,
  `saveError`, `retrySave`, `targets`, `update`, `setEquationSex`, `setActivity`, `setGoal`) with the same
  meaning for the **active** plan, and adds:
  `plans: PersonalPlans`, `activePlan: PlanSlot`, `planNames: [string, string | null]`,
  `switchPlan(slot: PlanSlot): void`, `addSecondPlan(): void` (name `"Plan 2"`),
  `removeSecondPlan(): void`, `renamePlan(slot: PlanSlot, name: string): void`.

- [ ] **Step 1:** Move the state out of the component into a small module-level store keyed by `userId`
  (`Map<string | null, Entry>` with `{ plans, hasSaved, remoteChecked, remoteLoaded, structureTouched,
  saveError }`, plus a timer and listeners kept beside it), read with `useSyncExternalStore` (works through
  `preact/compat`'s `react` alias). Rules:
  - `getSnapshot` returns the entry object itself; every change replaces the entry immutably (a fresh object per
    `getSnapshot` call makes the hook loop).
  - The remote fetch starts from a `useEffect` (once per user; keep `fetchPersonalPlan`'s de-dupe), never inside
    `getSnapshot`. A server result (`PersonalPlans`) replaces `plans` and sets `remoteLoaded`; `null` (no row)
    also sets `remoteLoaded`; `undefined` (failed) sets only `remoteChecked`. None of these schedule a save.
  - One debounced save (`SAVE_DEBOUNCE_MS` = 600) per user, scheduled **only** by the mutations below.
    It calls `savePersonalPlan(normalizePlans(plans), remoteLoaded || structureTouched)`.
    `addSecondPlan`, `removeSecondPlan` and `switchPlan` set `structureTouched`.
  - Memoise `activeProfile` per `plans` object (a `WeakMap`), so `profile` keeps its identity between renders
    (`MealPlanView` uses it in effect dependencies).
  - Keep exporting `DEFAULT_PROFILE` (`useRemainingToday` imports it).
- [ ] **Step 2:** Cache: new key `grocery.personalPlan.v2:<userId>` holding `PersonalPlans`. When it is missing,
  read the old `grocery.personalPlan.v1:<userId>` profile (through the existing `migrateCachedProfile`) and wrap
  it with `plansFromProfile`. Keep writing v1 too, with the **primary** body plus the shared exclusions (what the
  server's top-level columns mean), so an older bundle never pushes plan 2's body over plan 1.
  `hasSavedProfileLocally` checks either key. Signed out (`userId` null): keep today's behaviour on the bare
  `grocery.personalPlan.v1` key, one plan only, no server calls.
- [ ] **Step 3:** Keep the "never persist the untouched default" rule: the store starts from a module-level
  `DEFAULT_PLANS = plansFromProfile(DEFAULT_PROFILE)` and skips cache writes and saves while
  `plans === DEFAULT_PLANS` (identity, like today), so `activeProfile(DEFAULT_PLANS)` keeps today's defaults.
- [ ] **Step 4:** Every mutation reads the store's **current** entry at call time, never the `plans` captured at
  render (onboarding calls `update` six times in a row, `App.tsx` ~642-647). `update(key, value)` resolves a
  function `value` against the current active profile's field (`PersonalPlanView` calls
  `update("allergenExclusions", current => …)`), then `applyProfile(current, {...activeProfile(current), [key]: v})`.
  `renamePlan` changes that slot's `name`. `normalizePlans` runs only at save time, so typing a space in the name
  field is not eaten.
- [ ] **Step 5:** `npm run build` → `✓ built`.

### Task 5: Plan switcher in Kişisel Plan

**Files:**
- Modify: `src/components/PersonalPlanView.tsx` (the top of the "Profil" `<section>`, around the `Profil adı`
  field near line 510)

- [ ] **Step 1:** Above the profile fields:
  - One plan: a quiet secondary button **"İkinci plan ekle"** → `addSecondPlan()`, with a one-line hint
    "Aynı bilgilerle başlar; hedefini ya da aktiviteni değiştirebilirsin."
  - Two plans: `<SmoothPillTabs surface="page">` with items `{ value: "1", label }` / `{ value: "2", label }`
    from `planNames`, `value={String(activePlan)}`, `onChange={v => switchPlan(v === "2" ? 2 : 1)}`
    (its type parameter must be a string). Under it, for plan 2 only, a text button **"Bu planı sil"** that asks for a second tap
    ("Silmek için tekrar dokun", resets after 3 s) — no `window.confirm`.
  - A line: "Alerjiler ve istemediğin besinler iki planda ortak."
- [ ] **Step 2:** Rename the "Profil adı" field label to **"Plan adı"**, `maxLength={40}`, writing through
  `renamePlan(activePlan, value)`.
- [ ] **Step 3:** `npm run build` → `✓ built`.

### Task 6: Show the active plan in Yemek Planı

**Files:**
- Modify: `src/components/MealPlanView.tsx` (where the daily targets/summary are shown)

- [ ] **Step 1:** Only when a second plan exists, show a small muted line "Plan: <active plan name>" next to the
  targets, so the person knows which plan the targets come from. No switching here.
- [ ] **Step 2:** `npm run build` → `✓ built`.

### Task 7: No browser sign-in here

- [ ] **Step 1:** Do not drive the app in a browser and do not fake `/api/auth-session`: CLAUDE.md § Agent sessions
  allows signing in only through the developer-run agent-login flow. Live checking happens afterwards as a
  QATEST, once the developer has applied migration 30. Instead, re-read the finished code for the five Review
  Focus items and the "only user actions save" rule, and report for each one where in the code it is handled.

### Task 8: Documentation (same change)

**Files:**
- Modify: `docs/architecture.md` — § Personal meal planning (two plans, shared exclusions, active plan), the
  persisted-keys table row (`grocery.personalPlan.v2:<userId>`, v1 still written), the schema map row for
  `personal_plan` (add `30`), the endpoint table row if its description changes.
- Modify: `docs/operations.md` — next to the migration-29 note: "Apply `supabase/30-personal-plan-second-plan.sql`
  before deploying the two-plans code; `GET /api/personal-plan` fails on a pre-30 table."
- Modify: `docs/CURRENT_STATE.md` — open item: migration 30 must be applied before deploy; two plans tested only
  against a fake backend.
- Modify (trio rule — goal domain A, DEC-001–004): a dated status note in `docs/mvp-scope/goal-mvp-roadmap.md`,
  the matching line under `## GOAL` in `docs/roadmap_v2.md`, the `DEC-001` row note in
  `nutrition-curriculum/DEC_REGISTER.md` (link back to `docs/mvp-scope/goal-mvp-roadmap.md`), and the status
  column note in `docs/mvp-scope/README.md`. Note only: "a second, switchable named plan per account (2026-12-22)".
- Modify: `docs/superpowers/plans/README.md` — add this plan's row with status `NOT_STARTED` and the
  evidence note "implemented on `feature/two-personal-plans`, not shipped; needs migration 30".
- Modify: `docs/CURRENT_STATE.md` also gets a short open item: `grocery.personalPlan.v*` caches are not cleared on
  sign-out (`clearBootCaches` in `src/lib/bootCache.ts` does not own them) — pre-existing, not fixed here.
