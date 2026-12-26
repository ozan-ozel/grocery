import { useEffect, useSyncExternalStore } from "react";
import {
  calculateTargets,
  type PersonalGoal,
  type PersonalPlans,
  type PersonalProfile,
  type PlanBody,
  type PlanSlot,
  type EquationSex,
  type ActivityLevel,
} from "@/lib/mealPersonalization";
import { migrateLegacyExclusions } from "@/lib/foodExclusions";
import { fetchPersonalPlan, savePersonalPlan } from "@/lib/personalPlan";
import { PERSONAL_PLAN_KEY_V1, PERSONAL_PLAN_KEY_V2 } from "@/lib/bootCache";
import { hasUnsentScope, loadScope, markScopeSent, storeScope } from "@/lib/scopeAttestation";
import {
  activeProfile,
  addSecondPlan as addSecondPlanTo,
  applyProfile,
  normalizePlans,
  planName,
  plansFromProfile,
  removeSecondPlan as removeSecondPlanFrom,
  switchPlan as switchPlanTo,
} from "@/lib/personalPlans";

const STORAGE_PREFIX = PERSONAL_PLAN_KEY_V1;
const STORAGE_PREFIX_V2 = PERSONAL_PLAN_KEY_V2;

export const DEFAULT_PROFILE: PersonalProfile = {
  name: "Benim profilim",
  equationSex: "female",
  ageYears: 30,
  heightCm: 170,
  weightKg: 70,
  activity: "moderate",
  goal: "maintain",
  foodExclusions: [],
  // Brand new field — no legacy predecessor, so no cache migration is
  // needed the way foodExclusions has one below: an old cached profile
  // simply lacks the key, and the `...DEFAULT_PROFILE, ...rest` spread in
  // migrateCachedProfile already fills it in as [] in that case.
  allergenExclusions: [],
};

// The untouched fallback. Identity (not deep equality) separates it from every
// real plan set — device cache, server copy or an edit are all fresh objects.
const DEFAULT_PLANS: PersonalPlans = plansFromProfile(DEFAULT_PROFILE);

// Not synced yet (session not ready) falls back to a bare device-local key,
// same as before this landed.
function storageKey(userId: string | null): string {
  return userId ? `${STORAGE_PREFIX}:${userId}` : STORAGE_PREFIX;
}

function storageKeyV2(userId: string): string {
  return `${STORAGE_PREFIX_V2}:${userId}`;
}

// A cache written before Phase 9 §20 Milestone 1 carries the old bare
// `excludedFoodIds: string[]` instead of `foodExclusions`. Migrated the same
// way the DB migration does — every id becomes reason "unclassified"
// (hard-tier, same behavior as before), never silently downgraded to
// "preference" (§20.11 invariant 10), applied here so a returning user's
// local cache doesn't momentarily look like it has zero exclusions.
type LegacyCachedProfile = Partial<PersonalProfile> & {
  excludedFoodIds?: string[];
};

function migrateCachedProfile(cached: LegacyCachedProfile): PersonalProfile {
  const { excludedFoodIds, foodExclusions, ...rest } = cached;
  return {
    ...DEFAULT_PROFILE,
    ...rest,
    foodExclusions:
      foodExclusions ??
      (excludedFoodIds ? migrateLegacyExclusions(excludedFoodIds) : []),
  };
}

function bodyWithDefaults(body: Partial<PlanBody> | null | undefined): PlanBody {
  const { name, equationSex, ageYears, heightCm, weightKg, activity, goal } =
    DEFAULT_PROFILE;
  return {
    name,
    equationSex,
    ageYears,
    heightCm,
    weightKg,
    activity,
    goal,
    ...body,
  };
}

function loadPlans(userId: string | null): PersonalPlans {
  try {
    if (userId) {
      const raw2 = localStorage.getItem(storageKeyV2(userId));
      if (raw2) {
        const c = JSON.parse(raw2) as Partial<PersonalPlans>;
        const second = c.second ? bodyWithDefaults(c.second) : null;
        return {
          primary: bodyWithDefaults(c.primary),
          second,
          active: second && c.active === 2 ? 2 : 1,
          foodExclusions: c.foodExclusions ?? [],
          allergenExclusions: c.allergenExclusions ?? [],
        };
      }
    }
    const raw = localStorage.getItem(storageKey(userId));
    return raw
      ? plansFromProfile(migrateCachedProfile(JSON.parse(raw) as LegacyCachedProfile))
      : DEFAULT_PLANS;
  } catch {
    return DEFAULT_PLANS;
  }
}

// Distinguishes "the user has a profile" from "we fell back to DEFAULT_PROFILE".
// calculateTargets(DEFAULT_PROFILE) returns perfectly valid targets, so callers
// that need to know whether those targets describe a real person (the Meal
// Plan's setup prompt) can't infer it from `targets` alone.
function hasSavedProfileLocally(userId: string | null): boolean {
  try {
    return (
      localStorage.getItem(storageKey(userId)) !== null ||
      (userId !== null && localStorage.getItem(storageKeyV2(userId)) !== null)
    );
  } catch {
    return false;
  }
}

function savePlansCache(userId: string | null, plans: PersonalPlans) {
  try {
    if (userId) {
      localStorage.setItem(storageKeyV2(userId), JSON.stringify(plans));
    }
    // v1 keeps what the server's top-level columns mean: the PRIMARY body plus
    // the shared exclusions, so an older bundle never pushes plan 2's body
    // over plan 1.
    const v1: PersonalProfile = {
      ...plans.primary,
      foodExclusions: plans.foodExclusions,
      allergenExclusions: plans.allergenExclusions,
    };
    localStorage.setItem(storageKey(userId), JSON.stringify(v1));
  } catch {
    // Best effort: the calculation remains available for this session.
  }
}

const SAVE_DEBOUNCE_MS = 600;

// ---------------------------------------------------------------------------
// One shared store per user. PersonalPlanView, MealPlanView, useRemainingToday
// and App's onboarding each mount their own useMealPersonalization; keeping the
// state here (not in the component) means a switch in Kişisel Plan reaches all
// of them at once and there is exactly one debounce timer per user.
// ---------------------------------------------------------------------------

type Entry = {
  plans: PersonalPlans;
  hasSaved: boolean;
  // Whether the server has been asked about a profile yet. Starts false
  // whenever there's a userId to check (there's nothing to wait on
  // otherwise), and flips true once fetchPersonalPlan() settles — success or
  // failure both count as "checked". Callers that must not treat "no local
  // cache yet" as "confirmed no profile" (the onboarding wizard's render gate)
  // key off this instead of hasSaved.
  remoteChecked: boolean;
  // The server's copy (or its confirmed absence) was loaded this session.
  remoteLoaded: boolean;
  // The user added/removed/switched a plan this session.
  structureTouched: boolean;
  // A failed persist must not be silently console-only (Phase 9 §20.11
  // invariant 9). Cleared on the next successful save or any further edit.
  saveError: boolean;
};

const entries = new Map<string | null, Entry>();
const listeners = new Set<() => void>();
const saveTimers = new Map<string | null, number>();
const fetchState = new Map<string, "pending" | "done">();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getEntry(userId: string | null): Entry {
  let entry = entries.get(userId);
  if (!entry) {
    entry = {
      plans: loadPlans(userId),
      hasSaved: hasSavedProfileLocally(userId),
      remoteChecked: !userId,
      remoteLoaded: false,
      structureTouched: false,
      saveError: false,
    };
    entries.set(userId, entry);
  }
  return entry;
}

// Every change replaces the entry immutably (getSnapshot must return a stable
// object between changes, or the hook loops).
function setEntry(userId: string | null, patch: Partial<Entry>) {
  entries.set(userId, { ...getEntry(userId), ...patch });
  for (const listener of [...listeners]) listener();
}

function persist(userId: string | null) {
  const entry = getEntry(userId);
  // Never write or save the untouched default (see DEFAULT_PLANS).
  if (entry.plans === DEFAULT_PLANS) return false;
  savePlansCache(userId, entry.plans);
  return true;
}

function runSave(userId: string) {
  const entry = getEntry(userId);
  if (entry.plans === DEFAULT_PLANS) return;
  const includeStructure = entry.remoteLoaded || entry.structureTouched;
  // The scope answer goes only once this device knows the account's copy, or
  // when it was changed here: a save before the fetch must not turn another
  // device's "out" back into "in" (that would show targets it opted out of).
  const scopeUnsent = hasUnsentScope(userId);
  const outOfScope = entry.remoteLoaded || scopeUnsent ? loadScope(userId) : undefined;
  savePersonalPlan(normalizePlans(entry.plans), includeStructure, outOfScope).then(ok => {
    if (ok) {
      if (outOfScope !== undefined && loadScope(userId) === outOfScope) markScopeSent(userId);
      setEntry(userId, { hasSaved: true, saveError: false });
    } else {
      console.warn("[personalPlan] profile saved locally but failed to persist");
      setEntry(userId, { saveError: true });
    }
  });
}

function scheduleSave(userId: string | null) {
  if (!userId) return;
  window.clearTimeout(saveTimers.get(userId));
  saveTimers.set(
    userId,
    window.setTimeout(() => {
      saveTimers.delete(userId);
      runSave(userId);
    }, SAVE_DEBOUNCE_MS),
  );
}

// The only way plans change from the user's side. Reads the CURRENT entry at
// call time (onboarding calls update() six times in a row).
function mutate(
  userId: string | null,
  fn: (current: PersonalPlans) => PersonalPlans,
  structure = false,
) {
  const entry = getEntry(userId);
  const next = fn(entry.plans);
  if (next === entry.plans) return;
  entries.set(userId, {
    ...entry,
    plans: next,
    hasSaved: true,
    saveError: false,
    structureTouched: entry.structureTouched || structure,
  });
  persist(userId);
  for (const listener of [...listeners]) listener();
  scheduleSave(userId);
}

// Once per user per page session (a failed fetch may be retried by the next
// mount). Applying the server copy never schedules a save.
function startRemoteFetch(userId: string) {
  if (fetchState.has(userId)) return;
  fetchState.set(userId, "pending");
  fetchPersonalPlan(userId).then(server => {
    if (server === undefined) {
      fetchState.delete(userId);
      setEntry(userId, { remoteChecked: true });
      return;
    }
    fetchState.set(userId, "done");
    if (server === null) {
      setEntry(userId, { remoteChecked: true, remoteLoaded: true });
      if (hasUnsentScope(userId)) scheduleSave(userId);
      return;
    }
    setEntry(userId, {
      plans: server.plans,
      hasSaved: true,
      remoteChecked: true,
      remoteLoaded: true,
    });
    persist(userId);
    // Scope (DEC-012): an answer changed on this page wins and is sent; else
    // the account's answer is adopted; else an "out" kept only in this browser
    // (from before the account copy existed) is sent up.
    if (hasUnsentScope(userId)) scheduleSave(userId);
    else if (server.outOfScope !== null) {
      if (server.outOfScope !== loadScope(userId)) storeScope(userId, server.outOfScope);
    } else if (loadScope(userId)) scheduleSave(userId);
  });
}

// A change outside the plans themselves (the scope answer) that should reach
// the server with the profile. No saved profile yet = no row to hold it; the
// first profile save carries it.
export function requestPlanSave(userId: string) {
  if (getEntry(userId).plans === DEFAULT_PLANS) return;
  scheduleSave(userId);
}

// Keeps `profile` stable between renders (MealPlanView uses it in effect
// dependencies); the untouched default keeps DEFAULT_PROFILE's identity.
const profileMemo = new WeakMap<PersonalPlans, PersonalProfile>([
  [DEFAULT_PLANS, DEFAULT_PROFILE],
]);

function profileOf(plans: PersonalPlans): PersonalProfile {
  let profile = profileMemo.get(plans);
  if (!profile) {
    profile = activeProfile(plans);
    profileMemo.set(plans, profile);
  }
  return profile;
}

// Up to two named plans per logged-in user (supabase/08-personal-plan.sql /
// 09-personal-plan-user-scoped.sql / 30-personal-plan-second-plan.sql) — a
// personal profile is inherently per-person, not per-household, since a
// household can have multiple invited members (see
// docs/architecture.md#personal-meal-planning). `profile` is the ACTIVE plan's
// fields plus the exclusions both plans share. The local cache paints
// instantly on load, then a background fetch merges in the server copy (server
// wins); without a signed-in user yet this stays device-local, one plan only.
export function useMealPersonalization(userId: string | null) {
  const entry = useSyncExternalStore(subscribe, () => getEntry(userId));

  useEffect(() => {
    if (userId) startRemoteFetch(userId);
  }, [userId]);

  const { plans } = entry;
  const profile = profileOf(plans);

  // Re-runs the same save the debounce would fire — exposed so a "tekrar dene"
  // button can retry immediately instead of waiting for the next edit.
  function retrySave() {
    if (!userId) return;
    window.clearTimeout(saveTimers.get(userId));
    saveTimers.delete(userId);
    runSave(userId);
  }

  function update<K extends keyof PersonalProfile>(
    key: K,
    value:
      | PersonalProfile[K]
      | ((current: PersonalProfile[K]) => PersonalProfile[K]),
  ) {
    mutate(userId, current => {
      const currentProfile = profileOf(current);
      const next =
        typeof value === "function"
          ? (value as (current: PersonalProfile[K]) => PersonalProfile[K])(
              currentProfile[key],
            )
          : value;
      return applyProfile(current, { ...currentProfile, [key]: next });
    });
  }

  // Kişisel Plan's edit mode keeps a draft and saves it here in one go: the
  // active plan's own fields, leaving the shared exclusions as they are now.
  function savePlanBody(body: PlanBody) {
    mutate(userId, current =>
      applyProfile(current, { ...profileOf(current), ...body }),
    );
  }

  // A weight log write returns the plan's new weight and waist. The server has
  // already stored them, so this updates the store and the device cache only and
  // schedules no profile save.
  function applyPlanMeasurement(slot: PlanSlot, weightKg: number, waistCm: number | null) {
    const current = getEntry(userId).plans;
    // Without this account's plans on the device there is no body to update, and
    // caching the default one would pass it off as the user's.
    if (current === DEFAULT_PLANS) return;
    const body = slot === 2 ? current.second : current.primary;
    if (!body) return;
    const next = { ...body, weightKg, ...(waistCm === null ? {} : { waistCm }) };
    setEntry(userId, {
      plans: slot === 2 ? { ...current, second: next } : { ...current, primary: next },
    });
    persist(userId);
  }

  function switchPlan(slot: PlanSlot) {
    mutate(userId, current => switchPlanTo(current, slot), true);
  }

  function addSecondPlan() {
    // Signed out: one plan only, no server.
    if (!userId) return;
    mutate(userId, current => addSecondPlanTo(current, "Plan 2"), true);
  }

  function removeSecondPlan() {
    mutate(userId, current => removeSecondPlanFrom(current), true);
  }

  function renamePlan(slot: PlanSlot, name: string) {
    mutate(userId, current => {
      if (slot === 2) {
        if (!current.second) return current;
        return { ...current, second: { ...current.second, name } };
      }
      return { ...current, primary: { ...current.primary, name } };
    });
  }

  return {
    profile,
    hasSavedProfile: entry.hasSaved,
    remoteChecked: entry.remoteChecked,
    saveError: entry.saveError,
    retrySave,
    targets: calculateTargets(profile),
    update,
    setEquationSex: (value: EquationSex) => update("equationSex", value),
    // Onboarding's answer is a dropdown level, so it also leaves "Sporlarımı gir".
    setActivity: (value: ActivityLevel) => {
      update("activity", value);
      update("activityDetail", null);
    },
    setGoal: (value: PersonalGoal) => update("goal", value),
    plans,
    activePlan: plans.second ? plans.active : (1 as PlanSlot),
    planNames: [planName(plans, 1), plans.second ? planName(plans, 2) : null] as [
      string,
      string | null,
    ],
    savePlanBody,
    applyPlanMeasurement,
    switchPlan,
    addSecondPlan,
    removeSecondPlan,
    renamePlan,
  };
}
