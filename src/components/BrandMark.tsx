import { useCallback } from "preact/hooks";

// The app's logo: a handwritten lowercase g — red on pine-black in the light
// theme, blue on slate in Arduvaz. The images live in public/brand/ (and, red
// only, as the app icons in public/icons/); index.html repeats this markup for
// the splash painted before the script runs. Change them together.
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={`brand-mark ${className ?? ""}`} aria-hidden="true">
      <img className="brand-mark__light" src="/brand/mark-light.png" alt="" width="256" height="256" />
      <img className="brand-mark__dark" src="/brand/mark-dark.png" alt="" width="256" height="256" />
    </span>
  );
}

// When the splash's animations started, on the document timeline: read once from
// index.html's static splash, before the app renders over it.
const splashStart: number | null = (() => {
  const start = document.querySelector(".boot-splash")?.getAnimations()[0]?.startTime;
  return typeof start === "number" ? start : null;
})();

// Shown while the session is checked; index.html draws the same markup before
// the script loads. Android shows its own launch splash first, with the icon at
// a size and place that differ per phone, so this logo can never line up with
// that one. It therefore fades in after a moment on the same white instead of
// taking its place at once, which looked like a jump; a quick start is over
// before it appears.
export function BootSplash() {
  // App, then AppShell, each mount their own splash. Without this every copy
  // would start over (white, no logo); put it on the static splash's clock.
  const sync = useCallback((node: HTMLDivElement | null) => {
    if (!node || splashStart === null) return;
    for (const animation of node.getAnimations({ subtree: true })) animation.startTime = splashStart;
  }, []);
  return (
    <div ref={sync} className="boot-splash" role="status" aria-label="Yükleniyor">
      <div className="boot-splash__content">
        <BrandMark className="boot-splash__mark" />
        <span className="boot-splash__name">Market Listem</span>
        <span className="boot-splash__bar" />
      </div>
    </div>
  );
}
