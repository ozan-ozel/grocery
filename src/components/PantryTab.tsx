import { useMemo, useState } from "react";
import type { JSX } from "preact";
import { X } from "lucide-react";
import {
  hasHardExclusion,
  hasHardAllergenClassExclusion,
  type FoodExclusion,
  type AllergenClassExclusion,
} from "@/lib/foodExclusions";
import { todayDateStr } from "@/hooks/useMealPlan";
import type { ScoredMeal } from "@/lib/mealMatch";
import type { MealSlot } from "@/lib/mealPlan";
import type { MacroTotals } from "@/lib/mealNutrition";
import { scoreMealForSlot } from "@/lib/mealRecommend";
import type { PortionId } from "@/lib/meals";
import { lookupNutrition, type Nutrition, type NutritionMap } from "@/lib/nutrition";
import { applyPantryEdits, guessPantry, rankByPantry } from "@/lib/pantry";
import { loadPantryEdits, savePantryEdits, type PantryEdits } from "@/lib/pantryEdits";
import type { List } from "@/lib/store";

type Props = {
  lists: List[];
  activeListId: string | null;
  tenantId: string | null;
  foods: Nutrition[];
  catalog: NutritionMap;
  exclusions: FoodExclusion[];
  allergenExclusions: AllergenClassExclusion[];
  // Ready meals plus the user's saved ones, already exclusion-filtered.
  candidates: ScoredMeal[];
  slot: MealSlot | null;
  remaining: MacroTotals;
  filledSlots: ReadonlySet<MealSlot>;
  rankByMacros: boolean;
  renderRow: (meal: ScoredMeal, portionId: PortionId | null) => JSX.Element;
};

const SEARCH_LIMIT = 6;
const MISSING_SHOWN = 3;
const sectionLabel = "ledger text-xs uppercase tracking-widest text-muted-foreground";
const emptyClass = "py-8 text-center text-sm text-muted-foreground";

export function PantryTab({
  lists,
  activeListId,
  tenantId,
  foods,
  catalog,
  exclusions,
  allergenExclusions,
  candidates,
  slot,
  remaining,
  filledSlots,
  rankByMacros,
  renderRow,
}: Props) {
  const scope = tenantId ?? "local";
  const today = todayDateStr();
  const [edits, setEdits] = useState<PantryEdits>(() => loadPantryEdits(scope, today));
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");

  const guess = useMemo(
    () => guessPantry(lists, activeListId, foods, Date.now()),
    [lists, activeListId, foods]
  );
  const have = applyPantryEdits(guess, edits);
  const haveSet = new Set(have);

  const matches = rankByPantry(
    candidates,
    haveSet,
    catalog,
    rankByMacros && slot
      ? (meal) => scoreMealForSlot(meal, slot, remaining, filledSlots, catalog)
      : null
  );

  function updateEdits(next: PantryEdits) {
    setEdits(next);
    savePantryEdits(scope, today, next);
  }

  function removeFood(name: string) {
    const added = edits.added.filter((entry) => entry !== name);
    // A hand-added food can also be in the guess by now; it has to leave both.
    const removed = guess.includes(name) ? [...new Set([...edits.removed, name])] : edits.removed;
    updateEdits({ added, removed });
  }

  function addFood(name: string) {
    const removed = edits.removed.filter((entry) => entry !== name);
    const added = guess.includes(name) ? edits.added : [...edits.added, name];
    updateEdits({ added, removed });
    setAdding(false);
    setQuery("");
  }

  const queryLower = query.trim().toLocaleLowerCase("tr-TR");
  const allowed = (food: Nutrition) =>
    food.is_active !== false &&
    !hasHardExclusion(exclusions, food) &&
    !hasHardAllergenClassExclusion(allergenExclusions, food);
  const results = adding && queryLower
    ? [
        ...new Set(
          foods
            .filter(
              (food) => food.name_tr.toLocaleLowerCase("tr-TR").includes(queryLower) && allowed(food)
            )
            .map((food) => lookupNutrition(catalog, food.name_tr) ?? food)
            .filter((food) => allowed(food) && !haveSet.has(food.name_tr))
            .map((food) => food.name_tr)
        ),
      ].slice(0, SEARCH_LIMIT)
    : [];

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <div>
          <p className={sectionLabel}>EVDE OLABİLECEKLER</p>
          <p className="text-xs text-muted-foreground">
            Son 7 günde alındı işaretlediklerin. Bitenleri çıkar.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {have.map((name) => {
            const label = lookupNutrition(catalog, name)?.name_tr ?? name;
            return (
              <span
                key={name}
                className="flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-xs">
                {label}
                <button
                  type="button"
                  onClick={() => removeFood(name)}
                  aria-label={`${label} evde yok`}
                  className="-mr-1 text-muted-foreground hover:text-signal active:text-signal">
                  <X className="size-3.5" />
                </button>
              </span>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setAdding(!adding);
              setQuery("");
            }}
            aria-expanded={adding}
            className="rounded-full border border-dashed border-border bg-background px-3 py-1 text-xs text-muted-foreground hover:border-primary hover:text-primary active:border-primary active:text-primary">
            + Ekle
          </button>
        </div>
        {adding && (
          <div>
            <input
              type="text"
              placeholder="Besin ara..."
              aria-label="Besin ara"
              value={query}
              onInput={(event) => setQuery((event.target as HTMLInputElement).value)}
              autoFocus
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <ul className="mt-1">
              {results.map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    onClick={() => addFood(name)}
                    className="w-full px-2 py-2 text-left text-sm hover:bg-accent active:bg-accent">
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {have.length === 0 ? (
        <div className={emptyClass}>
          Son 7 günde alındı işaretlediğin bir ürün yok. Evde olanları + Ekle ile seçebilirsin.
        </div>
      ) : matches.length === 0 ? (
        <div className={emptyClass}>Bu malzemelerle eşleşen bir yemek bulamadık.</div>
      ) : (
        <section className="space-y-2">
          <p className={sectionLabel}>BU MALZEMELERLE</p>
          {matches.map(({ meal, coverage, portionId }) => {
            const more = coverage.missing.length - MISSING_SHOWN;
            return (
              <div key={meal.id} className="space-y-1">
                {renderRow(meal, portionId)}
                {coverage.missing.length === 0 ? (
                  <p className="text-xs text-signal">Evdekilerle hazır</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Eksik: {coverage.missing.slice(0, MISSING_SHOWN).join(", ")}
                    {more > 0 ? ` +${more}` : ""}
                  </p>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
