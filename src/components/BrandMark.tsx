import { useCallback } from "preact/hooks";

// The app's logo: a handwritten lowercase g — red on pine-black in the light
// theme, blue on slate in Arduvaz. The images live in public/brand/ (and, red
// only, as the app icons in public/icons/); index.html repeats this markup for
// none of it is in the boot splash (see BootSplash). Change them together.
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={`brand-mark ${className ?? ""}`} aria-hidden="true">
      <img className="brand-mark__light" src="/brand/mark-light.png" alt="" width="256" height="256" />
      <img className="brand-mark__dark" src="/brand/mark-dark.png" alt="" width="256" height="256" />
    </span>
  );
}

// When the dark theme's white-to-dark fade (boot-splash-dusk in index.css)
// started, on the document timeline: read once from index.html's static
// splash, before the app renders over it. null in the light theme.
function isDusk(animation: Animation) {
  return (animation as CSSAnimation).animationName === "boot-splash-dusk";
}
const duskStart: number | null = (() => {
  const start = document.querySelector(".boot-splash")?.getAnimations().find(isDusk)?.startTime;
  return typeof start === "number" ? start : null;
})();

// Shown while the session is checked. index.html draws the same markup before
// the script loads, so the hand-over to this component doesn't flicker. No
// logo on purpose: Android's own launch splash already shows the icon, at a
// size and position that differ per phone, so a second logo here could never
// line up with it and visibly jumped. Blank, the hand-over is a plain fade to
// the page.
export function BootSplash() {
  // A splash rendered later (App, then AppShell, each mount their own) would
  // start the fade over from white; put it on the static splash's clock.
  const sync = useCallback((node: HTMLDivElement | null) => {
    if (!node || duskStart === null) return;
    const fade = node.getAnimations().find(isDusk);
    if (fade) fade.startTime = duskStart;
  }, []);
  return (
    <div ref={sync} className="boot-splash" role="status" aria-label="Yükleniyor">
      <span className="boot-splash__bar" />
    </div>
  );
}
