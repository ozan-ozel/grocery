// GET /api/personal-plan  -> PersonalPlanRow | null  (read the caller's own profile)
// PUT /api/personal-plan  { ...profile }             -> PersonalPlanRow  (upsert)
//
// Also serves the caller's saved meals ("Yemeklerim") as a second resource,
// selected by `?_resource=saved-meals` — vercel.json rewrites /api/saved-meals
// to it. Merged into this function (rather than a new file) because the project
// sits at the 12-function Hobby limit, and both are per-user data guarded the
// same way (requireUser + RLS on user_id). See the handlers at the bottom:
//   GET    /api/saved-meals            -> SavedMealRow[]   (newest first)
//   POST   /api/saved-meals            -> SavedMealRow     (create; client id)
//   PATCH  /api/saved-meals?id=<id>    -> SavedMealRow     (replace name/items/steps)
//   DELETE /api/saved-meals?id=<id>    -> { ok: true }
//
// A third resource, the weight log ("Kilo takibi"), is selected the same way by
// `?_resource=weight-entries` (rewrite /api/weight-entries). One entry per
// (plan, date); every PUT / DELETE ?id copies the plan's latest values back onto
// personal_plan (plan 1: columns, plan 2: second_plan):
//   GET    /api/weight-entries?plan=1|2 -> WeightEntryRow[]    (newest first)
//   PUT    /api/weight-entries          -> WeightWriteResponse (create/replace)
//   PUT    /api/weight-entries { plan, entries: [...] } -> WeightWriteResponse (many at once)
//   DELETE /api/weight-entries?id=<id>  -> WeightWriteResponse
//   DELETE /api/weight-entries?plan=2   -> { ok: true }        (empty plan 2's log)
//
// A fourth, the training notebook ("Antrenman defteri"), by `?_resource=workouts`
// (rewrite /api/workouts). Nothing in it feeds energy or macros:
//   GET    /api/workouts?plan=1|2       -> { days: [...exercises: [...sets]] }
//   PUT    /api/workouts { kind: day | exercise | set | order, ... } -> the changed container
//   DELETE /api/workouts?kind=&id=      -> the changed container
//   DELETE /api/workouts?plan=2         -> { ok: true }        (empty plan 2's notebook)
//
// Up to two named plans per user: the top-level columns are plan 1, `second_plan`
// (jsonb, null = none) holds plan 2's body and `active_plan` (1 | 2) says which
// one drives the meal plan. Food and allergen exclusions stay top-level and are
// shared by both plans. PUT writes `second_plan` / `active_plan` only when the
// body carries them (both together), so an old client that omits them leaves
// both columns untouched. `out_of_scope` (DEC-012 self-attestation, null = never
// answered) follows the same rule: written only when the body carries a boolean.
//
// One profile per logged-in user, scoped entirely by the session's userId
// (never a client-supplied id) — no separate access check needed beyond
// requireUser. Every request authenticates to PostgREST as the caller's own
// Supabase session — RLS's personal_plan_all policy (user_id =
// current_app_user_id()) backs this.

import { requireUser, userRestHeaders, authErrorResponse, type AuthUser, withSessionCookies } from "../lib/auth.js";

export type FoodExclusionRow = {
  foodId: string;
  reason: "allergy" | "intolerance" | "unclear" | "preference" | "unclassified";
  createdAt: string;
};

// Türkiye/EU 14 — see src/lib/allergenClasses.ts for the canonical
// definition. Duplicated here rather than imported, matching this file's
// existing precedent of keeping its own literal copies of shared validation
// constants (VALID_REASONS below).
export type AllergenClassId =
  | "gluten_cereals"
  | "crustaceans"
  | "eggs"
  | "fish"
  | "peanuts"
  | "soybeans"
  | "milk"
  | "tree_nuts"
  | "celery"
  | "mustard"
  | "sesame"
  | "sulphites"
  | "lupin"
  | "molluscs";

export type AllergenClassExclusionRow = {
  allergenClass: AllergenClassId;
  reason: "allergy" | "intolerance" | "unclear" | "preference" | "unclassified";
  createdAt: string;
};

// "Sporlarımı gir" (34): null = the five-level activity dropdown. Same shape and
// limits as src/lib/activityEnergy.ts (isValidActivityDetail), repeated here
// because this file does not import from src/. Keep the two in sync.
export type ActivityDetailRow = {
  daily: "seated" | "mixed" | "on_feet";
  sports: {
    sport: "walk" | "bike" | "swim" | "run";
    tempo: "light" | "moderate" | "vigorous";
    sessions_per_week: number;
    minutes: number;
  }[];
};

export type SecondPlanRow = {
  name: string;
  equation_sex: string;
  age_years: number;
  height_cm: number;
  weight_kg: number;
  activity: string;
  goal: string;
  waist_cm: number | null;
  activity_detail: ActivityDetailRow | null;
};

export type PersonalPlanRow = {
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
  food_exclusions: FoodExclusionRow[] | null;
  allergen_class_exclusions: AllergenClassExclusionRow[] | null;
  second_plan: SecondPlanRow | null;
  active_plan: 1 | 2;
  // DEC-012 self-attestation; null = not answered on any device yet (31).
  out_of_scope: boolean | null;
  activity_detail: ActivityDetailRow | null;
};

const PLAN_NAME_MAX = 40;

// The ranges validateProfile (src/lib/mealPersonalization.ts) enforces before
// Kaydet; repeated here because this file does not import from src/ (separate
// build target). Keep the two in sync. Out-of-range numbers are rejected, not
// clamped: a weight of 0 once reached the database because only the type was
// checked, and calculateTargets then returned nothing.
const PROFILE_RANGES = {
  age_years: [18, 100],
  height_cm: [120, 230],
  weight_kg: [35, 300],
  waist_cm: [40, 250],
} as const;

// The first field outside its range, or null when all are in range. waist_cm
// null means "not given" and is fine.
function outOfRange(values: {
  age_years: number;
  height_cm: number;
  weight_kg: number;
  waist_cm: number | null;
}): string | null {
  for (const key of Object.keys(PROFILE_RANGES) as (keyof typeof PROFILE_RANGES)[]) {
    const value = values[key];
    if (value === null) continue;
    const [min, max] = PROFILE_RANGES[key];
    if (value < min || value > max) return `${key} must be between ${min} and ${max}`;
  }
  return null;
}

const JSON_HEADERS = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

const SELECT_COLS =
  "user_id,name,equation_sex,age_years,height_cm,weight_kg,activity,goal,waist_cm,excluded_food_ids,food_exclusions,allergen_class_exclusions,second_plan,active_plan,out_of_scope,activity_detail";

const VALID_SEX = ["female", "male"];
const VALID_ACTIVITY = ["sedentary", "light", "moderate", "high", "very_high"];
const VALID_GOAL = ["maintain", "loss", "gain"];
const VALID_DAILY = ["seated", "mixed", "on_feet"];
const VALID_SPORT = ["walk", "bike", "swim", "run"];
const VALID_TEMPO = ["light", "moderate", "vigorous"];
const SPORT_ROWS_MAX = 8;

function intIn(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

// null stays null (option 1). Unknown keys are dropped.
function parseActivityDetail(value: unknown): ActivityDetailRow | null | "invalid" {
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return "invalid";
  const v = value as Record<string, unknown>;
  if (typeof v.daily !== "string" || !VALID_DAILY.includes(v.daily)) return "invalid";
  if (!Array.isArray(v.sports) || v.sports.length > SPORT_ROWS_MAX) return "invalid";
  const sports: ActivityDetailRow["sports"] = [];
  for (const raw of v.sports) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "invalid";
    const e = raw as Record<string, unknown>;
    if (typeof e.sport !== "string" || !VALID_SPORT.includes(e.sport)) return "invalid";
    if (typeof e.tempo !== "string" || !VALID_TEMPO.includes(e.tempo)) return "invalid";
    if (!intIn(e.sessions_per_week, 1, 14) || !intIn(e.minutes, 10, 300)) return "invalid";
    sports.push({
      sport: e.sport as ActivityDetailRow["sports"][number]["sport"],
      tempo: e.tempo as ActivityDetailRow["sports"][number]["tempo"],
      sessions_per_week: e.sessions_per_week,
      minutes: e.minutes,
    });
  }
  return { daily: v.daily as ActivityDetailRow["daily"], sports };
}
const VALID_REASONS = ["allergy", "intolerance", "unclear", "preference", "unclassified"];
const VALID_ALLERGEN_CLASSES = [
  "gluten_cereals",
  "crustaceans",
  "eggs",
  "fish",
  "peanuts",
  "soybeans",
  "milk",
  "tree_nuts",
  "celery",
  "mustard",
  "sesame",
  "sulphites",
  "lupin",
  "molluscs",
];

// Rejects a malformed/unrecognized entry outright (400) rather than silently
// dropping or coercing it — fail-closed, matching the resolver's own rule
// (Phase 9 §20 Milestone 1). Returns null on any validation failure so the
// caller can report which entry was bad.
function parseFoodExclusions(value: unknown): FoodExclusionRow[] | null {
  if (!Array.isArray(value)) return null;
  const parsed: FoodExclusionRow[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) return null;
    const e = entry as Record<string, unknown>;
    if (typeof e.foodId !== "string" || !e.foodId.trim()) return null;
    if (typeof e.reason !== "string" || !VALID_REASONS.includes(e.reason)) return null;
    if (typeof e.createdAt !== "string" || !e.createdAt) return null;
    parsed.push({
      foodId: e.foodId,
      reason: e.reason as FoodExclusionRow["reason"],
      createdAt: e.createdAt,
    });
  }
  return parsed;
}

// Same fail-closed rule as parseFoodExclusions — an unrecognized
// allergenClass is rejected outright (400), never silently dropped or
// coerced, since a class string outside the fixed 14 could otherwise be
// stored and then silently never match anything at enforcement time.
function parseAllergenClassExclusions(value: unknown): AllergenClassExclusionRow[] | null {
  if (!Array.isArray(value)) return null;
  const parsed = new Map<AllergenClassId, AllergenClassExclusionRow>();
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) return null;
    const e = entry as Record<string, unknown>;
    if (typeof e.allergenClass !== "string" || !VALID_ALLERGEN_CLASSES.includes(e.allergenClass))
      return null;
    if (typeof e.reason !== "string" || !VALID_REASONS.includes(e.reason)) return null;
    if (typeof e.createdAt !== "string" || !e.createdAt) return null;
    const parsedEntry: AllergenClassExclusionRow = {
      allergenClass: e.allergenClass as AllergenClassId,
      reason: e.reason as AllergenClassExclusionRow["reason"],
      createdAt: e.createdAt,
    };
    // Keep the most recent submitted choice for a class. Other classes are
    // preserved, so normalization cannot create duplicate React keys or
    // discard independent allergen exclusions.
    parsed.set(parsedEntry.allergenClass, parsedEntry);
  }
  return [...parsed.values()];
}

// Validates plan 2's body with the same rules as the top-level fields. Unknown
// keys are dropped. A name longer than the limit is cut, not rejected.
function parseSecondPlan(value: unknown): SecondPlanRow | null | "invalid" {
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return "invalid";
  const p = value as Record<string, unknown>;
  const name = typeof p.name === "string" ? p.name.trim().slice(0, PLAN_NAME_MAX) : "";
  if (!name) return "invalid";
  if (typeof p.equation_sex !== "string" || !VALID_SEX.includes(p.equation_sex)) return "invalid";
  if (typeof p.activity !== "string" || !VALID_ACTIVITY.includes(p.activity)) return "invalid";
  if (typeof p.goal !== "string" || !VALID_GOAL.includes(p.goal)) return "invalid";
  const n = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const age = n(p.age_years);
  const height = n(p.height_cm);
  const weight = n(p.weight_kg);
  if (age === null || height === null || weight === null) return "invalid";
  const waist = p.waist_cm === undefined || p.waist_cm === null ? null : n(p.waist_cm);
  if (p.waist_cm !== undefined && p.waist_cm !== null && waist === null) return "invalid";
  if (outOfRange({ age_years: age, height_cm: height, weight_kg: weight, waist_cm: waist })) {
    return "invalid";
  }
  // Absent = parsed as null here; handleWrite then keeps the stored value (an
  // older bundle that predates 34 sends plan 2 without the key).
  const detail = p.activity_detail === undefined ? null : parseActivityDetail(p.activity_detail);
  if (detail === "invalid") return "invalid";
  return {
    name,
    equation_sex: p.equation_sex,
    age_years: age,
    height_cm: height,
    weight_kg: weight,
    activity: p.activity,
    goal: p.goal,
    waist_cm: waist,
    activity_detail: detail,
  };
}

function restBase(url: string): string {
  return `${url.replace(/\/$/, "")}/rest/v1`;
}

export default withSessionCookies({
  async fetch(request: Request): Promise<Response> {
    let user: AuthUser;
    try {
      user = await requireUser(request);
    } catch (err) {
      return authErrorResponse(err);
    }
    const url = new URL(request.url);
    if (url.searchParams.get("_resource") === "saved-meals") {
      return handleSavedMeals(request, user, url);
    }
    if (url.searchParams.get("_resource") === "weight-entries") {
      return handleWeightEntries(request, user, url);
    }
    if (url.searchParams.get("_resource") === "workouts") {
      return handleWorkouts(request, user, url);
    }
    const method = request.method.toUpperCase();
    if (method === "GET") return handleGet(user);
    if (method === "PUT") return handleWrite(request, user);
    return json({ error: "method not allowed" }, 405);
  },
});

async function handleGet(user: AuthUser): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    return json({ error: "supabase not configured" }, 500);
  }

  const headers = userRestHeaders(user);

  try {
    const target = `${restBase(supabaseUrl)}/personal_plan?select=${SELECT_COLS}&user_id=eq.${encodeURIComponent(
      user.userId
    )}`;
    const response = await fetch(target, { headers });
    if (!response.ok) return json({ error: `supabase ${response.status}` }, 502);
    const data = (await response.json()) as PersonalPlanRow[];
    return json(data[0] ?? null, 200);
  } catch (e) {
    return json({ error: `failed to fetch personal plan: ${e}` }, 500);
  }
}

async function handleWrite(request: Request, user: AuthUser): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    return json({ error: "supabase not configured" }, 500);
  }

  let body: {
    name?: unknown;
    equation_sex?: unknown;
    age_years?: unknown;
    height_cm?: unknown;
    weight_kg?: unknown;
    activity?: unknown;
    goal?: unknown;
    waist_cm?: unknown;
    excluded_food_ids?: unknown;
    food_exclusions?: unknown;
    allergen_class_exclusions?: unknown;
    second_plan?: unknown;
    active_plan?: unknown;
    out_of_scope?: unknown;
    activity_detail?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, PLAN_NAME_MAX) : "";
  if (!name) return json({ error: "expected name: string (non-empty)" }, 400);
  if (typeof body.equation_sex !== "string" || !VALID_SEX.includes(body.equation_sex)) {
    return json({ error: "expected equation_sex: 'female' | 'male'" }, 400);
  }
  if (typeof body.activity !== "string" || !VALID_ACTIVITY.includes(body.activity)) {
    return json({ error: "invalid activity" }, 400);
  }
  if (typeof body.goal !== "string" || !VALID_GOAL.includes(body.goal)) {
    return json({ error: "expected goal: 'maintain' | 'loss' | 'gain'" }, 400);
  }
  const num = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const ageYears = num(body.age_years);
  const heightCm = num(body.height_cm);
  const weightKg = num(body.weight_kg);
  if (ageYears === null || heightCm === null || weightKg === null) {
    return json({ error: "age_years, height_cm, weight_kg must be numbers" }, 400);
  }
  const waistCm = body.waist_cm === undefined || body.waist_cm === null ? null : num(body.waist_cm);
  if (body.waist_cm !== undefined && body.waist_cm !== null && waistCm === null) {
    return json({ error: "waist_cm must be a number or null" }, 400);
  }
  const rangeError = outOfRange({
    age_years: ageYears,
    height_cm: heightCm,
    weight_kg: weightKg,
    waist_cm: waistCm,
  });
  if (rangeError) return json({ error: rangeError }, 400);
  // food_exclusions is the sole source of truth going forward (Phase 9 §20
  // Milestone 1); excluded_food_ids is derived from it purely as a
  // read-only historical mirror, not written from client input anymore.
  const foodExclusions = parseFoodExclusions(body.food_exclusions ?? []);
  if (foodExclusions === null) {
    return json(
      { error: "invalid food_exclusions: expected [{foodId, reason, createdAt}]" },
      400,
    );
  }
  const excludedFoodIds = foodExclusions.map(e => e.foodId);
  const allergenClassExclusions = parseAllergenClassExclusions(
    body.allergen_class_exclusions ?? [],
  );
  if (allergenClassExclusions === null) {
    return json(
      {
        error:
          "invalid allergen_class_exclusions: expected [{allergenClass, reason, createdAt}]",
      },
      400,
    );
  }

  // second_plan and active_plan travel together. Absent (old client) = neither
  // goes into the payload, so the merge-duplicates upsert leaves both columns as
  // they are.
  const hasSecond = "second_plan" in body && body.second_plan !== undefined;
  const hasActive = "active_plan" in body && body.active_plan !== undefined;
  if (hasSecond !== hasActive) {
    return json({ error: "second_plan and active_plan must be sent together" }, 400);
  }
  let structure: { second_plan: SecondPlanRow | null; active_plan: 1 | 2 } | null = null;
  if (hasSecond && hasActive) {
    const secondPlan = parseSecondPlan(body.second_plan);
    if (secondPlan === "invalid") {
      return json({ error: "invalid second_plan (missing field or a number out of range)" }, 400);
    }
    if (body.active_plan !== 1 && body.active_plan !== 2) {
      return json({ error: "expected active_plan: 1 | 2" }, 400);
    }
    if (body.active_plan === 2 && secondPlan === null) {
      return json({ error: "active_plan 2 needs a second_plan" }, 400);
    }
    structure = { second_plan: secondPlan, active_plan: body.active_plan };
  }

  const headers = {
    ...userRestHeaders(user),
    "content-type": "application/json",
    prefer: "resolution=merge-duplicates,return=representation",
  };

  // Absent (old client) = left out of the payload, so the column keeps its value.
  if (body.out_of_scope !== undefined && typeof body.out_of_scope !== "boolean") {
    return json({ error: "expected out_of_scope: boolean" }, 400);
  }
  const scope = typeof body.out_of_scope === "boolean" ? { out_of_scope: body.out_of_scope } : {};

  // Same rule for activity_detail: absent leaves the column as it is, null
  // clears it (back to the dropdown).
  let detail: { activity_detail: ActivityDetailRow | null } | Record<string, never> = {};
  if (body.activity_detail !== undefined) {
    const parsed = parseActivityDetail(body.activity_detail);
    if (parsed === "invalid") return json({ error: "invalid activity_detail" }, 400);
    detail = { activity_detail: parsed };
  }

  // The weight log wins over the request. The profile is saved local-first as a
  // whole document after a debounce, so a stale device can send an old weight:
  // a plan with log entries takes its weight and waist from the log instead.
  let topValues = { weight_kg: weightKg, waist_cm: waistCm };
  try {
    const entries = await restRows<WeightEntryRow>(
      `${restBase(supabaseUrl)}/weight_entries?select=${WEIGHT_ENTRY_COLS}&user_id=eq.${encodeURIComponent(
        user.userId
      )}&order=measured_on.desc`,
      { headers: userRestHeaders(user) }
    );
    topValues = withLogValues(topValues, entries.filter(e => e.plan === 1));
    if (structure?.second_plan) {
      structure.second_plan = withLogValues(
        structure.second_plan,
        entries.filter(e => e.plan === 2)
      );
    }
  } catch (e) {
    // Saving without the log could write a stale weight, so the save fails.
    const reason = e instanceof SupabaseError ? e.message : "request failed";
    return json({ error: `failed to read weight entries: ${reason}` }, 502);
  }

  // A plan 2 body without activity_detail (a bundle older than 34) keeps the
  // stored detail instead of clearing it.
  const secondBody = body.second_plan as Record<string, unknown> | null | undefined;
  if (structure?.second_plan && secondBody && !("activity_detail" in secondBody)) {
    try {
      const rows = await restRows<Pick<PersonalPlanRow, "second_plan">>(
        `${restBase(supabaseUrl)}/personal_plan?select=second_plan&user_id=eq.${encodeURIComponent(
          user.userId
        )}`,
        { headers: userRestHeaders(user) }
      );
      structure.second_plan.activity_detail = rows[0]?.second_plan?.activity_detail ?? null;
    } catch (e) {
      const reason = e instanceof SupabaseError ? e.message : "request failed";
      return json({ error: `failed to read personal plan: ${reason}` }, 502);
    }
  }

  const payload = {
    ...(structure ?? {}),
    ...scope,
    ...detail,
    user_id: user.userId,
    name,
    equation_sex: body.equation_sex,
    age_years: ageYears,
    height_cm: heightCm,
    weight_kg: topValues.weight_kg,
    activity: body.activity,
    goal: body.goal,
    waist_cm: topValues.waist_cm,
    excluded_food_ids: excludedFoodIds,
    food_exclusions: foodExclusions,
    allergen_class_exclusions: allergenClassExclusions,
    updated_at: new Date().toISOString(),
  };

  try {
    const response = await fetch(`${restBase(supabaseUrl)}/personal_plan?select=${SELECT_COLS}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const errorData = await response.text();
      return json({ error: `supabase ${response.status}`, details: errorData }, 502);
    }
    const data = (await response.json()) as PersonalPlanRow[];
    if (data.length === 0) return json({ error: "personal plan save failed" }, 500);
    return json(data[0], 200);
  } catch (e) {
    return json({ error: `failed to save personal plan: ${e}` }, 500);
  }
}

// -------- Saved meals ("Yemeklerim") -------------------------------------------

type SavedMealItem = { food_id: string; quantity_g: number };

export type SavedMealRow = {
  id: string;
  user_id: string;
  name: string;
  items: SavedMealItem[];
  steps: string[] | null;
  created_at: string;
};

const SAVED_MEAL_COLS = "id,user_id,name,items,steps,created_at";
// Keep in sync with SAVED_MEAL_LIMITS in src/lib/savedMeals.ts (this file does
// not import from src/, a separate build target).
const SAVED_MEAL_LIMITS = {
  nameMax: 60,
  itemsMax: 40,
  stepsMax: 30,
  stepMax: 500,
  quantityMax: 20000,
  perUserMax: 100,
};

// Validates a create/replace body. Returns the cleaned fields, or a message for
// a 400. Rejects (never silently truncates) oversized input.
function parseSavedMeal(
  body: Record<string, unknown>
): { name: string; items: SavedMealItem[]; steps: string[] } | string {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > SAVED_MEAL_LIMITS.nameMax) {
    return `expected name: string (1-${SAVED_MEAL_LIMITS.nameMax} chars)`;
  }

  if (
    !Array.isArray(body.items) ||
    body.items.length === 0 ||
    body.items.length > SAVED_MEAL_LIMITS.itemsMax
  ) {
    return `expected items: 1-${SAVED_MEAL_LIMITS.itemsMax} entries of { food_id, quantity_g }`;
  }
  const items: SavedMealItem[] = [];
  for (const raw of body.items) {
    if (typeof raw !== "object" || raw === null) return "invalid items entry";
    const entry = raw as Record<string, unknown>;
    if (typeof entry.food_id !== "string" || !entry.food_id.trim()) {
      return "items[].food_id must be a non-empty string";
    }
    if (
      typeof entry.quantity_g !== "number" ||
      !Number.isFinite(entry.quantity_g) ||
      entry.quantity_g <= 0 ||
      entry.quantity_g > SAVED_MEAL_LIMITS.quantityMax
    ) {
      return `items[].quantity_g must be a number in (0, ${SAVED_MEAL_LIMITS.quantityMax}]`;
    }
    items.push({ food_id: entry.food_id.trim(), quantity_g: entry.quantity_g });
  }

  const rawSteps = body.steps === undefined || body.steps === null ? [] : body.steps;
  if (!Array.isArray(rawSteps) || rawSteps.length > SAVED_MEAL_LIMITS.stepsMax) {
    return `expected steps: array of at most ${SAVED_MEAL_LIMITS.stepsMax} strings`;
  }
  const steps: string[] = [];
  for (const step of rawSteps) {
    if (typeof step !== "string") return "steps must be strings";
    const trimmed = step.trim();
    if (trimmed.length > SAVED_MEAL_LIMITS.stepMax) {
      return `each step must be at most ${SAVED_MEAL_LIMITS.stepMax} chars`;
    }
    if (trimmed) steps.push(trimmed);
  }

  return { name, items, steps };
}

async function handleSavedMeals(
  request: Request,
  user: AuthUser,
  url: URL
): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) return json({ error: "supabase not configured" }, 500);

  const base = `${restBase(supabaseUrl)}/saved_meals`;
  const owner = `user_id=eq.${encodeURIComponent(user.userId)}`;
  const headers = userRestHeaders(user);
  const writeHeaders = {
    ...headers,
    "content-type": "application/json",
    prefer: "return=representation",
  };
  const method = request.method.toUpperCase();

  try {
    if (method === "GET") {
      const res = await fetch(
        `${base}?select=${SAVED_MEAL_COLS}&${owner}&order=created_at.desc`,
        { headers }
      );
      if (!res.ok) return json({ error: `supabase ${res.status}` }, 502);
      return json((await res.json()) as SavedMealRow[], 200);
    }

    if (method === "POST") {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return json({ error: "invalid json" }, 400);
      }
      const id = typeof body.id === "string" ? body.id.trim() : "";
      if (!id || id.length > 64) return json({ error: "expected id: string (1-64 chars)" }, 400);
      const parsed = parseSavedMeal(body);
      if (typeof parsed === "string") return json({ error: parsed }, 400);

      // Per-user cap, so a runaway client can't grow one user's list forever.
      const countRes = await fetch(
        `${base}?select=id&${owner}&limit=${SAVED_MEAL_LIMITS.perUserMax + 1}`,
        { headers }
      );
      if (!countRes.ok) return json({ error: `supabase ${countRes.status}` }, 502);
      if (((await countRes.json()) as unknown[]).length >= SAVED_MEAL_LIMITS.perUserMax) {
        return json({ error: "saved meal limit reached" }, 409);
      }

      const res = await fetch(`${base}?select=${SAVED_MEAL_COLS}`, {
        method: "POST",
        headers: writeHeaders,
        body: JSON.stringify({ id, user_id: user.userId, ...parsed }),
      });
      if (!res.ok) {
        return json({ error: `supabase ${res.status}` }, res.status === 409 ? 409 : 502);
      }
      const rows = (await res.json()) as SavedMealRow[];
      if (rows.length === 0) return json({ error: "saved meal creation failed" }, 500);
      return json(rows[0], 201);
    }

    const id = url.searchParams.get("id")?.trim();
    if (!id) return json({ error: "expected ?id=<id>" }, 400);

    if (method === "PATCH") {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return json({ error: "invalid json" }, 400);
      }
      const parsed = parseSavedMeal(body);
      if (typeof parsed === "string") return json({ error: parsed }, 400);
      const res = await fetch(
        `${base}?id=eq.${encodeURIComponent(id)}&${owner}&select=${SAVED_MEAL_COLS}`,
        {
          method: "PATCH",
          headers: writeHeaders,
          body: JSON.stringify({ ...parsed, updated_at: new Date().toISOString() }),
        }
      );
      if (!res.ok) return json({ error: `supabase ${res.status}` }, 502);
      const rows = (await res.json()) as SavedMealRow[];
      if (rows.length === 0) return json({ error: "not found" }, 404);
      return json(rows[0], 200);
    }

    if (method === "DELETE") {
      const res = await fetch(
        `${base}?id=eq.${encodeURIComponent(id)}&${owner}&select=id`,
        { method: "DELETE", headers: writeHeaders }
      );
      if (!res.ok) return json({ error: `supabase ${res.status}` }, 502);
      if (((await res.json()) as unknown[]).length === 0) {
        return json({ error: "not found" }, 404);
      }
      return json({ ok: true }, 200);
    }

    return json({ error: "method not allowed" }, 405);
  } catch (e) {
    return json({ error: `saved meals request failed: ${e}` }, 500);
  }
}

// -------- Weight log ("Kilo takibi") -------------------------------------------

export type WeightEntryRow = {
  id: string;
  plan: 1 | 2;
  measured_on: string;
  weight_kg: number;
  waist_cm: number | null;
};

export type WeightWriteResponse = {
  entries: WeightEntryRow[];
  plan_weight_kg: number;
  plan_waist_cm: number | null;
};

// Rows in one bulk PUT; same as PASTE_MAX_ENTRIES in src/lib/weightPaste.ts. Their
// dates also go into one query string, which this keeps short.
const WEIGHT_IMPORT_MAX = 500;
const WEIGHT_ENTRY_COLS = "id,plan,measured_on,weight_kg,waist_cm";
const MEASURED_ON_MIN = "2000-01-01";

// A real calendar date YYYY-MM-DD, or null. measured_on is the device's local
// date, so it may be one day ahead of the server's UTC date (Türkiye, UTC+3).
function parseMeasuredOn(v: unknown, nowUtc: Date): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const date = new Date(`${v}T00:00:00Z`);
  // Date rolls 02-30 over into March, so the round trip must give v back.
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== v) return null;
  const max = new Date(nowUtc.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return v < MEASURED_ON_MIN || v > max ? null : v;
}

// The values a plan takes from its log: the latest entry's weight, and the waist
// of the latest entry that has one. Null for an empty log. Any row order.
function latestPlanValues(
  rows: WeightEntryRow[]
): { weight_kg: number; waist_cm: number | null } | null {
  const sorted = [...rows].sort((a, b) => b.measured_on.localeCompare(a.measured_on));
  if (sorted.length === 0) return null;
  return {
    weight_kg: sorted[0].weight_kg,
    waist_cm: sorted.find(r => r.waist_cm !== null)?.waist_cm ?? null,
  };
}

// A plan's body with the log's values over it. No entries, or no waist in any of
// them, keeps what the body already has.
function withLogValues<T extends { weight_kg: number; waist_cm: number | null }>(
  values: T,
  rows: WeightEntryRow[]
): T {
  const latest = latestPlanValues(rows);
  if (!latest) return values;
  return { ...values, weight_kg: latest.weight_kg, waist_cm: latest.waist_cm ?? values.waist_cm };
}

// PostgREST request that throws on a non-2xx status; the callers turn that into
// a 502.
class SupabaseError extends Error {
  constructor(readonly status: number) {
    super(`supabase ${status}`);
  }
}

async function restRows<T>(target: string, init: RequestInit): Promise<T[]> {
  const res = await fetch(target, init);
  if (!res.ok) {
    // Status and response body only: the request headers carry the caller's token.
    console.error(`personal-plan: supabase ${res.status}`, await res.text());
    throw new SupabaseError(res.status);
  }
  return (await res.json()) as T[];
}

type PlanValuesRow = Pick<PersonalPlanRow, "weight_kg" | "waist_cm" | "second_plan">;

// Copies the plan's latest log values onto personal_plan and returns the plan's
// full log with the resulting values. An empty log leaves the plan as it is.
// The row is read again right before the PATCH, so a profile save that landed
// since the caller's 409 check is not written over with older values.
// `checked` (that earlier read) only fills the response if the plan is gone by now.
async function syncPlanFromEntries(
  supabaseUrl: string,
  user: AuthUser,
  plan: 1 | 2,
  checked: PlanValuesRow
): Promise<WeightWriteResponse> {
  const owner = `user_id=eq.${encodeURIComponent(user.userId)}`;
  const headers = userRestHeaders(user);
  const entries = await restRows<WeightEntryRow>(
    `${restBase(supabaseUrl)}/weight_entries?select=${WEIGHT_ENTRY_COLS}&${owner}&plan=eq.${plan}&order=measured_on.desc`,
    { headers }
  );
  const latest = latestPlanValues(entries);
  // A log with no waist says nothing about the waist, so it is not sent.
  const values = latest && {
    weight_kg: latest.weight_kg,
    ...(latest.waist_cm === null ? {} : { waist_cm: latest.waist_cm }),
  };
  const readPlan = async () => {
    const [row] = await restRows<PlanValuesRow & { updated_at: string }>(
      `${restBase(supabaseUrl)}/personal_plan?select=weight_kg,waist_cm,second_plan,updated_at&${owner}`,
      { headers }
    );
    return row;
  };
  const patchPlan = (body: Record<string, unknown>, filter = "") =>
    restRows(`${restBase(supabaseUrl)}/personal_plan?${owner}${filter}&select=user_id`, {
      method: "PATCH",
      headers: { ...headers, "content-type": "application/json", prefer: "return=representation" },
      body: JSON.stringify({ ...body, updated_at: new Date().toISOString() }),
    });

  let fresh = await readPlan();
  if (values && fresh && plan === 1) {
    // Two columns of their own: nothing else in the row is written over.
    await patchPlan(values);
  } else if (values && fresh?.second_plan) {
    // Plan 2 is one jsonb object, so the PATCH writes back every plan-2 field as
    // read above. It only applies if the row is unchanged since that read (every
    // write sets updated_at); a profile PUT that landed in between makes it match
    // no row, and the row is read again. Each try is a fresh read, so nothing
    // older than the latest save is written back.
    for (let attempt = 0; attempt < 3 && fresh?.second_plan; attempt++) {
      const applied = await patchPlan(
        { second_plan: { ...fresh.second_plan, ...values } },
        `&updated_at=eq.${encodeURIComponent(fresh.updated_at)}`
      );
      if (applied.length > 0) break;
      fresh = await readPlan();
    }
    // Still no match after the tries: the profile PUT that keeps landing takes its
    // plan-2 weight from the log itself (handleWrite), so the row is not left stale.
  }
  const current = plan === 2 ? fresh?.second_plan : fresh;

  const shown = current ?? (plan === 2 ? checked.second_plan! : checked);
  return {
    entries,
    plan_weight_kg: latest?.weight_kg ?? shown.weight_kg,
    plan_waist_cm: latest?.waist_cm ?? shown.waist_cm,
  };
}

async function handleWeightEntries(
  request: Request,
  user: AuthUser,
  url: URL
): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) return json({ error: "supabase not configured" }, 500);

  const base = `${restBase(supabaseUrl)}/weight_entries`;
  const owner = `user_id=eq.${encodeURIComponent(user.userId)}`;
  const headers = userRestHeaders(user);
  const writeHeaders = {
    ...headers,
    "content-type": "application/json",
    prefer: "return=representation",
  };
  const method = request.method.toUpperCase();
  const planParam = url.searchParams.get("plan");
  const id = url.searchParams.get("id")?.trim();

  // The profile row an entry write syncs into, or the 409 that refuses the write.
  const profileFor = async (plan: 1 | 2): Promise<PlanValuesRow | Response> => {
    const rows = await restRows<PlanValuesRow>(
      `${restBase(supabaseUrl)}/personal_plan?select=weight_kg,waist_cm,second_plan&${owner}`,
      { headers }
    );
    if (rows.length === 0) return json({ error: "no profile" }, 409);
    if (plan === 2 && !rows[0].second_plan) return json({ error: "no second plan" }, 409);
    return rows[0];
  };

  // Bulk PUT: weights only, stored by one upsert, so all of them land or none.
  const importEntries = async (plan: 1 | 2, list: unknown): Promise<Response> => {
    if (!Array.isArray(list) || list.length === 0 || list.length > WEIGHT_IMPORT_MAX) {
      return json({ error: `expected entries: 1-${WEIGHT_IMPORT_MAX} items` }, 400);
    }
    const now = new Date();
    const [min, max] = PROFILE_RANGES.weight_kg;
    const weights = new Map<string, number>();
    for (const item of list as unknown[]) {
      const { measured_on, weight_kg } = (item ?? {}) as Record<string, unknown>;
      const measuredOn = parseMeasuredOn(measured_on, now);
      if (!measuredOn || weights.has(measuredOn)) {
        return json({ error: "expected each measured_on once: YYYY-MM-DD, not in the future" }, 400);
      }
      if (typeof weight_kg !== "number" || !(weight_kg >= min && weight_kg <= max)) {
        return json({ error: `weight_kg must be a number between ${min} and ${max}` }, 400);
      }
      weights.set(measuredOn, weight_kg);
    }

    const profile = await profileFor(plan);
    if (profile instanceof Response) return profile;

    // Every upserted row carries the same columns, so a logged date sends back
    // its own id and waist.
    const logged = await restRows<Pick<WeightEntryRow, "id" | "measured_on" | "waist_cm">>(
      `${base}?select=id,measured_on,waist_cm&${owner}&plan=eq.${plan}&measured_on=in.(${[...weights.keys()].join(",")})`,
      { headers }
    );
    const byDate = new Map(logged.map(row => [row.measured_on, row]));
    await restRows(`${base}?on_conflict=user_id,plan,measured_on&select=id`, {
      method: "POST",
      headers: { ...writeHeaders, prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(
        [...weights].map(([measured_on, weight_kg]) => ({
          id: byDate.get(measured_on)?.id ?? crypto.randomUUID(),
          user_id: user.userId,
          plan,
          measured_on,
          weight_kg,
          waist_cm: byDate.get(measured_on)?.waist_cm ?? null,
          updated_at: now.toISOString(),
        }))
      ),
    });
    return json(await syncPlanFromEntries(supabaseUrl, user, plan, profile), 200);
  };

  try {
    if (method === "GET") {
      if (planParam !== "1" && planParam !== "2") return json({ error: "expected ?plan=1|2" }, 400);
      const rows = await restRows<WeightEntryRow>(
        `${base}?select=${WEIGHT_ENTRY_COLS}&${owner}&plan=eq.${planParam}&order=measured_on.desc`,
        { headers }
      );
      return json(rows, 200);
    }

    if (method === "PUT") {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return json({ error: "invalid json" }, 400);
      }
      if (typeof body !== "object" || body === null) return json({ error: "invalid json" }, 400);

      const editId = body.id === undefined ? null : body.id;
      if (editId !== null && (typeof editId !== "string" || !editId || editId.length > 64)) {
        return json({ error: "expected id: string (1-64 chars)" }, 400);
      }
      const plan = body.plan;
      if (plan !== 1 && plan !== 2) return json({ error: "expected plan: 1 | 2" }, 400);
      if (body.entries !== undefined) return await importEntries(plan, body.entries);
      const measuredOn = parseMeasuredOn(body.measured_on, new Date());
      if (!measuredOn) {
        return json({ error: "expected measured_on: YYYY-MM-DD, not in the future" }, 400);
      }
      const inRange = (v: unknown, [min, max]: readonly [number, number]): v is number =>
        typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
      const weight = body.weight_kg;
      if (!inRange(weight, PROFILE_RANGES.weight_kg)) {
        const [min, max] = PROFILE_RANGES.weight_kg;
        return json({ error: `weight_kg must be a number between ${min} and ${max}` }, 400);
      }
      // Absent = keep the existing row's waist; null = clear it.
      const waist = body.waist_cm;
      if (waist !== undefined && waist !== null && !inRange(waist, PROFILE_RANGES.waist_cm)) {
        const [min, max] = PROFILE_RANGES.waist_cm;
        return json({ error: `waist_cm must be a number between ${min} and ${max}, or null` }, 400);
      }

      const profile = await profileFor(plan);
      if (profile instanceof Response) return profile;

      // The row already on this date, if any: one entry per (plan, date).
      const [onDate] = await restRows<{ id: string }>(
        `${base}?select=id&${owner}&plan=eq.${plan}&measured_on=eq.${measuredOn}`,
        { headers }
      );
      let targetId: string | undefined = onDate?.id;
      if (editId !== null) {
        const [edited] = await restRows<{ plan: 1 | 2 }>(
          `${base}?select=plan&${owner}&id=eq.${encodeURIComponent(editId)}`,
          { headers }
        );
        if (!edited) return json({ error: "not found" }, 404);
        // An entry never moves to the other plan.
        if (edited.plan !== plan) return json({ error: "plan does not match the entry" }, 400);
        // Moved onto a taken date: the edited entry replaces that one.
        if (onDate && onDate.id !== editId) {
          await restRows(`${base}?id=eq.${encodeURIComponent(onDate.id)}&${owner}&select=id`, {
            method: "DELETE",
            headers: writeHeaders,
          });
        }
        targetId = editId;
      }

      const fields = {
        measured_on: measuredOn,
        weight_kg: weight,
        ...(waist === undefined ? {} : { waist_cm: waist }),
      };
      if (targetId) {
        await restRows(`${base}?id=eq.${encodeURIComponent(targetId)}&${owner}&select=id`, {
          method: "PATCH",
          headers: writeHeaders,
          body: JSON.stringify({ ...fields, updated_at: new Date().toISOString() }),
        });
      } else {
        await restRows(`${base}?select=id`, {
          method: "POST",
          headers: writeHeaders,
          body: JSON.stringify({ id: crypto.randomUUID(), user_id: user.userId, plan, ...fields }),
        });
      }
      return json(await syncPlanFromEntries(supabaseUrl, user, plan, profile), 200);
    }

    if (method === "DELETE") {
      if (id) {
        const [entry] = await restRows<{ plan: 1 | 2 }>(
          `${base}?select=plan&${owner}&id=eq.${encodeURIComponent(id)}`,
          { headers }
        );
        if (!entry) return json({ error: "not found" }, 404);
        const profile = await profileFor(entry.plan);
        if (profile instanceof Response) return profile;
        await restRows(`${base}?id=eq.${encodeURIComponent(id)}&${owner}&select=id`, {
          method: "DELETE",
          headers: writeHeaders,
        });
        return json(await syncPlanFromEntries(supabaseUrl, user, entry.plan, profile), 200);
      }
      // Only plan 2's log can be emptied: it goes away with the plan.
      if (planParam !== "2") return json({ error: "expected ?id=<id> or ?plan=2" }, 400);
      await restRows(`${base}?${owner}&plan=eq.2&select=id`, {
        method: "DELETE",
        headers: writeHeaders,
      });
      return json({ ok: true }, 200);
    }

    return json({ error: "method not allowed" }, 405);
  } catch (e) {
    if (e instanceof SupabaseError) return json({ error: e.message }, 502);
    return json({ error: `weight entries request failed: ${e}` }, 500);
  }
}

// -------- Training notebook ("Antrenman defteri") ------------------------------

type WorkoutDayRow = { id: string; name: string; position: number };
type WorkoutExerciseRow = {
  id: string;
  day_id: string;
  name: string;
  measure: "reps" | "time";
  position: number;
};
type WorkoutSetRow = {
  id: string;
  exercise_id: string;
  performed_on: string;
  position: number;
  reps: number | null;
  weight_kg: number | null;
  duration_sec: number | null;
};

const WORKOUT_DAY_COLS = "id,name,position";
const WORKOUT_EXERCISE_COLS = "id,day_id,name,measure,position";
const WORKOUT_SET_COLS = "id,exercise_id,performed_on,position,reps,weight_kg,duration_sec";
// Same limits as WORKOUT_LIMITS in src/lib/workoutLog.ts and the checks in 35.
const WORKOUT_LIMITS = {
  dayNameMax: 40,
  exerciseNameMax: 60,
  reps: [1, 500],
  weightKg: [0, 500],
  durationSec: [1, 36000],
  positionMax: 100000,
  orderIdsMax: 500,
} as const;

function workoutId(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 && v.length <= 64 ? v : null;
}

function workoutName(v: unknown, max: number): string | null {
  const name = typeof v === "string" ? v.trim() : "";
  return name && name.length <= max ? name : null;
}

// Every write is safe to repeat: the client generates the ids and replays its
// unsent writes, so a PUT is an upsert by id. Each answers with the container
// it changed, for the client to put in place of its own.
async function handleWorkouts(request: Request, user: AuthUser, url: URL): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) return json({ error: "supabase not configured" }, 500);

  const rest = restBase(supabaseUrl);
  const owner = `user_id=eq.${encodeURIComponent(user.userId)}`;
  const headers = userRestHeaders(user);
  const writeHeaders = {
    ...headers,
    "content-type": "application/json",
    prefer: "return=representation",
  };
  const eq = (column: string, value: string) => `${column}=eq.${encodeURIComponent(value)}`;

  const upsert = (table: string, row: Record<string, unknown>) =>
    restRows(`${rest}/${table}?on_conflict=id&select=id`, {
      method: "POST",
      headers: { ...writeHeaders, prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        ...row,
        user_id: user.userId,
        updated_at: new Date().toISOString(),
      }),
    });

  // The containers.
  const listDays = (plan: number) =>
    restRows<WorkoutDayRow>(
      `${rest}/workout_days?select=${WORKOUT_DAY_COLS}&${owner}&plan=eq.${plan}&order=position,created_at`,
      { headers }
    );
  // All of the plan's moves, not one day's: a move between days changes two.
  const listExercises = async (plan: number) => {
    const rows = await restRows<WorkoutExerciseRow & { workout_days?: unknown }>(
      `${rest}/workout_exercises?select=${WORKOUT_EXERCISE_COLS},workout_days!inner(plan)&${owner}&workout_days.plan=eq.${plan}&order=position,created_at`,
      { headers }
    );
    return rows.map(({ workout_days: _day, ...row }) => row);
  };
  const listSets = (exerciseId: string) =>
    restRows<WorkoutSetRow>(
      `${rest}/workout_sets?select=${WORKOUT_SET_COLS}&${owner}&${eq("exercise_id", exerciseId)}&order=performed_on.desc,position,created_at`,
      { headers }
    );

  const findDay = async (id: string) =>
    (
      await restRows<{ plan: 1 | 2 }>(
        `${rest}/workout_days?select=plan&${owner}&${eq("id", id)}`,
        { headers }
      )
    )[0];
  const findExercise = async (id: string) =>
    (
      await restRows<{ day_id: string; measure: "reps" | "time" }>(
        `${rest}/workout_exercises?select=day_id,measure&${owner}&${eq("id", id)}`,
        { headers }
      )
    )[0];

  // Writes the new positions of rows that are not already in place. Rows the
  // list doesn't name (added on another device) go after it, in their old order.
  const reorder = async (
    table: string,
    rows: { id: string; position: number }[],
    ids: string[]
  ) => {
    const rank = (id: string) => {
      const at = ids.indexOf(id);
      return at === -1 ? ids.length : at;
    };
    const ordered = [...rows].sort((a, b) => rank(a.id) - rank(b.id));
    await Promise.all(
      ordered.flatMap((row, position) =>
        row.position === position
          ? []
          : [
              restRows(`${rest}/${table}?${eq("id", row.id)}&${owner}&select=id`, {
                method: "PATCH",
                headers: writeHeaders,
                body: JSON.stringify({ position, updated_at: new Date().toISOString() }),
              }),
            ]
      )
    );
  };

  const method = request.method.toUpperCase();
  const planParam = url.searchParams.get("plan");

  try {
    if (method === "GET") {
      if (planParam !== "1" && planParam !== "2") return json({ error: "expected ?plan=1|2" }, 400);
      const days = await restRows<
        WorkoutDayRow & {
          workout_exercises: (WorkoutExerciseRow & { workout_sets: WorkoutSetRow[] })[];
        }
      >(
        `${rest}/workout_days?select=${WORKOUT_DAY_COLS},workout_exercises(${WORKOUT_EXERCISE_COLS},workout_sets(${WORKOUT_SET_COLS}))` +
          `&${owner}&plan=eq.${planParam}&order=position,created_at` +
          `&workout_exercises.order=position,created_at` +
          `&workout_exercises.workout_sets.order=performed_on.desc,position,created_at`,
        { headers }
      );
      return json(
        {
          days: days.map(({ workout_exercises, ...day }) => ({
            ...day,
            exercises: workout_exercises.map(({ workout_sets, ...exercise }) => ({
              ...exercise,
              sets: workout_sets,
            })),
          })),
        },
        200
      );
    }

    if (method === "PUT") {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return json({ error: "invalid json" }, 400);
      }
      if (typeof body !== "object" || body === null) return json({ error: "invalid json" }, 400);

      if (body.kind === "order") {
        const ids = body.ids;
        if (
          !Array.isArray(ids) ||
          ids.length > WORKOUT_LIMITS.orderIdsMax ||
          !ids.every((id): id is string => workoutId(id) !== null)
        ) {
          return json({ error: "expected ids: string[]" }, 400);
        }
        if (body.of === "day") {
          if (body.plan !== 1 && body.plan !== 2) return json({ error: "expected plan: 1 | 2" }, 400);
          await reorder("workout_days", await listDays(body.plan), ids);
          return json({ days: await listDays(body.plan) }, 200);
        }
        if (body.of === "exercise") {
          const dayId = workoutId(body.day_id);
          if (!dayId) return json({ error: "expected day_id: string (1-64 chars)" }, 400);
          const day = await findDay(dayId);
          if (!day) return json({ error: "day not found" }, 404);
          const inDay = (await listExercises(day.plan)).filter(row => row.day_id === dayId);
          await reorder("workout_exercises", inDay, ids);
          return json({ exercises: await listExercises(day.plan) }, 200);
        }
        return json({ error: "expected of: 'day' | 'exercise'" }, 400);
      }

      const id = workoutId(body.id);
      if (!id) return json({ error: "expected id: string (1-64 chars)" }, 400);
      const position = body.position;
      if (!intIn(position, 0, WORKOUT_LIMITS.positionMax)) {
        return json({ error: "expected position: integer >= 0" }, 400);
      }

      if (body.kind === "day") {
        const name = workoutName(body.name, WORKOUT_LIMITS.dayNameMax);
        if (!name) {
          return json({ error: `expected name: string (1-${WORKOUT_LIMITS.dayNameMax} chars)` }, 400);
        }
        const plan = body.plan;
        if (plan !== 1 && plan !== 2) return json({ error: "expected plan: 1 | 2" }, 400);
        const [existing, profile] = await Promise.all([
          findDay(id),
          restRows<Pick<PersonalPlanRow, "second_plan">>(
            `${rest}/personal_plan?select=second_plan&${owner}`,
            { headers }
          ),
        ]);
        if (existing && existing.plan !== plan) {
          return json({ error: "plan does not match the day" }, 400);
        }
        // Like weight entries: the client keeps such a write and sends it again
        // once the profile (or the just-added plan 2) is stored.
        if (profile.length === 0) return json({ error: "no profile" }, 409);
        if (plan === 2 && !profile[0].second_plan) return json({ error: "no second plan" }, 409);
        await upsert("workout_days", { id, plan, name, position });
        return json({ days: await listDays(plan) }, 200);
      }

      if (body.kind === "exercise") {
        const name = workoutName(body.name, WORKOUT_LIMITS.exerciseNameMax);
        if (!name) {
          return json(
            { error: `expected name: string (1-${WORKOUT_LIMITS.exerciseNameMax} chars)` },
            400
          );
        }
        const measure = body.measure;
        if (measure !== "reps" && measure !== "time") {
          return json({ error: "expected measure: 'reps' | 'time'" }, 400);
        }
        const dayId = workoutId(body.day_id);
        if (!dayId) return json({ error: "expected day_id: string (1-64 chars)" }, 400);
        const [day, existing] = await Promise.all([findDay(dayId), findExercise(id)]);
        if (!day) return json({ error: "day not found" }, 404);
        if (existing) {
          // Its stored sets are all of one measure.
          if (existing.measure !== measure) {
            return json({ error: "measure cannot be changed" }, 400);
          }
          if (existing.day_id !== dayId && (await findDay(existing.day_id))?.plan !== day.plan) {
            return json({ error: "cannot move to the other plan" }, 400);
          }
        }
        await upsert("workout_exercises", { id, day_id: dayId, name, measure, position });
        return json({ exercises: await listExercises(day.plan) }, 200);
      }

      if (body.kind === "set") {
        const exerciseId = workoutId(body.exercise_id);
        if (!exerciseId) return json({ error: "expected exercise_id: string (1-64 chars)" }, 400);
        const performedOn = parseMeasuredOn(body.performed_on, new Date());
        if (!performedOn) {
          return json({ error: "expected performed_on: YYYY-MM-DD, not in the future" }, 400);
        }
        const exercise = await findExercise(exerciseId);
        if (!exercise) return json({ error: "exercise not found" }, 404);

        const reps = body.reps ?? null;
        const weight = body.weight_kg ?? null;
        const duration = body.duration_sec ?? null;
        if (exercise.measure === "reps") {
          const [min, max] = WORKOUT_LIMITS.reps;
          if (!intIn(reps, min, max) || duration !== null) {
            return json({ error: `expected reps: integer ${min}-${max}, and no duration_sec` }, 400);
          }
          const [low, high] = WORKOUT_LIMITS.weightKg;
          if (
            weight !== null &&
            !(typeof weight === "number" && Number.isFinite(weight) && weight >= low && weight <= high)
          ) {
            return json({ error: `weight_kg must be a number between ${low} and ${high}, or null` }, 400);
          }
        } else {
          const [min, max] = WORKOUT_LIMITS.durationSec;
          if (!intIn(duration, min, max) || reps !== null || weight !== null) {
            return json(
              { error: `expected duration_sec: integer ${min}-${max}, and no reps or weight_kg` },
              400
            );
          }
        }
        await upsert("workout_sets", {
          id,
          exercise_id: exerciseId,
          performed_on: performedOn,
          position,
          reps,
          weight_kg: weight,
          duration_sec: duration,
        });
        return json({ exercise_id: exerciseId, sets: await listSets(exerciseId) }, 200);
      }

      return json({ error: "expected kind: 'day' | 'exercise' | 'set' | 'order'" }, 400);
    }

    if (method === "DELETE") {
      const kind = url.searchParams.get("kind");
      if (kind === null) {
        // Only plan 2's notebook can be emptied: it goes away with the plan.
        if (planParam !== "2") return json({ error: "expected ?kind=&id= or ?plan=2" }, 400);
        await restRows(`${rest}/workout_days?${owner}&plan=eq.2&select=id`, {
          method: "DELETE",
          headers: writeHeaders,
        });
        return json({ ok: true }, 200);
      }
      const id = workoutId(url.searchParams.get("id"));
      if (!id) return json({ error: "expected ?id=<id>" }, 400);
      const remove = (table: string) =>
        restRows(`${rest}/${table}?${eq("id", id)}&${owner}&select=id`, {
          method: "DELETE",
          headers: writeHeaders,
        });

      if (kind === "day") {
        const day = await findDay(id);
        if (!day) return json({ error: "not found" }, 404);
        await remove("workout_days");
        return json({ days: await listDays(day.plan) }, 200);
      }
      if (kind === "exercise") {
        const exercise = await findExercise(id);
        const day = exercise && (await findDay(exercise.day_id));
        if (!day) return json({ error: "not found" }, 404);
        await remove("workout_exercises");
        return json({ exercises: await listExercises(day.plan) }, 200);
      }
      if (kind === "set") {
        const [set] = await restRows<{ exercise_id: string }>(
          `${rest}/workout_sets?select=exercise_id&${owner}&${eq("id", id)}`,
          { headers }
        );
        if (!set) return json({ error: "not found" }, 404);
        await remove("workout_sets");
        return json({ exercise_id: set.exercise_id, sets: await listSets(set.exercise_id) }, 200);
      }
      return json({ error: "expected kind: 'day' | 'exercise' | 'set'" }, 400);
    }

    return json({ error: "method not allowed" }, 405);
  } catch (e) {
    if (e instanceof SupabaseError) return json({ error: e.message }, 502);
    return json({ error: `workouts request failed: ${e}` }, 500);
  }
}

function json(data: unknown, status: number) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
