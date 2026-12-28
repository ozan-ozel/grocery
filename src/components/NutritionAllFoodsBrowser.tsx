import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useFoodCatalog } from "@/hooks/useFoodCatalog";
import { groupByCategory } from "@/lib/categorization/categories";
import type { Nutrition } from "@/lib/nutrition";
import { Input } from "@/components/ui/input";
import { Cell, SUGAR_SALT_NOTE, format, formatSalt } from "@/components/NutritionTableCell";

// Browses/searches the whole nutrition table, independent of the active
// list. The catalog is loaded once in full (useFoodCatalog already owns that
// fetch + cache) and grouped by aisle client-side — no more paginated
// "daha fazla göster", no per-keystroke network round trip.
export function AllFoodsBrowser() {
  const [query, setQuery] = useState("");
  const { foods, status } = useFoodCatalog();

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr-TR");
    const activeFoods = foods.filter(food => food.is_active !== false);
    if (!q) return activeFoods;
    return activeFoods.filter(
      (f) =>
        f.name_tr.toLocaleLowerCase("tr-TR").includes(q) ||
        (f.aliases ?? []).some((a) => a.toLocaleLowerCase("tr-TR").includes(q))
    );
  }, [foods, query]);

  // Hindi (turkey) products are deliberately sunk to the bottom of their
  // aisle — an explicit household preference, not an alphabetical one.
  const sorted = useMemo(() => {
    const isTurkey = (f: Nutrition) =>
      f.name_tr.toLocaleLowerCase("tr-TR").startsWith("hindi");
    return [...filtered].sort((a, b) => {
      const aTurkey = isTurkey(a);
      const bTurkey = isTurkey(b);
      if (aTurkey !== bTurkey) return aTurkey ? 1 : -1;
      return 0;
    });
  }, [filtered]);

  const groups = useMemo(
    () => groupByCategory(sorted, (f) => f.name_tr),
    [sorted]
  );

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          aria-label="Besin ara"
          placeholder="Besin ara"
          className="pl-9"
          onInput={(e: Event) => setQuery((e.target as HTMLInputElement).value)}
        />
      </div>

      <p className="ledger px-1 pb-1 pt-4 text-xs uppercase tracking-widest text-muted-foreground">
        {query.trim() ? `${filtered.length} sonuç` : `${filtered.length} besin · 100 g başına`}
      </p>
      {foods.some(hasSugarSalt) && (
        <p className="px-1 pb-1 text-xs text-muted-foreground">{SUGAR_SALT_NOTE}</p>
      )}

      {status === "loading" && (
        <p className="px-1 py-8 text-sm text-muted-foreground">Yükleniyor…</p>
      )}
      {status === "ready" && filtered.length === 0 && (
        <p className="px-1 py-8 text-sm text-muted-foreground">
          {query.trim()
            ? `"${query.trim()}" ile eşleşen besin yok.`
            : "Henüz kayıtlı besin yok."}
        </p>
      )}
      {status === "error" && (
        <p className="px-1 py-8 text-sm text-muted-foreground">
          Besin verilerine ulaşılamadı. Bağlantını kontrol edip tekrar dene.
        </p>
      )}

      {groups.map(({ category, rows }) => (
        <FoodCategorySection key={category.id} label={category.label} rows={rows} />
      ))}
    </div>
  );
}

// undefined = the database has no such columns yet, so nothing is shown at all.
const hasSugarSalt = (n: Nutrition) => n.sugar_g !== undefined || n.salt_g !== undefined;

// A line under the name rather than two more columns: seven number columns do
// not fit a phone, and "Ş" / "T" headers would need explaining.
function SugarSaltLine({ food }: { food: Nutrition }) {
  if (!hasSugarSalt(food)) return null;
  return (
    <span className="mt-0.5 block text-xs text-muted-foreground">
      {food.sugar_g == null && food.salt_g == null
        ? "Şeker, tuz bilinmiyor"
        : `Şeker ${food.sugar_g == null ? "bilinmiyor" : `${format(food.sugar_g)} g`} · Tuz ${
            food.salt_g == null ? "bilinmiyor" : `${formatSalt(food.salt_g)} g`
          }`}
    </span>
  );
}

function FoodCategorySection({
  label,
  rows,
}: {
  label: string;
  rows: Nutrition[];
}) {
  return (
    <div className="mt-4 first:mt-0">
      <p className="ledger px-1 pb-1 text-xs uppercase tracking-widest text-muted-foreground">
        {label}
      </p>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            <th className="py-2 pr-2 text-left font-normal">Ürün</th>
            <th className="py-2 px-1 text-right font-normal">kcal</th>
            <th className="py-2 px-1 text-right font-normal">P</th>
            <th className="py-2 px-1 text-right font-normal">Y</th>
            <th className="py-2 px-1 text-right font-normal">K</th>
            <th className="py-2 px-1 text-right font-normal">L</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((n) => (
            <tr key={n.name_tr} className="border-b border-border/60">
              <td className="py-2 pr-2">
                {n.name_tr}
                {n.preparation_state && (
                  <span className="mt-0.5 block text-xs text-muted-foreground">{n.preparation_state}</span>
                )}
                <SugarSaltLine food={n} />
                {n.source && (
                  <details className="mt-0.5 text-xs text-muted-foreground">
                    <summary className="cursor-pointer">Kaynak</summary>
                    <p className="max-w-44 break-words py-1 text-[0.65rem]">{n.source}</p>
                  </details>
                )}
              </td>
              <Cell value={n.kcal_per_100} />
              <Cell value={n.protein_g} />
              <Cell value={n.fat_g} />
              <Cell value={n.carbs_g} />
              <Cell value={n.fiber_g} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
