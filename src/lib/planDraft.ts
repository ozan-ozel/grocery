import { PERSONAL_PLAN_DRAFT_KEY } from "@/lib/bootCache";
import type { PlanBody, PlanSlot } from "@/lib/mealPersonalization";

// Kişisel Plan's unsaved edit, per user. A phone can close the app without any
// prompt, so the open edit is written here as it changes and offered back on
// the next visit. Cleared on save, discard and sign-out (clearBootCaches).
export type StoredPlanDraft = {
  plan: PlanSlot;
  body: Partial<PlanBody>;
  scope: boolean;
};

function keyFor(userId: string) {
  return `${PERSONAL_PLAN_DRAFT_KEY}:${userId}`;
}

export function readPlanDraft(userId: string | null): StoredPlanDraft | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const { plan, body, scope } = parsed as Record<string, unknown>;
    if ((plan !== 1 && plan !== 2) || typeof scope !== "boolean") return null;
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    return { plan, body: body as Partial<PlanBody>, scope };
  } catch {
    return null;
  }
}

export function writePlanDraft(userId: string | null, draft: StoredPlanDraft) {
  if (!userId) return;
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(draft));
  } catch {
    // Best-effort: storage full or blocked.
  }
}

export function clearPlanDraft(userId: string | null) {
  if (!userId) return;
  try {
    localStorage.removeItem(keyFor(userId));
  } catch {
    // Best-effort.
  }
}
