import { useEffect, useRef } from "react";

// Lets the phone's back button close an in-page state (Kişisel Plan's edit
// mode) instead of leaving the app. `push()` adds a same-URL history entry
// while the state is open; pressing back pops it and calls `onBack`. Closing
// the state any other way calls `drop()`, which removes the entry again;
// `then` runs once the browser has moved back, so a section change that
// rewrites the URL (writeSectionToUrl's replaceState) lands on the right
// entry instead of the one about to be popped.
export function useHistoryEntry(onBack: () => void) {
  const owns = useRef(false);
  const ignorePops = useRef(0);
  const afterDrop = useRef<(() => void) | null>(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    function onPop() {
      if (ignorePops.current > 0) {
        ignorePops.current--;
        const then = afterDrop.current;
        afterDrop.current = null;
        then?.();
        return;
      }
      if (owns.current) {
        owns.current = false;
        onBackRef.current();
      }
    }
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (owns.current) {
        owns.current = false;
        window.history.back();
      }
    };
  }, []);

  function push() {
    if (owns.current) return;
    window.history.pushState({ inPageEntry: true }, "");
    owns.current = true;
  }

  function drop(then?: () => void) {
    if (!owns.current) {
      then?.();
      return;
    }
    owns.current = false;
    ignorePops.current++;
    afterDrop.current = then ?? null;
    window.history.back();
  }

  return { push, drop };
}
