import { apiFetch } from "@/lib/apiFetch";

export type MealSlot = "kahvalti" | "ogle" | "aksam" | "ara";

export type MealEntry = {
  id: string;
  date: string; // YYYY-MM-DD
  slot: MealSlot;
  foodId: string; // Nutrition.name_tr
  quantityG: number;
  position: number;
  mealId: string | null;
  // DEC-069: set when this entry is an allocation drawn from a
  // PreparationBatch rather than a fresh addition. Nullable/FK-less,
  // mirroring mealId's own precedent exactly — every existing row is
  // unaffected (batchId: null).
  batchId: string | null;
  // null = planned; an ISO timestamp = marked eaten ("Yedim"). A row read
  // before supabase/32-meal-entries-eaten-at.sql ran has no value: planned.
  eatenAt: string | null;
};

type MealEntryRow = {
  id: string;
  household_id: string;
  date: string;
  slot: string;
  food_id: string;
  quantity_g: number;
  position: number;
  // DB/API column keeps its pre-rename name; in code it is MealEntry.mealId.
  combo_id: string | null;
  batch_id: string | null;
  eaten_at?: string | null;
};

function fromRow(row: MealEntryRow): MealEntry {
  return {
    id: row.id,
    date: row.date,
    slot: row.slot as MealSlot,
    foodId: row.food_id,
    quantityG: row.quantity_g,
    position: row.position,
    mealId: row.combo_id,
    batchId: row.batch_id,
    eatenAt: row.eaten_at ?? null,
  };
}

function apiUrl(path: string): string {
  const baseUrl = import.meta.env.VITE_API_BASE ?? "";
  return `${baseUrl}${path}`;
}

export async function fetchMealEntries(
  householdId: string,
  from: string,
  to: string
): Promise<MealEntry[]> {
  try {
    const res = await apiFetch(
      apiUrl(
        `/api/meal-entries?householdId=${encodeURIComponent(householdId)}&from=${from}&to=${to}`
      ),
      { method: "GET", headers: { "content-type": "application/json" } }
    );
    if (!res.ok) {
      console.warn("[mealPlan] fetch failed:", res.status);
      return [];
    }
    const rows = (await res.json()) as MealEntryRow[];
    return rows.map(fromRow);
  } catch (err) {
    console.warn("[mealPlan] fetch threw:", err);
    return [];
  }
}

// DEC-069: every allocation ever drawn from one batch, regardless of date —
// backs remainingComposition() (src/lib/preparationBatch.ts), which needs
// the full history, not just one day's window.
export async function fetchMealEntriesForBatch(
  householdId: string,
  batchId: string
): Promise<MealEntry[]> {
  try {
    const res = await apiFetch(
      apiUrl(
        `/api/meal-entries?householdId=${encodeURIComponent(householdId)}&batchId=${encodeURIComponent(batchId)}`
      ),
      { method: "GET", headers: { "content-type": "application/json" } }
    );
    if (!res.ok) {
      console.warn("[mealPlan] batch fetch failed:", res.status);
      return [];
    }
    const rows = (await res.json()) as MealEntryRow[];
    return rows.map(fromRow);
  } catch (err) {
    console.warn("[mealPlan] batch fetch threw:", err);
    return [];
  }
}

export type NewMealEntry = {
  id: string;
  householdId: string;
  date: string;
  slot: MealSlot;
  foodId: string;
  quantityG: number;
  position: number;
  mealId?: string;
  // DEC-069: set when this entry allocates from an existing PreparationBatch.
  batchId?: string;
  // Set for a "Yedim" log (eaten on creation); absent = planned.
  eatenAt?: string;
};

export async function createMealEntry(entry: NewMealEntry): Promise<MealEntry | null> {
  try {
    const res = await apiFetch(apiUrl("/api/meal-entries"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: entry.id,
        household_id: entry.householdId,
        date: entry.date,
        slot: entry.slot,
        food_id: entry.foodId,
        quantity_g: entry.quantityG,
        position: entry.position,
        combo_id: entry.mealId ?? null,
        batch_id: entry.batchId ?? null,
        ...(entry.eatenAt ? { eaten_at: entry.eatenAt } : {}),
      }),
    });
    if (!res.ok) {
      console.warn("[mealPlan] create failed:", res.status);
      return null;
    }
    return fromRow((await res.json()) as MealEntryRow);
  } catch (err) {
    console.warn("[mealPlan] create threw:", err);
    return null;
  }
}

export type MealEntryPatch = Partial<{
  quantityG: number;
  position: number;
  eatenAt: string | null;
}>;

export async function updateMealEntry(
  id: string,
  patch: MealEntryPatch
): Promise<MealEntry | null> {
  try {
    const body: Record<string, unknown> = {};
    if (patch.quantityG !== undefined) body.quantity_g = patch.quantityG;
    if (patch.position !== undefined) body.position = patch.position;
    if (patch.eatenAt !== undefined) body.eaten_at = patch.eatenAt;

    const res = await apiFetch(apiUrl(`/api/meal-entries?id=${encodeURIComponent(id)}`), {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.warn("[mealPlan] update failed:", res.status);
      return null;
    }
    return fromRow((await res.json()) as MealEntryRow);
  } catch (err) {
    console.warn("[mealPlan] update threw:", err);
    return null;
  }
}

export async function deleteMealEntry(id: string): Promise<boolean> {
  try {
    const res = await apiFetch(apiUrl(`/api/meal-entries?id=${encodeURIComponent(id)}`), {
      method: "DELETE",
    });
    if (!res.ok) {
      console.warn("[mealPlan] delete failed:", res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[mealPlan] delete threw:", err);
    return false;
  }
}
