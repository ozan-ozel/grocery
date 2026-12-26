import type { PersonalPlans, PlanBody } from "./mealPersonalization";
import { isValidActivityDetail, type ActivityDetail } from "./activityEnergy";
import {
  migrateLegacyExclusions,
  type FoodExclusion,
  type AllergenClassExclusion,
} from "./foodExclusions";
import { apiFetch } from "@/lib/apiFetch";

type PersonalPlanRow = {
  user_id: string;
  name: string;
  equation_sex: string;
  age_years: number;
  height_cm: number;
  weight_kg: number;
  activity: string;
  goal: string;
  waist_cm: number | null;
  excluded_food_ids: string[] | null;
  food_exclusions: FoodExclusion[] | null;
  // Absent on a row saved before supabase/15-personal-plan-allergen-exclusions.sql
  // ran — no legacy predecessor to migrate from, unlike food_exclusions.
  allergen_class_exclusions: AllergenClassExclusion[] | null;
  // Absent on a row read before supabase/30-personal-plan-second-plan.sql ran.
  second_plan?: SecondPlanWire | null;
  active_plan?: number | null;
  // Absent on a row read before supabase/31-personal-plan-out-of-scope.sql ran.
  out_of_scope?: boolean | null;
  // Absent on a row read before supabase/34-personal-plan-activity-detail.sql ran.
  activity_detail?: ActivityDetailWire | null;
};

// "Sporlarımı gir" on the wire (snake_case); null = option 1. See
// src/lib/activityEnergy.ts.
type ActivityDetailWire = {
  daily: string;
  sports: { sport: string; tempo: string; sessions_per_week: number; minutes: number }[];
};

function detailFromWire(w: ActivityDetailWire | null | undefined): ActivityDetail | null {
  if (!w || !Array.isArray(w.sports)) return null;
  const detail = {
    daily: w.daily,
    sports: w.sports.map(e => ({
      sport: e?.sport,
      tempo: e?.tempo,
      sessionsPerWeek: e?.sessions_per_week,
      minutes: e?.minutes,
    })),
  };
  return isValidActivityDetail(detail) ? detail : null;
}

function detailToWire(d: ActivityDetail | null | undefined): ActivityDetailWire | null {
  if (!d) return null;
  return {
    daily: d.daily,
    sports: d.sports.map(e => ({
      sport: e.sport,
      tempo: e.tempo,
      sessions_per_week: e.sessionsPerWeek,
      minutes: e.minutes,
    })),
  };
}

// The server copy: the plans, and the DEC-012 scope answer (null = never
// answered on the account).
export type ServerPersonalPlan = { plans: PersonalPlans; outOfScope: boolean | null };

type SecondPlanWire = {
  name: string;
  equation_sex: string;
  age_years: number;
  height_cm: number;
  weight_kg: number;
  activity: string;
  goal: string;
  waist_cm: number | null;
  activity_detail?: ActivityDetailWire | null;
};

function bodyFromWire(w: SecondPlanWire): PlanBody {
  return {
    name: w.name,
    equationSex: w.equation_sex as PlanBody["equationSex"],
    ageYears: w.age_years,
    heightCm: w.height_cm,
    weightKg: w.weight_kg,
    activity: w.activity as PlanBody["activity"],
    activityDetail: detailFromWire(w.activity_detail),
    goal: w.goal as PlanBody["goal"],
    waistCm: w.waist_cm ?? undefined,
  };
}

function bodyToWire(b: PlanBody): SecondPlanWire {
  return {
    name: b.name,
    equation_sex: b.equationSex,
    age_years: b.ageYears,
    height_cm: b.heightCm,
    weight_kg: b.weightKg,
    activity: b.activity,
    goal: b.goal,
    waist_cm: b.waistCm ?? null,
    activity_detail: detailToWire(b.activityDetail),
  };
}

function fromRow(row: PersonalPlanRow): PersonalPlans {
  const second = row.second_plan ? bodyFromWire(row.second_plan) : null;
  const primary: PlanBody = {
    name: row.name,
    equationSex: row.equation_sex as PlanBody["equationSex"],
    ageYears: row.age_years,
    heightCm: row.height_cm,
    weightKg: row.weight_kg,
    activity: row.activity as PlanBody["activity"],
    activityDetail: detailFromWire(row.activity_detail),
    goal: row.goal as PlanBody["goal"],
    waistCm: row.waist_cm ?? undefined,
  };
  return {
    primary,
    second,
    active: second && row.active_plan === 2 ? 2 : 1,
    // food_exclusions is authoritative once present. A row saved before the
    // 13-personal-plan-food-exclusions.sql migration ran (or backfilled but
    // not yet re-fetched) falls back to migrating the legacy column —
    // same no-silent-downgrade rule as everywhere else this migration
    // touches (Phase 9 §20.11 invariant 10).
    foodExclusions:
      row.food_exclusions ?? migrateLegacyExclusions(row.excluded_food_ids ?? []),
    allergenExclusions: row.allergen_class_exclusions ?? [],
  };
}

function apiUrl(path: string): string {
  const baseUrl = import.meta.env.VITE_API_BASE ?? "";
  return `${baseUrl}${path}`;
}

// Scoped server-side to the logged-in session — see api/personal-plan.ts. The
// userId is not sent; it only keys the in-flight request below.
//
// useMealPersonalization is mounted by App, MealPlanView and (through
// useRemainingToday) MealPlanView again, so a boot straight into the Yemek
// section asks for the same profile three times at once. Concurrent calls for
// the same user share one request; keying by userId keeps a sign-out/sign-in
// during the request from handing the old user's profile to the new one.
let inflightFetch: {
  userId: string;
  promise: Promise<ServerPersonalPlan | null | undefined>;
} | null = null;

// null = the server has no row; undefined = the request failed.
export function fetchPersonalPlan(userId: string): Promise<ServerPersonalPlan | null | undefined> {
  if (inflightFetch?.userId === userId) return inflightFetch.promise;
  const promise = requestPersonalPlan().finally(() => {
    if (inflightFetch?.promise === promise) inflightFetch = null;
  });
  inflightFetch = { userId, promise };
  return promise;
}

async function requestPersonalPlan(): Promise<ServerPersonalPlan | null | undefined> {
  try {
    const res = await apiFetch(apiUrl("/api/personal-plan"), {
      method: "GET",
      headers: { "content-type": "application/json" },
    });
    if (!res.ok) {
      console.warn("[personalPlan] fetch failed:", res.status);
      return undefined;
    }
    const row = (await res.json()) as PersonalPlanRow | null;
    if (!row) return null;
    return {
      plans: fromRow(row),
      outOfScope: typeof row.out_of_scope === "boolean" ? row.out_of_scope : null,
    };
  } catch (err) {
    console.warn("[personalPlan] fetch threw:", err);
    return undefined;
  }
}

// includeStructure false -> the body leaves out second_plan and active_plan
// entirely, so the server keeps whatever it has (a device that never loaded the
// server copy must not delete plan 2). outOfScope undefined leaves the scope
// answer out the same way.
export async function savePersonalPlan(
  plans: PersonalPlans,
  includeStructure: boolean,
  outOfScope?: boolean,
): Promise<boolean> {
  const p = plans.primary;
  try {
    const res = await apiFetch(apiUrl("/api/personal-plan"), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: p.name,
        equation_sex: p.equationSex,
        age_years: p.ageYears,
        height_cm: p.heightCm,
        weight_kg: p.weightKg,
        activity: p.activity,
        goal: p.goal,
        waist_cm: p.waistCm ?? null,
        activity_detail: detailToWire(p.activityDetail),
        food_exclusions: plans.foodExclusions,
        allergen_class_exclusions: plans.allergenExclusions,
        ...(includeStructure
          ? {
              second_plan: plans.second ? bodyToWire(plans.second) : null,
              active_plan: plans.second ? plans.active : 1,
            }
          : {}),
        ...(outOfScope !== undefined ? { out_of_scope: outOfScope } : {}),
      }),
    });
    if (!res.ok) {
      console.warn("[personalPlan] save failed:", res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[personalPlan] save threw:", err);
    return false;
  }
}
