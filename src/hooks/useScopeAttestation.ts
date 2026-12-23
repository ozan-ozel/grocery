import { useEffect, useState } from "react";
import { loadScope, markScopeUnsent, SCOPE_CHANGE_EVENT, storeScope } from "@/lib/scopeAttestation";
import { requestPlanSave } from "@/hooks/useMealPersonalization";

// DEC-012 MVP-1 PROVISIONAL (owner decision 2026-10-28): the user confirms
// whether they belong to a population outside the app's safe automated
// scope (under 18, pregnant, breastfeeding, in eating-disorder treatment).
// When they do, no calorie/macro targets are shown anywhere; lists, meals and
// recipes keep working. REVISIT AFTER QA-1.
//
// Kept in this browser (answers at once, offline too) and on the account
// (personal_plan.out_of_scope, saved with the profile): see
// src/lib/scopeAttestation.ts. Before a profile exists there is no row to hold
// it, so it reaches the account with the first profile save.
export function useScopeAttestation(userId: string | null) {
  const [outOfScope, setOutOfScopeState] = useState<boolean>(() => loadScope(userId));

  // Several components read this at once (Kişisel Plan, Yemek Planı); the
  // event keeps every instance in step when one of them, or the server copy,
  // changes it.
  useEffect(() => {
    setOutOfScopeState(loadScope(userId));
    const sync = () => setOutOfScopeState(loadScope(userId));
    window.addEventListener(SCOPE_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SCOPE_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [userId]);

  function setOutOfScope(value: boolean) {
    setOutOfScopeState(value);
    storeScope(userId, value);
    if (userId) {
      markScopeUnsent(userId);
      requestPlanSave(userId);
    }
  }

  return { outOfScope, setOutOfScope };
}
