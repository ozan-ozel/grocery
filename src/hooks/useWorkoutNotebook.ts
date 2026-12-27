import { useEffect, useState } from "react";
import type { PlanSlot } from "@/lib/mealPersonalization";
import { getWorkoutStore } from "@/lib/workoutStore";

// The plan's training notebook with this device's unsent writes applied; loads
// it on mount. Writes go through `store.enqueue`.
export function useWorkoutNotebook(userId: string, plan: PlanSlot) {
  const store = getWorkoutStore(userId, plan);
  const [, rerender] = useState(0);

  useEffect(() => {
    const unsubscribe = store.subscribe(() => rerender(n => n + 1));
    void store.load();
    return unsubscribe;
  }, [store]);

  return { ...store.getState(), store };
}
