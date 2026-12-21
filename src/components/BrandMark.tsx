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

// Shown while the session is checked. index.html draws the same markup before
// the script loads, so the hand-over to this component doesn't flicker.
export function BootSplash() {
  return (
    <div className="boot-splash" role="status" aria-label="Yükleniyor">
      <BrandMark className="boot-splash__mark" />
      <span className="boot-splash__name">Market Listem</span>
      <span className="boot-splash__bar" />
    </div>
  );
}
