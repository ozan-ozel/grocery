import { flushSync } from "react-dom";

// Runs a bottom-nav section change inside a View Transition, so the old page
// fades and shifts out while the new one comes in from the side it lies on
// (the CSS is the `page` group in index.css; the direction is read from
// `data-nav-dir` on <html>). Where the API is missing (older Safari) or the
// user asked for reduced motion, the change simply happens at once, as before.
type ViewTransitionDoc = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

export function runPageTransition(direction: "forward" | "back", update: () => void) {
  const doc = document as ViewTransitionDoc;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduced) {
    update();
    return;
  }
  const root = document.documentElement;
  root.dataset.navDir = direction;
  // flushSync: the new page must be in the DOM before the browser takes its
  // "after" snapshot, which happens as soon as this callback returns.
  const transition = doc.startViewTransition(() => flushSync(update));
  transition.finished
    .finally(() => {
      if (root.dataset.navDir === direction) delete root.dataset.navDir;
    })
    .catch(() => {
      // A skipped transition (e.g. a second tap mid-animation) still applied
      // the update; nothing to recover.
    });
}
