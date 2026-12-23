import type { MealSlot } from "./mealPlan";
import type { Nutrition, NutritionMap } from "./nutrition";
import { scaleNutrition, sumMacros, type MacroTotals } from "./mealNutrition";

export type { MealSlot };

// What the user actually controls per spec: a food and a quantity. Nutrition
// is always derived (see calculateItemsNutrition), never stored here.
// `mealId` is set only when this item was logged via "Yedim" on an evening
// suggestion — MealPlanView groups by it to reconstruct the eaten meal after a reload.
export type MealItem = {
  id: string;
  foodId: string; // Nutrition.name_tr
  quantityG: number;
  mealId?: string;
  // DEC-069: set when this item allocates from a PreparationBatch.
  batchId?: string;
  // Set once marked eaten ("Yedim"); absent = planned.
  eatenAt?: string;
};

// Exactly one section per slot, rendered in this order — no "add another
// snack" affordance exists anywhere that consumes this list.
export const MEAL_SLOTS: { slot: MealSlot; label: string }[] = [
  { slot: "kahvalti", label: "Kahvaltı" },
  { slot: "ogle", label: "Öğle" },
  { slot: "aksam", label: "Akşam" },
  { slot: "ara", label: "Ara öğün" },
];

// Items whose foodId isn't in the catalog (e.g. catalog still loading) are
// skipped rather than throwing — the UI shows partial totals until the
// catalog is ready. Use findUncountedFoods to tell the user what was skipped.
export function calculateItemsNutrition(
  items: MealItem[],
  catalog: NutritionMap
): MacroTotals {
  const perItem: MacroTotals[] = [];
  for (const item of items) {
    const nutrition: Nutrition | undefined = catalog.get(item.foodId);
    if (!nutrition) continue;
    perItem.push(scaleNutrition(nutrition, item.quantityG));
  }
  return sumMacros(perItem);
}

// Names of the foods calculateItemsNutrition skips (foodId not in the
// catalog), each listed once even if it appears in several items. Empty while
// the catalog is still empty/loading, so callers don't flash a false warning.
export function findUncountedFoods(
  items: MealItem[],
  catalog: NutritionMap
): string[] {
  if (catalog.size === 0) return [];
  return [...new Set(items.filter((item) => !catalog.has(item.foodId)).map((item) => item.foodId))];
}

export function uncountedNote(count: number): string {
  return `${count} ürün besin verisi olmadığı için hesaba katılmadı`;
}
