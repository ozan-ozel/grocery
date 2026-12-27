export type NavDirection = "forward" | "back";

const SHIFT = "1.25rem";

// Plays after a bottom-nav section change, once the new page is in the DOM: it
// fades in with a small shift from the side its tab lies on.
//
// Not a View Transition: that holds every frame while the new page renders, so
// on a phone the nav's sliding pill froze halfway and then jumped. Here the
// pill's own transition runs on the compositor and keeps going meanwhile.
export function playPageEnter(page: HTMLElement | null, direction: NavDirection) {
  if (!page?.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  page.animate(
    [
      { opacity: 0, transform: `translateX(${direction === "forward" ? SHIFT : `-${SHIFT}`})` },
      { opacity: 1, transform: "none" },
    ],
    { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}
