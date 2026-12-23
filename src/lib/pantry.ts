// "Evdekiler": what is probably at home, and which meals it covers. Pure — the
// guess comes from the shopping lists already on the device, no schema or API.
// Identity is exact only (foodIdentity.ts's hard rule): never fuzzy matching.
import { buildFoodIdentityIndex, resolveFood } from "./foodIdentity";
import { preferenceTier, type ScoredMeal } from "./mealMatch";
import type { Meal, PortionId } from "./meals";
import { buildNutritionMap, lookupNutrition, type Nutrition, type NutritionMap } from "./nutrition";
import type { List } from "./store";

export const PANTRY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// Canonical name_tr of every checked, resolvable item in the active list and in
// lists closed within PANTRY_WINDOW_MS of `now`; deduped, in most-recent-first order.
export function guessPantry(
  lists: List[],
  activeId: string | null,
  foods: Nutrition[],
  now: number
): string[] {
  const index = buildFoodIdentityIndex(foods);
  // Same redirect map meal items are looked up in, so a reviewed duplicate row
  // (canonical_name) lands on the same name on both sides.
  const catalog = buildNutritionMap(foods);
  const names = new Set<string>();

  for (const list of lists) {
    const recent =
      list.id === activeId ||
      (list.closedAt !== undefined && now - list.closedAt <= PANTRY_WINDOW_MS);
    if (!recent) continue;

    const checked = list.items
      .filter((item) => item.checked)
      .sort((a, b) => b.addedAt - a.addedAt);
    for (const item of checked) {
      let food: Nutrition | undefined;
      if (item.foodId) {
        food = index.byId.get(item.foodId);
      } else {
        const resolution = resolveFood(item.name, index);
        if (resolution.status === "resolved") food = resolution.food;
      }
      if (food) names.add(lookupNutrition(catalog, food.name_tr)?.name_tr ?? food.name_tr);
    }
  }
  return [...names];
}

// Applies a day's edits: (guess − removed) ∪ added, order: guess order then added order.
export function applyPantryEdits(
  guess: string[],
  edits: { added: string[]; removed: string[] }
): string[] {
  const removed = new Set(edits.removed);
  return [...new Set([...guess.filter((name) => !removed.has(name)), ...edits.added])];
}

export type PantryCoverage = { total: number; missing: string[] }; // missing = canonical names, meal order

export function pantryCoverage(
  meal: Meal,
  have: ReadonlySet<string>,
  catalog: NutritionMap
): PantryCoverage {
  const names = [
    ...new Set(
      meal.items.map((item) => lookupNutrition(catalog, item.foodId)?.name_tr ?? item.foodId)
    ),
  ];
  return { total: names.length, missing: names.filter((name) => !have.has(name)) };
}

export type PantryMatch = { meal: ScoredMeal; coverage: PantryCoverage; portionId: PortionId | null };

// Drops meals with zero overlap. Sort: fewest missing first, preference tier,
// no soft conflict first, then — when `score` is given — the slot score (lower
// first), then name.
export function rankByPantry(
  meals: ScoredMeal[],
  have: ReadonlySet<string>,
  catalog: NutritionMap,
  score: ((meal: ScoredMeal) => { score: number; portionId: PortionId } | null) | null
): PantryMatch[] {
  const ranked: (PantryMatch & { score: number })[] = [];
  for (const meal of meals) {
    const coverage = pantryCoverage(meal, have, catalog);
    if (coverage.missing.length === coverage.total) continue;
    const fit = score?.(meal) ?? null;
    ranked.push({
      meal,
      coverage,
      portionId: fit?.portionId ?? null,
      score: fit?.score ?? Number.MAX_VALUE,
    });
  }
  ranked.sort(
    (a, b) =>
      a.coverage.missing.length - b.coverage.missing.length ||
      // Same de-prioritisation the other lists apply (household preference
      // tier, then soft conflicts such as an intolerance — DEC-053).
      preferenceTier(a.meal) - preferenceTier(b.meal) ||
      Number(a.meal.hasSoftConflict) - Number(b.meal.hasSoftConflict) ||
      a.score - b.score ||
      a.meal.nameTr.localeCompare(b.meal.nameTr, "tr-TR")
  );
  return ranked.map(({ meal, coverage, portionId }) => ({ meal, coverage, portionId }));
}
