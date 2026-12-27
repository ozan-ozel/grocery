import { useEffect, useState } from "react";
import { subscribeUpdate } from "@/lib/swUpdate";
import { ShoppingCart, Apple, UtensilsCrossed, User, Settings } from "lucide-react";

export type NavTab = "shopping" | "nutrition" | "meals" | "personal" | "settings";

type Props = {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
};

export function BottomNavigation({ activeTab, onTabChange }: Props) {
  const tabs: Array<{ id: NavTab; label: string; icon: typeof ShoppingCart }> =
    [
      { id: "shopping", label: "Alışveriş", icon: ShoppingCart },
      { id: "nutrition", label: "Besin Değerleri", icon: Apple },
      { id: "meals", label: "Yemek Planı", icon: UtensilsCrossed },
      { id: "personal", label: "Kişisel Plan", icon: User },
      { id: "settings", label: "Ayarlar", icon: Settings },
    ];
  // The tab the pill shows. It moves on the press itself, before the page
  // change starts: the page transition renders the new page synchronously,
  // which used to hold the pill still until that render finished. It falls
  // back to activeTab when the change lands, or when it never does (the
  // unsaved-changes guard keeps the user on the page).
  const [pressed, setPressed] = useState<NavTab | null>(null);
  // A deploy's new version is waiting (src/lib/swUpdate.ts): a dot on Ayarlar,
  // where "Güncellemeleri denetle" lives.
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => subscribeUpdate(setUpdateReady), []);
  useEffect(() => setPressed(null), [activeTab]);
  useEffect(() => {
    if (!pressed) return;
    const timer = window.setTimeout(() => setPressed(null), 1200);
    return () => window.clearTimeout(timer);
  }, [pressed]);
  const shownTab = pressed ?? activeTab;
  const activeIndex = Math.max(0, tabs.findIndex(t => t.id === shownTab));

  function press(id: NavTab) {
    if (id === activeTab) {
      onTabChange(id);
      return;
    }
    setPressed(id);
    // Two frames: the pill's new position is painted (and its slide under
    // way) before the page change takes the main thread.
    requestAnimationFrame(() => requestAnimationFrame(() => onTabChange(id)));
  }

  return (
    <>
      {/* Bottom Navigation Bar. Its own view-transition-name keeps it out of
          the page transition (index.css), so it stays put while the page
          changes and only the pill below moves. */}
      <nav className="fixed bottom-0 left-0 right-0 border-t border-border bg-card shadow-lg [view-transition-name:bottom-nav]">
        <div className="relative grid grid-cols-5 gap-1 px-2 py-2">
          {/* One pill for the whole bar that slides to the active tab, rather
              than each tab switching its own background on and off. Width is
              one column of the grid: (100% − 2×px-2 − 4×gap-1) / 5; each step
              is a column plus a gap. */}
          <span
            aria-hidden="true"
            data-active="true"
            className="sp-trigger pointer-events-none absolute top-2 bottom-2 left-2 w-[calc((100%-2rem)/5)] rounded-lg bg-signal/10 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(calc(${activeIndex} * (100% + 0.25rem)))` }}
          />
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => press(id)}
              className={`relative flex flex-col items-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition-colors ${
                shownTab === id
                  ? "text-signal"
                  : "text-muted-foreground hover:text-foreground active:text-foreground"
              }`}
              aria-label={id === "settings" && updateReady ? `${label}, yeni sürüm hazır` : label}
              aria-current={activeTab === id ? "page" : undefined}>
              <span className="relative">
                <Icon className="size-5" />
                {id === "settings" && updateReady && (
                  // A plain dot, the platform convention for "something new
                  // here": an arrow or globe at this size would not read. The
                  // card-coloured ring keeps it apart from the icon's strokes.
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-signal ring-2 ring-card"
                  />
                )}
              </span>
              <span className="text-[10px] leading-none">{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Spacer for fixed navbar */}
      <div className="h-20 sm:h-16" />
    </>
  );
}
