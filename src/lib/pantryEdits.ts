// The user's corrections to the Evdekiler guess, per tenant, valid for one day.
import { PANTRY_EDITS_KEY } from "./bootCache";

export type PantryEdits = { added: string[]; removed: string[] };

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

export function loadPantryEdits(tenantId: string, today: string): PantryEdits {
  try {
    const raw = localStorage.getItem(`${PANTRY_EDITS_KEY}:${tenantId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown> | null;
      if (parsed && parsed.date === today) {
        const { added, removed } = parsed;
        if (isStringArray(added) && isStringArray(removed)) return { added, removed };
      }
    }
  } catch {
    // Blocked storage or malformed JSON — fall through to no edits.
  }
  return { added: [], removed: [] };
}

export function savePantryEdits(tenantId: string, today: string, edits: PantryEdits): void {
  try {
    localStorage.setItem(
      `${PANTRY_EDITS_KEY}:${tenantId}`,
      JSON.stringify({ date: today, ...edits })
    );
  } catch {
    // Best-effort.
  }
}
