import { Check } from "lucide-react";
import type { MealItem } from "@/lib/localMealPlan";
import { calculateItemsNutrition, findUncountedFoods, uncountedNote } from "@/lib/localMealPlan";
import type { NutritionMap } from "@/lib/nutrition";
import { MealItemCard } from "./MealItemCard";
import { MealGroup } from "./MealGroup";
import { groupSlotItems, type MealGroupInfo } from "@/lib/mealGroups";

export type MealType = "ilk" | "ara" | "son";

type Props = {
  mealType: MealType;
  items: MealItem[];
  catalog: NutritionMap;
  onSelectFood: () => void;
  onSelectRecipe: () => void;
  onRemoveItem: (itemId: string) => void;
  onUpdateItemQuantity?: (itemId: string, quantityG: number) => void;
  isOnShoppingList: (foodId: string) => boolean;
  onToggleShoppingList: (item: MealItem) => void;
  // DEC-069: shown only when there is batch food left to add.
  onSelectBatch?: () => void;
  batchLabelFor?: (item: MealItem) => string | undefined;
  // Why a food matches an allergy the person marked, or null.
  allergyFor: (foodId: string) => string | null;
  // Resolves a mealId to the meal's display name and source (built-in, saved
  // or evening pattern). An id that resolves to nothing is not carded.
  mealNameFor: (mealId: string) => MealGroupInfo | undefined;
  // Opens the saved meal (Yemeklerim) with this mealId for editing. Absent
  // groups (built-in/evening) never call this — MealGroup only shows the
  // edit affordance for a "saved" group.
  onEditSavedMeal?: (mealId: string) => void;
  // Removes every item in this slot as one undoable step.
  onClear: () => void;
  // Every item in the slot is marked eaten.
  eaten: boolean;
  // "Yedim": marks the slot's items eaten; when already eaten, back to planned.
  onToggleEaten: () => void;
  // Protein target range for this occasion (min/max grams).
  // Absent when the user is outside the app's automated scope (DEC-012).
  proteinTargetG?: { min: number; max: number };
};

export const MEAL_LABELS: Record<MealType, { tr: string; en: string }> = {
  ilk: { tr: "İlk Öğün", en: "First Meal" },
  ara: { tr: "Ara Öğün", en: "Snack" },
  son: { tr: "Son Öğün", en: "Last Meal" },
};

export function MealContainer({
  mealType,
  items,
  catalog,
  onSelectFood,
  onSelectRecipe,
  onRemoveItem,
  onUpdateItemQuantity,
  isOnShoppingList,
  onToggleShoppingList,
  onSelectBatch,
  batchLabelFor,
  allergyFor,
  mealNameFor,
  onEditSavedMeal,
  onClear,
  eaten,
  onToggleEaten,
  proteinTargetG,
}: Props) {
  const updateItemQuantity = onUpdateItemQuantity ?? (() => {});
  const label = MEAL_LABELS[mealType];
  const totals =
    items.length > 0 ? calculateItemsNutrition(items, catalog) : null;
  const uncounted = findUncountedFoods(items, catalog);

  const renderItem = (item: MealItem) => (
    <MealItemCard
      key={item.id}
      item={item}
      nutrition={catalog.get(item.foodId)}
      onRemove={() => onRemoveItem(item.id)}
      onUpdateQuantity={quantityG => updateItemQuantity(item.id, quantityG)}
      isOnShoppingList={isOnShoppingList(item.foodId)}
      onToggleShoppingList={() => onToggleShoppingList(item)}
      batchLabel={batchLabelFor?.(item)}
      allergy={allergyFor(item.foodId)}
    />
  );

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold text-foreground">{label.tr}</h3>
        <p className="text-xs text-muted-foreground">
          {totals ? (
            <>
              {Math.round(totals.kcal)} kcal · P: {Math.round(totals.proteinG)}g
              {proteinTargetG && <> / {proteinTargetG.min}-{proteinTargetG.max}g hedef</>} · K:{" "}
              {Math.round(totals.carbsG)}g · Y: {Math.round(totals.fatG)}g
            </>
          ) : proteinTargetG ? (
            <>
              P: 0g / {proteinTargetG.min}-{proteinTargetG.max}g hedef
            </>
          ) : null}
        </p>
      </div>
      {uncounted.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {uncountedNote(uncounted.length)}: {uncounted.join(", ")}
        </p>
      )}

      <div className={`grid gap-2 ${onSelectBatch ? "grid-cols-3" : "grid-cols-2"}`}>
        <button
          type="button"
          onClick={onSelectFood}
          className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border bg-background py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary active:border-primary hover:text-primary active:text-primary">
          <span aria-hidden="true">+</span>
          Ürünler
        </button>
        <button
          type="button"
          onClick={onSelectRecipe}
          className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border bg-background py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary active:border-primary hover:text-primary active:text-primary">
          <span aria-hidden="true">+</span>
          Yemekler
        </button>
        {onSelectBatch && (
          <button
            type="button"
            onClick={onSelectBatch}
            className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border bg-background py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary active:border-primary hover:text-primary active:text-primary">
            <span aria-hidden="true">+</span>
            Partiden
          </button>
        )}
      </div>

      {items.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3">
          {groupSlotItems(items, mealNameFor).map(group =>
            group.kind === "single" ? (
              renderItem(group.item)
            ) : (
              <MealGroup
                key={group.items[0].id}
                name={group.name}
                source={group.source}
                kcal={calculateItemsNutrition(group.items, catalog).kcal}
                allergy={group.items.map(item => allergyFor(item.foodId)).find(Boolean)}
                onEdit={
                  group.source === "saved" && onEditSavedMeal
                    ? () => onEditSavedMeal(group.mealId)
                    : undefined
                }>
                {group.items.map(renderItem)}
              </MealGroup>
            ),
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-pressed={eaten}
              onClick={onToggleEaten}
              className={
                eaten
                  ? "flex items-center gap-1.5 rounded-md border border-signal/40 bg-signal/10 px-3 py-1.5 text-xs font-medium text-signal transition-colors"
                  : "rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent active:bg-accent"
              }>
              {eaten ? (
                <>
                  <Check className="size-3.5" aria-hidden="true" />
                  Yendi
                </>
              ) : (
                "Yedim"
              )}
            </button>
            <button
              type="button"
              onClick={onClear}
              className="rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground active:text-foreground">
              Temizle
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
