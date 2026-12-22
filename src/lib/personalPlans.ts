import type {
  PersonalPlans,
  PersonalProfile,
  PlanBody,
  PlanSlot,
} from "./mealPersonalization";

// Pure helpers for the two-plan model. No React, no I/O. Every function returns
// new objects and never mutates its input.

export const MAX_PLANS = 2;
export const PLAN_NAME_MAX = 40;

function bodyOf(profile: PersonalProfile): PlanBody {
  const { foodExclusions: _f, allergenExclusions: _a, ...body } = profile;
  void _f;
  void _a;
  return body;
}

export function plansFromProfile(profile: PersonalProfile): PersonalPlans {
  return {
    primary: bodyOf(profile),
    second: null,
    active: 1,
    foodExclusions: profile.foodExclusions,
    allergenExclusions: profile.allergenExclusions,
  };
}

export function activeProfile(plans: PersonalPlans): PersonalProfile {
  const body = plans.active === 2 && plans.second ? plans.second : plans.primary;
  return {
    ...body,
    foodExclusions: plans.foodExclusions,
    allergenExclusions: plans.allergenExclusions,
  };
}

export function applyProfile(plans: PersonalPlans, next: PersonalProfile): PersonalPlans {
  const body = bodyOf(next);
  const base = {
    ...plans,
    foodExclusions: next.foodExclusions,
    allergenExclusions: next.allergenExclusions,
  };
  if (plans.active === 2 && plans.second) return { ...base, second: body };
  return { ...base, primary: body };
}

export function addSecondPlan(plans: PersonalPlans, name: string): PersonalPlans {
  if (plans.second) return plans;
  const source = plans.active === 2 && plans.second ? plans.second : plans.primary;
  return { ...plans, second: { ...source, name }, active: 2 };
}

export function removeSecondPlan(plans: PersonalPlans): PersonalPlans {
  if (!plans.second) return plans;
  return { ...plans, second: null, active: 1 };
}

export function switchPlan(plans: PersonalPlans, slot: PlanSlot): PersonalPlans {
  if (slot === 2 && !plans.second) return plans;
  if (plans.active === slot) return plans;
  return { ...plans, active: slot };
}

function cleanName(name: string, fallback: string): string {
  const trimmed = name.trim().slice(0, PLAN_NAME_MAX).trim();
  return trimmed || fallback;
}

export function planName(plans: PersonalPlans, slot: PlanSlot): string {
  const body = slot === 2 ? plans.second : plans.primary;
  return cleanName(body?.name ?? "", `Plan ${slot}`);
}

export function normalizePlans(plans: PersonalPlans): PersonalPlans {
  const primary = { ...plans.primary, name: cleanName(plans.primary.name, "Plan 1") };
  const second = plans.second
    ? { ...plans.second, name: cleanName(plans.second.name, "Plan 2") }
    : null;
  return { ...plans, primary, second, active: second ? plans.active : 1 };
}
