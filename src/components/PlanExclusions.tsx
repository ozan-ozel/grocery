import { useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { DropdownChevronButton } from "@/components/DropdownChevronButton";
import {
  upsertAllergenClassExclusion,
  type ExclusionReason,
  type AllergenClassExclusion,
} from "@/lib/foodExclusions";
import {
  ALLERGEN_CLASS_IDS,
  ALLERGEN_CLASS_LABEL_TR,
  type AllergenClassId,
} from "@/lib/allergenClasses";
import type { Nutrition } from "@/lib/nutrition";
import { buildFoodIdentityIndex } from "@/lib/foodIdentity";
import { groupByCategory } from "@/lib/categorization/categories";
import { useMealPersonalization } from "@/hooks/useMealPersonalization";
import { useFoodCatalog } from "@/hooks/useFoodCatalog";
import { useRevealAboveKeyboard } from "@/hooks/useVisualViewport";
import { cn } from "@/lib/utils";
import type { PersonalProfile } from "@/lib/mealPersonalization";

type Props = {
  profile: PersonalProfile;
  update: ReturnType<typeof useMealPersonalization>["update"];
};

// A user only ever picks one of these four — "unclassified" is a migration
// artifact (Phase 9 §20 Milestone 1), never a choice offered here.
const REASON_OPTIONS: { value: ExclusionReason; label: string }[] = [
  { value: "preference", label: "Sevmiyorum" },
  { value: "intolerance", label: "Hassasiyetim var" },
  { value: "allergy", label: "Alerjim var" },
  { value: "unclear", label: "Emin değilim" },
];

const REASON_LABEL_SHORT: Record<ExclusionReason, string> = {
  preference: "tercih",
  intolerance: "hassasiyet",
  allergy: "alerji",
  unclear: "emin değil",
  unclassified: "neden yok",
};

// Kişisel Plan's "Önerilmesin" and "Alerjen grubu hariç tut" cards. Both lists
// are shared by the two plans and save at once, outside the profile's edit mode.
export function PlanExclusions({ profile, update }: Props) {
  const { foods } = useFoodCatalog();
  // Display-only resolver for an exclusion chip's foodId: an entry created
  // before Canonical Food Identity holds a bare name_tr string (never a key
  // in byId, so this falls through to the id itself, unchanged — the same
  // string it always displayed); one created after it holds an opaque
  // food_id UUID that must be resolved through the catalog to show anything
  // readable. Exact food_id -> canonical name only (same precedence as
  // src/lib/foodIdentity.ts, no fuzzy step) — never used for matching or
  // safety, only for what the chip renders.
  const foodIdentityIndex = useMemo(() => buildFoodIdentityIndex(foods), [foods]);
  function displayNameForFoodId(foodId: string): string {
    return foodIdentityIndex.byId.get(foodId)?.name_tr ?? foodId;
  }
  const [excludeQuery, setExcludeQuery] = useState("");
  const excludeInputRef = useRef<HTMLInputElement>(null);
  const excludeResultsRef = useRef<HTMLUListElement>(null);
  // A food picked from search but not yet given a reason — nothing is
  // written to foodExclusions until one of the four reasons is chosen
  // (Phase 9 §20 Milestone 1: an exclusion must carry why it exists). Holds
  // the whole resolved Nutrition object, not just a display string, so the
  // eventual addExclusion call can prefer the stable food_id over the
  // mutable name_tr (Canonical Food Identity decision 6) while the
  // confirmation UI still shows the readable name, not an opaque id.
  const [pendingFood, setPendingFood] = useState<Nutrition | null>(null);
  const [excludeExpanded, setExcludeExpanded] = useState(false);
  const [allergenExpanded, setAllergenExpanded] = useState(false);
  const excludedIds = new Set(profile.foodExclusions.map(e => e.foodId));
  const excludeMatches = excludeQuery.trim()
    ? foods
        .filter(f => {
          const q = excludeQuery.trim().toLocaleLowerCase("tr-TR");
          const nameMatches = f.name_tr.toLocaleLowerCase("tr-TR").includes(q);
          // Alias-aware: useFoodCatalog's map already keys by alias too, but
          // `foods` here is the plain list — check aliases directly so a
          // search by an alias spelling still finds the row (§20.6 C5).
          const aliasMatches = (f.aliases ?? []).some(a =>
            a.toLocaleLowerCase("tr-TR").includes(q),
          );
          return (nameMatches || aliasMatches) && !excludedIds.has(f.name_tr);
        })
        .slice(0, 5)
    : [];
  // The match list renders below the field; keep it above the soft keyboard
  // as it appears and as typing narrows it.
  useRevealAboveKeyboard(
    !pendingFood && excludeMatches.length > 0,
    excludeResultsRef,
    excludeInputRef,
    excludeMatches.length,
  );
  // Empty search box: browse the whole catalog by aisle instead of showing
  // nothing — the old behaviour only let you find a food by typing its exact
  // name. Same categorize() taxonomy as the "Tümü" nutrition tab.
  const browsableGroups = excludeQuery.trim()
    ? []
    : groupByCategory(
        foods.filter((f) => !excludedIds.has(f.name_tr)),
        (f) => f.name_tr
      );

  function addExclusion(foodId: string, reason: ExclusionReason) {
    update("foodExclusions", [
      ...profile.foodExclusions,
      { foodId, reason, createdAt: new Date().toISOString() },
    ]);
    setPendingFood(null);
    setExcludeQuery("");
  }

  // For a legacy "unclassified" entry — gives it a real reason without
  // touching its foodId or createdAt.
  function reclassifyExclusion(foodId: string, reason: ExclusionReason) {
    update(
      "foodExclusions",
      profile.foodExclusions.map(e =>
        e.foodId === foodId ? { ...e, reason } : e,
      ),
    );
  }

  function removeExclusion(foodId: string) {
    update(
      "foodExclusions",
      profile.foodExclusions.filter(e => e.foodId !== foodId),
    );
  }

  const unclassifiedExclusions = profile.foodExclusions.filter(
    e => e.reason === "unclassified",
  );
  const classifiedExclusions = profile.foodExclusions.filter(
    e => e.reason !== "unclassified",
  );

  // Allergen-class exclusions — a separate list from food-level exclusions
  // above (B3's own binding rule: a specific food and an allergen class are
  // not interchangeable). No "unclassified" migration state exists here —
  // this is a brand new field, every entry always carries the reason it
  // was created with.
  const [pendingAllergenClass, setPendingAllergenClass] =
    useState<AllergenClassId | null>(null);
  const excludedAllergenClasses = new Set(
    profile.allergenExclusions.map(e => e.allergenClass),
  );
  const availableAllergenClasses = ALLERGEN_CLASS_IDS.filter(
    id => !excludedAllergenClasses.has(id),
  );

  function addAllergenExclusion(
    allergenClass: AllergenClassId,
    reason: ExclusionReason,
  ) {
    const entry: AllergenClassExclusion = {
      allergenClass,
      reason,
      createdAt: new Date().toISOString(),
    };
    update("allergenExclusions", current =>
      upsertAllergenClassExclusion(current, entry),
    );
    setPendingAllergenClass(null);
  }

  function removeAllergenExclusion(allergenClass: AllergenClassId) {
    update("allergenExclusions", current =>
      current.filter(e => e.allergenClass !== allergenClass),
    );
  }

  // Shown once anything hard-tier-and-clinical-adjacent is present — not a
  // safety claim, a caveat that this app does not replace one (Phase 9
  // §20 Milestone 1: no allergy-safety claim in product copy).
  const hasClinicalAdjacentExclusion =
    unclassifiedExclusions.length > 0 ||
    classifiedExclusions.some(
      e => e.reason === "allergy" || e.reason === "unclear",
    ) ||
    profile.allergenExclusions.some(
      e => e.reason === "allergy" || e.reason === "unclear",
    );

  return (
    <>
      <section className="rounded-lg border border-border p-3">
        <DropdownChevronButton
          label="Önerilmesin"
          isOpen={excludeExpanded}
          onClick={() => setExcludeExpanded(!excludeExpanded)}
        />
        <div
          className={cn(
            "grid transition-[grid-template-rows] duration-300 ease-out",
            excludeExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}>
          <div className="overflow-hidden">
            <div
              className={cn(
                "transition-opacity duration-200",
                excludeExpanded ? "opacity-100 delay-100" : "pointer-events-none opacity-0",
              )}>
              <p className="mt-1 text-xs text-muted-foreground">
                Besini işaretle ve nedenini seç — öneriler buna göre değişir: alerji
                ve emin olmadığın besinler önerilerden tamamen çıkarılır, hassasiyet
                daha az önerilir, sevmediğin besinler önerilmez.
              </p>
              {!pendingFood && (
                <Input
                  ref={excludeInputRef}
                  className="mt-2"
                  placeholder="Besin ara..."
                  value={excludeQuery}
                  onInput={(event: Event) =>
                    setExcludeQuery((event.target as HTMLInputElement).value)
                  }
                />
              )}
              {!pendingFood && excludeQuery.trim() && excludeMatches.length > 0 && (
                <ul
                  ref={excludeResultsRef}
                  className="mt-1 divide-y divide-border rounded-md border border-border">
                  {excludeMatches.map(f => (
                    <li key={f.name_tr}>
                      <button
                        type="button"
                        className="w-full px-2 py-1.5 text-left text-sm hover:bg-muted active:bg-muted"
                        onClick={() => setPendingFood(f)}>
                        {f.name_tr}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!pendingFood && !excludeQuery.trim() && browsableGroups.length > 0 && (
                <div className="mt-2 max-h-72 overflow-y-auto rounded-md border border-border">
                  {browsableGroups.map(({ category, rows }) => (
                    <div key={category.id}>
                      <p className="ledger sticky top-0 bg-background px-2 py-1 text-xs uppercase tracking-widest text-muted-foreground">
                        {category.label}
                      </p>
                      <ul className="divide-y divide-border">
                        {rows.map(f => (
                          <li key={f.name_tr}>
                            <button
                              type="button"
                              className="w-full px-2 py-1.5 text-left text-sm hover:bg-muted active:bg-muted"
                              onClick={() => setPendingFood(f)}>
                              {f.name_tr}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            {pendingFood && (
              <div className="mt-2 rounded-md border border-border p-2">
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {pendingFood.name_tr}
                  </span>{" "}
                  — nedeni ne?
                </p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {REASON_OPTIONS.map(opt => (
                    <ReasonButton
                      key={opt.value}
                      label={opt.label}
                      onClick={() =>
                        // Prefer the stable food_id over the mutable name_tr so
                        // this new entry survives a future rename (Canonical
                        // Food Identity decision 6); pendingFood is only ever
                        // set from a resolved catalog row, so name_tr is always
                        // a safe fallback for anything pre-migration.
                        addExclusion(pendingFood.food_id ?? pendingFood.name_tr, opt.value)
                      }
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPendingFood(null)}
                  className="mt-2 text-xs text-muted-foreground underline underline-offset-2">
                  Vazgeç
                </button>
              </div>
            )}

            {unclassifiedExclusions.length > 0 && (
              <div className="mt-3 space-y-2 rounded-md border border-signal/40 bg-signal/5 p-2">
                <p className="text-xs font-medium text-foreground">
                  Bu besinlerin nedeni hiç seçilmemiş — lütfen seç:
                </p>
                {unclassifiedExclusions.map(e => (
                  <div key={e.foodId} className="space-y-1">
                    <p className="text-xs">{displayNameForFoodId(e.foodId)}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {REASON_OPTIONS.map(opt => (
                        <ReasonButton
                          key={opt.value}
                          small
                          label={opt.label}
                          onClick={() => reclassifyExclusion(e.foodId, opt.value)}
                        />
                      ))}
                      <button
                        type="button"
                        onClick={() => removeExclusion(e.foodId)}
                        aria-label={`${displayNameForFoodId(e.foodId)} hariç tutmayı kaldır`}
                        className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent active:bg-accent">
                        Kaldır
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {classifiedExclusions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {classifiedExclusions.map(e => (
                  <span
                    key={e.foodId}
                    className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
                    {displayNameForFoodId(e.foodId)}
                    <span className="text-[0.65rem] uppercase tracking-wide text-muted-foreground">
                      {REASON_LABEL_SHORT[e.reason]}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeExclusion(e.foodId)}
                      aria-label={`${displayNameForFoodId(e.foodId)} hariç tutmayı kaldır`}
                      className="text-muted-foreground">
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {hasClinicalAdjacentExclusion && (
              <p className="mt-2 text-xs text-signal">
                Bu uygulama tıbbi bir alerji kontrolü yapmaz. Ciddi bir alerjin ya
                da hassasiyetin varsa etiketleri her zaman kontrol et ve gerekiyorsa
                bir sağlık uzmanına danış.
              </p>
            )}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border p-3">
        <DropdownChevronButton
          label="Alerjen grubu hariç tut"
          isOpen={allergenExpanded}
          onClick={() => setAllergenExpanded(!allergenExpanded)}
        />
        <div
          className={cn(
            "grid transition-[grid-template-rows] duration-300 ease-out",
            allergenExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}>
          <div className="overflow-hidden">
            <div
              className={cn(
                "transition-opacity duration-200",
                allergenExpanded ? "opacity-100 delay-100" : "pointer-events-none opacity-0",
              )}>
              <p className="mt-1 text-xs text-muted-foreground">
                Belirli bir besin yerine bütün bir alerjen grubunu (ör. "sert kabuklu
                yemişler") hariç tutabilirsin — Türkiye/AB'nin 14 alerjen grubuna
                göre. Bu, tek bir besini hariç tutmaktan farklıdır: grup eşleşmesi
                bilinmeyen (henüz değerlendirilmemiş) bir besin de, alerji/emin
                değilim nedeniyle hariç tutulmuş bir grup için önerilerden çıkarılır —
                güvenlik için, veri eksikliği asla "güvenli" sayılmaz.
              </p>
              {!pendingAllergenClass && availableAllergenClasses.length > 0 && (
                <ul className="mt-2 divide-y divide-border rounded-md border border-border">
                  {availableAllergenClasses.map(id => (
                    <li key={id}>
                      <button
                        type="button"
                        className="w-full px-2 py-1.5 text-left text-sm hover:bg-muted active:bg-muted"
                        onClick={() => setPendingAllergenClass(id)}>
                        {ALLERGEN_CLASS_LABEL_TR[id]}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {pendingAllergenClass && (
                <div className="mt-2 rounded-md border border-border p-2">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {ALLERGEN_CLASS_LABEL_TR[pendingAllergenClass]}
                    </span>{" "}
                    — nedeni ne?
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {REASON_OPTIONS.map(opt => (
                      <ReasonButton
                        key={opt.value}
                        label={opt.label}
                        onClick={() =>
                          addAllergenExclusion(pendingAllergenClass, opt.value)
                        }
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingAllergenClass(null)}
                    className="mt-2 text-xs text-muted-foreground underline underline-offset-2">
                    Vazgeç
                  </button>
                </div>
              )}
              {profile.allergenExclusions.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {profile.allergenExclusions.map(e => (
                    <span
                      key={e.allergenClass}
                      className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
                      {ALLERGEN_CLASS_LABEL_TR[e.allergenClass]}
                      <span className="text-[0.65rem] uppercase tracking-wide text-muted-foreground">
                        {REASON_LABEL_SHORT[e.reason]}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeAllergenExclusion(e.allergenClass)}
                        aria-label={`${ALLERGEN_CLASS_LABEL_TR[e.allergenClass]} hariç tutmayı kaldır`}
                        className="text-muted-foreground">
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function ReasonButton({
  label,
  onClick,
  small,
}: {
  label: string;
  onClick: () => void;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-md border border-border text-left transition-colors hover:bg-accent active:bg-accent",
        small ? "px-2 py-1 text-xs" : "px-3 py-2 text-sm",
      )}>
      {label}
    </button>
  );
}
