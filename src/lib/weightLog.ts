// "Kilo takibi": the dated weight (and optional waist) log, one series per plan
// (api/personal-plan.ts, `weight_entries` table, exposed as /api/weight-entries
// by a vercel.json rewrite). The server copies a plan's latest values onto the
// plan itself and returns them with every write.
//
// Unlike the savedMeals.ts calls, these throw: the form shows the error and
// keeps what was typed.
import type { PlanSlot } from "./mealPersonalization";
import { apiFetch } from "@/lib/apiFetch";

export type WeightEntry = {
  id: string;
  plan: PlanSlot;
  measuredOn: string; // device-local YYYY-MM-DD
  weightKg: number;
  waistCm: number | null;
};

export type WeightWriteResult = {
  entries: WeightEntry[];
  planWeightKg: number;
  planWaistCm: number | null;
};

export const WEIGHT_RANGE = [35, 300] as const;
export const WAIST_RANGE = [40, 250] as const;

type WeightEntryRow = {
  id: string;
  plan: PlanSlot;
  measured_on: string;
  weight_kg: number;
  waist_cm: number | null;
};

type WeightWriteResponse = {
  entries: WeightEntryRow[];
  plan_weight_kg: number;
  plan_waist_cm: number | null;
};

function fromRow(row: WeightEntryRow): WeightEntry {
  return {
    id: row.id,
    plan: row.plan,
    measuredOn: row.measured_on,
    weightKg: row.weight_kg,
    waistCm: row.waist_cm,
  };
}

function fromWriteResponse(body: WeightWriteResponse): WeightWriteResult {
  return {
    entries: body.entries.map(fromRow),
    planWeightKg: body.plan_weight_kg,
    planWaistCm: body.plan_waist_cm,
  };
}

async function request<T>(query: string, init: RequestInit): Promise<T> {
  const baseUrl = import.meta.env.VITE_API_BASE ?? "";
  const res = await apiFetch(`${baseUrl}/api/weight-entries${query}`, {
    ...init,
    headers: { "content-type": "application/json" },
  });
  if (!res.ok) {
    // A platform error page is not JSON; the status is all there is then.
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchWeightEntries(plan: PlanSlot): Promise<WeightEntry[]> {
  return (await request<WeightEntryRow[]>(`?plan=${plan}`, { method: "GET" })).map(fromRow);
}

// With `id` the entry is edited. `waistCm` left out keeps the stored waist,
// null clears it.
export async function saveWeightEntry(input: {
  id?: string;
  plan: PlanSlot;
  measuredOn: string;
  weightKg: number;
  waistCm?: number | null;
}): Promise<WeightWriteResult> {
  return fromWriteResponse(
    await request<WeightWriteResponse>("", {
      method: "PUT",
      // stringify drops the undefined keys.
      body: JSON.stringify({
        id: input.id,
        plan: input.plan,
        measured_on: input.measuredOn,
        weight_kg: input.weightKg,
        waist_cm: input.waistCm,
      }),
    })
  );
}

// Saves many dated weights in one request: all of them or none. A date that is
// already logged gets the new weight and keeps its waist.
export async function importWeightEntries(
  plan: PlanSlot,
  entries: { measuredOn: string; weightKg: number }[]
): Promise<WeightWriteResult> {
  return fromWriteResponse(
    await request<WeightWriteResponse>("", {
      method: "PUT",
      body: JSON.stringify({
        plan,
        entries: entries.map((entry) => ({
          measured_on: entry.measuredOn,
          weight_kg: entry.weightKg,
        })),
      }),
    })
  );
}

export async function deleteWeightEntry(id: string): Promise<WeightWriteResult> {
  return fromWriteResponse(
    await request<WeightWriteResponse>(`?id=${encodeURIComponent(id)}`, { method: "DELETE" })
  );
}

export async function clearPlanTwoEntries(): Promise<void> {
  await request<{ ok: true }>("?plan=2", { method: "DELETE" });
}

// ---------------------------------------------------------------------------
// Pure helpers

export function localToday(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

// A YYYY-MM-DD read as UTC midnight, so differences are whole days.
function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / 86_400_000;
}

export function relativeDay(measuredOn: string, today: string): string {
  const days = dayNumber(today) - dayNumber(measuredOn);
  // A later date can only come from a device in an earlier time zone.
  if (days <= 0) return "bugün";
  return days === 1 ? "dün" : `${days} gün önce`;
}

// One dated value of a chart (SeriesChart): a weight, a waist, a day's best set.
export type SeriesPoint = { id: string; date: string; value: number };

// SVG coordinates for a dated series, oldest first. x follows the calendar, so
// a gap in the log shows as a gap; y spans the data plus 1 unit on each side.
export function chartPoints(
  data: SeriesPoint[],
  box: { width: number; height: number; pad: number }
): { points: { x: number; y: number; item: SeriesPoint }[]; min: number; max: number } {
  const series = data
    .map((item) => ({ item, value: item.value, day: dayNumber(item.date) }))
    .sort((a, b) => a.day - b.day);
  if (series.length === 0) return { points: [], min: 0, max: 0 };

  const values = series.map((item) => item.value);
  const min = Math.min(...values) - 1;
  const max = Math.max(...values) + 1;
  const first = series[0].day;
  const span = series[series.length - 1].day - first;
  const innerWidth = box.width - 2 * box.pad;
  const innerHeight = box.height - 2 * box.pad;

  return {
    points: series.map(({ item, value, day }) => ({
      // A single point sits in the middle.
      x: box.pad + (span === 0 ? 0.5 : (day - first) / span) * innerWidth,
      y: box.pad + ((max - value) / (max - min)) * innerHeight,
      item,
    })),
    min,
    max,
  };
}
