import { useEffect, useRef, useState } from "react";

// Dismissing an overlay (modal, dialog) plays its exit animation before the
// caller unmounts it: `exit(fn)` marks it closing, then runs fn after `ms`.
// A second exit while one is pending is ignored.
export function useExitTransition(ms = 160) {
  const [closing, setClosing] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function exit(fn: () => void) {
    if (timer.current !== undefined) return;
    setClosing(true);
    timer.current = window.setTimeout(fn, ms);
  }

  return { closing, exit };
}

// Shared classes: the backdrop fades, the card fades and settles from a hair
// smaller — in on mount (`starting:`), out while closing.
export const OVERLAY_BACKDROP_MOTION = "transition-opacity duration-150 starting:opacity-0";
export const OVERLAY_CARD_MOTION =
  "transition-[opacity,scale] duration-150 ease-out starting:scale-95 starting:opacity-0";
export function overlayClosing(closing: boolean) {
  return closing ? "pointer-events-none opacity-0 scale-95" : "";
}
