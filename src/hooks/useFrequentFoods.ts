import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/preact-query";
import { fetchMealEntries, type MealEntry } from "@/lib/mealPlan";
import { addDaysStr, todayDateStr } from "@/hooks/useMealPlan";
import type { NutritionMap } from "@/lib/nutrition";

export type FrequentFood = {
  foodId: string; // Nutrition.name_tr
  lastQuantityG: number;
};

// Kept well under PostgREST's 1000-row cap for a household's month.
const WINDOW_DAYS = 30;
const MAX_FOODS = 8;
// A pick counts half as much for every week that passed since.
const HALF_LIFE_DAYS = 7;

type FoodPick = Pick<MealEntry, "date" | "foodId" | "quantityG">;

// The foods a household picked one by one lately, best first: recent and often
// beat old or rare. Read from the meal plan itself, so nothing extra is stored
// and every device agrees. Foods that arrived inside a meal are not picks.
function rank(picks: FoodPick[], catalog: NutritionMap, today: string): FrequentFood[] {
  const byFood = new Map<string, { score: number; date: string; quantityG: number }>();
  for (const pick of picks) {
    const food = catalog.get(pick.foodId);
    if (!food || food.is_active === false) continue;
    const ageDays = Math.max(0, (Date.parse(today) - Date.parse(pick.date)) / 86_400_000);
    const score = 0.5 ** (ageDays / HALF_LIFE_DAYS);
    const seen = byFood.get(food.name_tr);
    const isLatest = !seen || pick.date >= seen.date;
    byFood.set(food.name_tr, {
      score: (seen?.score ?? 0) + score,
      date: isLatest ? pick.date : seen.date,
      quantityG: isLatest ? pick.quantityG : seen.quantityG,
    });
  }
  return [...byFood]
    .sort(([, a], [, b]) => b.score - a.score)
    .slice(0, MAX_FOODS)
    .map(([foodId, { quantityG }]) => ({ foodId, lastQuantityG: quantityG }));
}

export function useFrequentFoods(householdId: string | null, catalog: NutritionMap) {
  const queryClient = useQueryClient();
  const today = todayDateStr();
  const queryKey = ["pickedFoods", householdId ?? "local", today] as const;

  const { data } = useQuery({
    queryKey,
    queryFn: async (): Promise<FoodPick[]> =>
      (await fetchMealEntries(householdId as string, addDaysStr(today, -WINDOW_DAYS), today)).filter(
        entry => !entry.mealId && !entry.batchId,
      ),
    enabled: !!householdId,
    staleTime: 60_000,
  });

  const frequentFoods = useMemo(() => rank(data ?? [], catalog, today), [data, catalog, today]);

  // Counts a pick right away, without waiting for the next fetch.
  function rememberPick(foodId: string, quantityG: number) {
    queryClient.setQueryData<FoodPick[]>(queryKey, prev => [
      ...(prev ?? []),
      { date: today, foodId, quantityG },
    ]);
  }

  return { frequentFoods, rememberPick };
}
