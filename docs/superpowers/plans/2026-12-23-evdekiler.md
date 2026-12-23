# Evdekiler Tab Implementation Plan

> **For agentic workers:** execute task by task. Steps use checkbox (`- [ ]`) syntax. This repo has **no test
> framework and must not get one** (CLAUDE.md) — verification is `npm run build` (runs `tsc -b`). **Do not
> commit**; the developer commits.

**Goal:** A fourth "Evdekiler" tab in the Yemekler sheet that guesses what is at home from recently checked
shopping items, lets the user correct that list, and ranks meals by how much of it they use.

**Architecture:** Pure derivation in `src/lib/pantry.ts` (guess + coverage + ranking), day-scoped edit
storage in `src/lib/pantryEdits.ts`, one UI component `src/components/PantryTab.tsx` mounted by
`MealsSheet.tsx`. Shopping lists flow App → MealPlanView → MealsSheet as a new prop. No API, schema or
migration change.

**Tech Stack:** Preact (`preact/compat`, imports from `"react"` as the rest of the code does), Tailwind v4,
TypeScript.

**Spec:** `docs/superpowers/specs/2026-12-23-evdekiler-design.md`

## Global Constraints

- User-facing copy is Turkish; use the exact strings below.
- No new endpoint, table, column or migration.
- Identity matching is **exact only** — never `fuzzyMatch.ts`/`isCloseMatch`/`findCanonicalName` (see the hard
  rule at the top of `src/lib/foodIdentity.ts`).
- Window: active list's checked items + checked items of lists whose `closedAt` is within the last 7 days
  (`7 * 24 * 60 * 60 * 1000` ms).
- New localStorage key `grocery.pantryEdits.v1:<tenantId>`; cleared on sign-out.
- Smooth Pill tabs inside the sheet already pass `surface="card"`; the new tab goes into the same `items` array.

## Identity spaces (read before coding)

- `Item.foodId` (shopping row) is `Nutrition.food_id` — an opaque id, set only when the name resolved exactly
  at add time; may be absent.
- `Meal.items[].foodId` is `Nutrition.name_tr`.
- So the pantry set is held as **canonical `name_tr` strings**. Map a shopping item to one by: if it has
  `foodId`, find the `Nutrition` with that `food_id`; otherwise `resolveFood(item.name, index)` (exact,
  alias-aware) and take `food.name_tr` only when `status === "resolved"`. Map a meal item with
  `lookupNutrition(catalog, item.foodId)?.name_tr ?? item.foodId`.

## Review Focus

1. A shopping item added before the nutrition catalog loaded has no `foodId` — it must still count when its
   name resolves exactly now (the `resolveFood` fallback).
2. A meal that lists the same food twice must count it once (distinct foods) for coverage and "Eksik".
3. An excluded meal (hard food/allergen exclusion) must never appear — use only `readyMeals` (already filtered)
   and `savedEntries` with `scored !== null`.
4. A stale edits entry from yesterday must be ignored, not applied.
5. Out-of-scope users (`hideRecommendations`) or a zero/negative remaining budget get coverage-then-name order,
   with no macro wording.

---

### Task 1: Pure pantry logic

**Files:** Create `src/lib/pantry.ts`.

**Interfaces — Produces:**

```ts
export const PANTRY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// Canonical name_tr of every checked, resolvable item in the active list and in
// lists closed within PANTRY_WINDOW_MS of `now`; deduped, in most-recent-first order.
export function guessPantry(lists: List[], activeId: string | null, foods: Nutrition[], now: number): string[];

// Applies a day's edits: (guess − removed) ∪ added, order: guess order then added order.
export function applyPantryEdits(guess: string[], edits: { added: string[]; removed: string[] }): string[];

export type PantryCoverage = { total: number; missing: string[] }; // missing = canonical names, meal order
export function pantryCoverage(meal: Meal, have: ReadonlySet<string>, catalog: NutritionMap): PantryCoverage;

export type PantryMatch = { meal: ScoredMeal; coverage: PantryCoverage; portionId: PortionId | null };

// Drops meals with zero overlap (missing.length === total). Sort: missing.length asc,
// then — when `score` is given — the recommendMeals score for that meal (lower first),
// then nameTr (tr-TR localeCompare).
export function rankByPantry(
  meals: ScoredMeal[],
  have: ReadonlySet<string>,
  catalog: NutritionMap,
  score: ((meal: ScoredMeal) => { score: number; portionId: PortionId } | null) | null
): PantryMatch[];
```

- [ ] **Step 1:** Implement the four functions. `guessPantry` builds `buildFoodIdentityIndex(foods)` once and a
  `Map<food_id, Nutrition>`; a list qualifies when `list.id === activeId` or
  `list.closedAt !== undefined && now - list.closedAt <= PANTRY_WINDOW_MS`. Iterate lists newest first (the
  `State.lists` order) and items newest `addedAt` first.
- [ ] **Step 2:** In `src/lib/mealRecommend.ts`, export a per-meal scorer so ranking reuses the existing math
  instead of copying it:
  `export function scoreMealForSlot(meal: ScoredMeal, slot: MealSlot, remaining: MacroTotals, filledSlots: ReadonlySet<MealSlot>, catalog: NutritionMap): { score: number; portionId: PortionId; factor: number; totals: MacroTotals } | null`
  — the body of `recommendMeals`' per-meal loop (portion search against `slotBudget`), **without** the
  `fitsSlot` check; have `recommendMeals` call it so behavior is unchanged.
- [ ] **Step 3:** Run `npm run build`. Expected: exits 0, no TS errors.

### Task 2: Day-scoped edits storage

**Files:** Create `src/lib/pantryEdits.ts`; modify `src/lib/bootCache.ts`.

**Interfaces — Produces:**

```ts
export const PANTRY_EDITS_KEY = "grocery.pantryEdits.v1"; // exported from bootCache.ts, imported here
export type PantryEdits = { added: string[]; removed: string[] };
export function loadPantryEdits(tenantId: string, today: string): PantryEdits; // {added:[],removed:[]} when absent, malformed, or date !== today
export function savePantryEdits(tenantId: string, today: string, edits: PantryEdits): void; // stores { date: today, ...edits }
```

- [ ] **Step 1:** Add `PANTRY_EDITS_KEY` to `bootCache.ts` and include `${PANTRY_EDITS_KEY}:` in the prefixes
  `clearBootCaches` removes (add it to the removal condition next to `PERSONAL_PLAN_PREFIXES`; it is per tenant,
  not a personal-plan key, so give it its own clear line or a small `TENANT_PREFIXES` list — do not mislabel
  it). Wrap localStorage access in try/catch like the rest of the file.
- [ ] **Step 2:** Implement `pantryEdits.ts`. Validate the parsed shape (both arrays of strings, `date` string).
- [ ] **Step 3:** `npm run build` → exits 0.

### Task 3: Evdekiler tab UI and wiring

**Files:** Create `src/components/PantryTab.tsx`; modify `src/components/MealsSheet.tsx`,
`src/components/MealPlanView.tsx`, `src/App.tsx`.

**Interfaces — Consumes:** Tasks 1–2; `todayDateStr()` from `src/hooks/useMealPlan.ts`.

**Wiring:**
- `App.tsx` passes `lists={state.lists}` and `activeListId={active.id}` to `<MealPlanView>`.
- `MealPlanView` Props gain `lists: List[]; activeListId: string | null;` and passes them plus
  `tenantId={householdId}` to `<MealsSheet>`.
- `MealsSheet` Props gain `lists: List[]; activeListId: string | null; tenantId: string | null;`.
  `type Tab` gains `"pantry"`; tab item `{ value: "pantry", label: "Evdekiler" }` appended last. The default tab
  logic is unchanged. When `tab === "pantry"` the sheet's existing search field, its weighing hint paragraph,
  and the `body` switch are replaced by `<PantryTab …/>` inside the same scrolling container.

**`PantryTab` props:**

```ts
type Props = {
  lists: List[]; activeListId: string | null; tenantId: string | null;
  foods: Nutrition[]; catalog: NutritionMap;
  exclusions: FoodExclusion[]; allergenExclusions: AllergenClassExclusion[];
  candidates: ScoredMeal[];           // readyMeals + savedEntries' non-null `scored`, deduped by id
  slot: MealSlot | null; remaining: MacroTotals; filledSlots: ReadonlySet<MealSlot>;
  rankByMacros: boolean;              // MealsSheet: !hideRecommendations && remaining.kcal > 0
  renderRow: (meal: ScoredMeal, portionId: PortionId | null) => JSX.Element; // MealsSheet's builtInRow-style row
};
```

- [ ] **Step 1: Ingredient chips.** `guess = guessPantry(lists, activeListId, foods, Date.now())`, edits from
  `loadPantryEdits(tenantId ?? "local", todayDateStr())`, `have = applyPantryEdits(guess, edits)`. Render each as
  a chip (`rounded-full border border-border bg-background px-3 py-1 text-xs`) showing
  `lookupNutrition(catalog, name)?.name_tr ?? name` and an `X` icon button with `aria-label="<name> evde yok"`.
  Removing: if the name is in `edits.added` drop it from there, else add it to `edits.removed`; save. Section
  label (the sheet's `sectionLabel` class): "EVDE OLABİLECEKLER"; under it, muted text-xs:
  "Son 7 günde alındı işaretlediklerin. Bitenleri çıkar."
- [ ] **Step 2: "+ Ekle".** A dashed chip-button "+ Ekle" toggles a small inline search input
  (placeholder "Besin ara...") listing up to 6 `foods` whose `name_tr` contains the query (tr-TR lowercase),
  excluding hard-excluded foods (`hasHardExclusion` / `hasHardAllergenClassExclusion`, as `MealFoodPicker` does)
  and names already in `have`. Picking one: remove it from `edits.removed` if there, else push to `edits.added`;
  save; close the input. Keep the input inside the scroll container so the keyboard rules of the sheet hold.
- [ ] **Step 3: Results.** `matches = rankByPantry(candidates, new Set(have), catalog, rankByMacros && slot ?
  (m) => scoreMealForSlot(m, slot, remaining, filledSlots, catalog) : null)`. Label "BU MALZEMELERLE". Each row:
  `renderRow(match.meal, match.portionId)` followed by one text-xs line: `coverage.missing.length === 0` →
  "Evdekilerle hazır" (`text-signal`), else "Eksik: " + first three missing names joined by ", " + (more ?
  ` +${n}` : "") (`text-muted-foreground`).
- [ ] **Step 4: Empty states.** `have.length === 0`: "Son 7 günde alındı işaretlediğin bir ürün yok. Evde
  olanları + Ekle ile seçebilirsin." `have` non-empty but `matches` empty: "Bu malzemelerle eşleşen bir yemek
  bulamadık." (use the sheet's `empty()` styling: `py-8 text-center text-sm text-muted-foreground`).
- [ ] **Step 5:** In `MealsSheet`, pass `renderRow={(meal, portionId) => builtInRow(meal, "pantry", portionId ??
  portion)}` — saved meals shown here use the same built-in row (tiers on), which is fine.
- [ ] **Step 6:** `npm run build` → exits 0. Then `git diff --stat` and report the files changed.

## Not in this plan

Docs (trio for `DEC-065`, `architecture.md`, `CURRENT_STATE.md`) are done by the controller after review.
