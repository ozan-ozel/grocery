import { useState } from "react";
import { Search, TriangleAlert } from "lucide-react";
import type { Nutrition } from "@/lib/nutrition";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { parseDecimal, sanitizeDecimal } from "@/lib/decimal";
import {
  allergyWarning,
  hasHardAllergenClassExclusion,
  hasHardExclusion,
  unknownAllergyClasses,
  type AllergenClassExclusion,
  type FoodExclusion,
} from "@/lib/foodExclusions";
import type { FrequentFood } from "@/hooks/useFrequentFoods";

type Props = {
  title: string;
  foods: Nutrition[];
  // Best first; shown above the rest, with the last amount filled in.
  frequentFoods: FrequentFood[];
  // Kept out of the frequent section, which is a suggestion. Everywhere else a
  // food marked as an allergy stays listed, with a warning, and asks before adding.
  exclusions: FoodExclusion[];
  allergenExclusions: AllergenClassExclusion[];
  isOpen: boolean;
  onClose: () => void;
  onSelect: (food: Nutrition, quantityG: number) => void;
};

export function FoodSearchModal({
  title,
  foods,
  frequentFoods,
  exclusions,
  allergenExclusions,
  isOpen,
  onClose,
  onSelect,
}: Props) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Nutrition | null>(null);
  const [quantity, setQuantity] = useState("100");
  // Ekle on a food with an allergy warning asks once more first.
  const [confirming, setConfirming] = useState(false);
  const warningFor = (food: Nutrition) => allergyWarning(exclusions, allergenExclusions, food);
  const selectedWarning = selected && warningFor(selected);
  const selectedUnknown = selected && unknownAllergyClasses(allergenExclusions, selected);
  const hasAllergy = [...exclusions, ...allergenExclusions].some(e => e.reason === "allergy");

  const queryLower = query.trim().toLocaleLowerCase("tr-TR");
  const activeFoods = foods.filter(food => food.is_active !== false);
  const lastQuantity = new Map(frequentFoods.map(({ foodId, lastQuantityG }) => [foodId, lastQuantityG]));
  const frequent = frequentFoods
    .map(({ foodId }) => activeFoods.find(food => food.name_tr === foodId))
    .filter(
      (food): food is Nutrition =>
        !!food &&
        !hasHardExclusion(exclusions, food) &&
        !hasHardAllergenClassExclusion(allergenExclusions, food),
    );
  const results = queryLower
    ? activeFoods.filter((food) =>
        food.name_tr.toLocaleLowerCase("tr-TR").includes(queryLower) ||
        (food.aliases ?? []).some(alias => alias.toLocaleLowerCase("tr-TR").includes(queryLower)),
      )
    : activeFoods.filter(food => !frequent.includes(food)).slice(0, 30);

  function handleSelect(food: Nutrition) {
    const quantityG = parseDecimal(quantity);
    if (!Number.isFinite(quantityG) || quantityG <= 0) return;
    if (!confirming && warningFor(food)) {
      setConfirming(true);
      return;
    }
    onSelect(food, quantityG);
    resetModal();
  }

  function pick(food: Nutrition) {
    const last = lastQuantity.get(food.name_tr);
    setQuantity(last === undefined ? "100" : String(last).replace(".", ","));
    setConfirming(false);
    setSelected(food);
  }

  function backToList() {
    setConfirming(false);
    setSelected(null);
  }

  function resetModal() {
    setQuery("");
    setSelected(null);
    setConfirming(false);
    setQuantity("100");
    onClose();
  }

  if (!isOpen) return null;

  const renderFood = (food: Nutrition) => {
    const warning = warningFor(food);
    return (
      <button
        key={food.name_tr}
        type="button"
        onClick={() => pick(food)}
        className="w-full text-left rounded-lg border border-border bg-background p-3 hover:bg-accent active:bg-accent transition-colors">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <h4 className="font-medium text-foreground text-sm">
              {food.name_tr}
            </h4>
            <p className="text-xs text-muted-foreground mt-1">
              100g: {Math.round(food.kcal_per_100)} kcal · P:{" "}
              {Math.round(food.protein_g)}g · K:{" "}
              {Math.round(food.carbs_g)}g · Y:{" "}
              {Math.round(food.fat_g)}g
            </p>
            {warning && <AllergyNote text={warning} />}
          </div>
        </div>
      </button>
    );
  };

  return (
    <BottomSheet
      title={title}
      titleId="food-search-modal-title"
      twoStage
      onBack={selected ? backToList : undefined}
      backLabel="Ürün listesine dön"
      onClose={resetModal}>
      {/* Search Input */}
      <div className="relative mb-4 shrink-0">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          placeholder="Yemek veya ürün ara..."
          value={query}
          onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
          autoFocus
          className="w-full rounded-lg border border-border bg-background px-9 py-2.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
        />
      </div>

      {/* Selected Item Quantity Picker */}
      {selected ? (
        <div className="shrink-0 space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-foreground">{selected.name_tr}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{selected.preparation_state ?? "Çiğ / kuru yenilebilir ağırlık; hazır üründe etiketi kontrol et."}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {Math.round(selected.kcal_per_100 * (parseDecimal(quantity) / 100))} kcal
              </p>
            </div>
            <input
              type="text"
              inputMode="decimal"
              min="1"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(sanitizeDecimal((e.target as HTMLInputElement).value))}
              className="ledger w-24 rounded border border-border px-2 py-1.5 text-right text-sm"
              aria-label="Miktar (gram)"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            P: {Math.round(selected.protein_g * (parseDecimal(quantity) / 100))}g · K:{" "}
            {Math.round(selected.carbs_g * (parseDecimal(quantity) / 100))}g · Y:{" "}
            {Math.round(selected.fat_g * (parseDecimal(quantity) / 100))}g
          </p>
          {selectedWarning && <AllergyNote text={selectedWarning} />}
          {selectedUnknown && (
            <p className="text-xs text-muted-foreground">
              Bu besinde şunların olup olmadığını bilmiyoruz: {selectedUnknown}. Etiketi kontrol et.
            </p>
          )}
          {confirming ? (
            <div key="confirm" role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3">
              <p className="text-sm text-foreground">
                {selected.name_tr} için alerji uyarısı var. Yine de eklensin mi?
              </p>
              {/* Vazgeç sits where Ekle was, so a double tap cannot confirm. */}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="flex-1 rounded-lg border border-border bg-card px-3 py-2 font-medium text-foreground hover:bg-accent active:bg-accent">
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={() => handleSelect(selected)}
                  className="flex-1 rounded-lg bg-destructive px-3 py-2 font-medium text-destructive-foreground hover:bg-destructive/90 active:bg-destructive/90">
                  Yine de ekle
                </button>
              </div>
            </div>
          ) : (
            <div key="actions" className="flex gap-2">
              <button
                type="button"
                onClick={() => handleSelect(selected)}
                className="flex-1 rounded-lg bg-primary px-3 py-2 font-medium text-primary-foreground hover:bg-primary/90 active:bg-primary/90">
                Ekle
              </button>
              <button
                type="button"
                onClick={backToList}
                className="flex-1 rounded-lg border border-border px-3 py-2 font-medium text-foreground hover:bg-accent active:bg-accent">
                Geri
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {hasAllergy && (
            <p className="mb-3 shrink-0 text-xs text-muted-foreground">
              Uyarı olmaması besinin güvenli olduğu anlamına gelmez. Alerjin için etiketi kontrol et.
            </p>
          )}
          {/* Food List */}
          {/* min-h-0 + overscroll-contain: the list — not the search field —
              is what gives when the keyboard shrinks the sheet, and a
              scroll that hits its end must not chain into the sheet drag
              or the page behind. */}
          <div className="-mx-1 -mt-1 mb-2 min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-1">
            {results.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                "{query.trim()}" ile eşleşen yemek yok
              </div>
            ) : (
              <>
                {!queryLower && frequent.length > 0 && (
                  <>
                    <h3 className="text-xs font-medium text-muted-foreground">Sık kullandıkların</h3>
                    {frequent.map(renderFood)}
                    <h3 className="pt-2 text-xs font-medium text-muted-foreground">Tüm besinler</h3>
                  </>
                )}
                {results.map(renderFood)}
              </>
            )}
          </div>
        </>
      )}
    </BottomSheet>
  );
}

// Words and an icon, not colour alone; being plain text, a screen reader reads
// it as part of the food's button.
function AllergyNote({ text }: { text: string }) {
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-destructive">
      <TriangleAlert aria-hidden="true" className="mt-px size-3.5 shrink-0" />
      {text}
    </p>
  );
}
