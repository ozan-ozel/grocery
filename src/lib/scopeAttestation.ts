// DEC-012 self-attestation storage (see src/hooks/useScopeAttestation.ts).
// The browser copy answers at once; the account copy lives in
// personal_plan.out_of_scope and travels with the profile's own save
// (src/hooks/useMealPersonalization.ts), so another device picks it up.
const STORAGE_PREFIX = "grocery.scopeAttestation.v1";
export const SCOPE_CHANGE_EVENT = "grocery:scope-attestation";

function storageKey(userId: string | null): string {
  return userId ? `${STORAGE_PREFIX}:${userId}` : STORAGE_PREFIX;
}

export function loadScope(userId: string | null): boolean {
  try {
    return localStorage.getItem(storageKey(userId)) === "out";
  } catch {
    return false;
  }
}

export function storeScope(userId: string | null, outOfScope: boolean) {
  try {
    if (outOfScope) localStorage.setItem(storageKey(userId), "out");
    else localStorage.removeItem(storageKey(userId));
  } catch {
    // Blocked storage: the choice still applies for this page view.
  }
  window.dispatchEvent(new Event(SCOPE_CHANGE_EVENT));
}

// Users who changed the answer on this page and whose save has not landed yet:
// the server copy fetched meanwhile is older and must not overwrite it.
const unsent = new Set<string>();

export function markScopeUnsent(userId: string) {
  unsent.add(userId);
}

export function markScopeSent(userId: string) {
  unsent.delete(userId);
}

export function hasUnsentScope(userId: string): boolean {
  return unsent.has(userId);
}
