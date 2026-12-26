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
  const activeIndex = Math.max(0, tabs.findIndex(t => t.id === activeTab));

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
              onClick={() => onTabChange(id)}
              className={`relative flex flex-col items-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition-colors ${
                activeTab === id
                  ? "text-signal"
                  : "text-muted-foreground hover:text-foreground active:text-foreground"
              }`}
              aria-label={label}
              aria-current={activeTab === id ? "page" : undefined}>
              <Icon className="size-5" />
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
