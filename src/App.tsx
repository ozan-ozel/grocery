import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { playPageEnter, type NavDirection } from "@/lib/pageTransition";
import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { AppHeader } from "@/components/AppHeader";
import { AppShoppingTabs } from "@/components/AppShoppingTabs";
import { UndoToast } from "@/components/UndoToast";
import { LoginGate } from "@/components/LoginGate";
import { BootSplash } from "@/components/BrandMark";
import { LoadingBlock } from "@/components/LoadingBlock";
import { WeightLogSkeleton } from "@/components/WeightLogSkeleton";
import { WorkoutNotebookSkeleton } from "@/components/WorkoutNotebookSkeleton";
import { MealPlanSkeleton } from "@/components/MealPlanSkeleton";
import { BottomNavigation, type NavTab } from "@/components/BottomNavigation";
import { buildCatalog, readNutritionScopeFromUrl } from "@/lib/store";
import { createListActions } from "@/lib/listActions";
import { useUiPrefs, type Tab, type Section } from "@/hooks/useUiPrefs";
import { guardedLeave } from "@/lib/leaveGuard";
import { startWorkoutSync } from "@/lib/workoutStore";
import { useTenants } from "@/hooks/useTenants";
import { useListSync } from "@/hooks/useListSync";
import { useRollover } from "@/hooks/useRollover";
import { useUndo } from "@/hooks/useUndo";
import { useCategoryOverlay } from "@/hooks/useCategoryOverlay";
import { useItemCategories } from "@/hooks/useItemCategories";
import { useSelection } from "@/hooks/useSelection";
import { useAuth } from "@/hooks/useAuth";
import { useMealPersonalization } from "@/hooks/useMealPersonalization";
import { useScopeAttestation } from "@/hooks/useScopeAttestation";
import { useVisualViewportVars } from "@/hooks/useVisualViewport";
import { useOnboarding } from "@/hooks/useOnboarding";
import { OnboardingQuickSetup } from "@/components/OnboardingQuickSetup";
import type { DeleteFeedback } from "@/components/DeleteAccountFlow";
import { useFoodCatalog } from "@/hooks/useFoodCatalog";
import { buildFoodIdentityIndex } from "@/lib/foodIdentity";

// Split out of the main bundle — each is a full section, mutually exclusive
// with the others at any given time (see the section-routing branch in
// AppShell), so there's no reason to pay their combined ~500 kB upfront just
// to show the shopping list, which is what most sessions land on.
const NutritionView = lazy(() =>
  import("@/components/NutritionView").then(m => ({ default: m.NutritionView }))
);
const MealPlanView = lazy(() =>
  import("@/components/MealPlanView").then(m => ({ default: m.MealPlanView }))
);
const PersonalPlanView = lazy(() =>
  import("@/components/PersonalPlanView").then(m => ({ default: m.PersonalPlanView }))
);
const SettingsView = lazy(() =>
  import("@/components/SettingsView").then(m => ({ default: m.SettingsView }))
);

export function App() {
  const {
    session,
    checked,
    unreachable,
    signInWithGoogle,
    signOut,
    deleteAccount,
  } = useAuth();
  // User-scoped hooks can persist cached data on mount. Wait for the cookie's
  // confirmed identity before mounting them: a remembered user may differ
  // from the current cookie after an account switch. With no connection at all
  // useAuth hands over the remembered user as `offline`, and apiFetch holds
  // every request until that identity is confirmed.
  if (!checked) return <BootSplash />;
  if (!session?.userId) return <LoginGate onSignIn={signInWithGoogle} unreachable={unreachable} />;

  return (
    <AppShell
      key={session.userId}
      onSignOut={signOut}
      onDeleteAccount={deleteAccount}
      currentUserId={session.userId}
      offline={!!session.offline}
    />
  );
}

// Which bottom-nav tab a Section maps to (AppShell's currentNavTab).
function sectionToNavTab(section: Section): NavTab {
  switch (section) {
    case "alisveris":
      return "shopping";
    case "besin":
      return "nutrition";
    case "yemek":
      return "meals";
    case "kisisel":
      return "personal";
    case "ayarlar":
      return "settings";
  }
}

// AppHeader's icon buttons and MealPlanView's day-nav chevrons are all
// variant="quiet" — no visible button surface, just an icon glyph — so a
// filled size-9 square placeholder reads as the wrong shape entirely (a
// button box that doesn't exist). This mimics the actual glyph instead: a
// small round shimmer, centered in a same-footprint size-9 box so row
// spacing still matches the real header/nav once content arrives.
function QuietIconPlaceholder() {
  return (
    <div className="flex size-9 shrink-0 items-center justify-center">
      <LoadingBlock className="size-4 rounded-full" />
    </div>
  );
}

// Per-section fallback for the lazy-view Suspense boundaries in AppShell
// (below) — distinct from BootSplash, which only covers the
// pre-login/pre-AppShell paint. By the time these run,
// AppHeader and BottomNavigation are already real (AppHeader itself renders
// nothing for any section but "alisveris" — see the early return in
// AppHeader.tsx), so the title/subtitle these sections show is owned by the
// lazy view component's own JSX, not the shared header. Each fallback below
// reproduces that view's real top-of-page markup (wrapper element, spacing
// classes, and which of eyebrow/h1/description line actually exist for that
// section) so nothing shifts position once the chunk finishes loading and
// swaps in — only the section's data-dependent body content is approximated.
function SectionSuspenseFallback({ section }: { section: Section }) {
  switch (section) {
    case "besin": {
      // Mirrors NutritionView.tsx's scopeToggle block (mb-3 wrapper, nested
      // mb-3 eyebrow+h1, then the Tümü/Kategoriler/Karşılaştır SmoothPillTabs
      // row) — shared by every scope below it.
      const header = (
        <div className="mb-3">
          <div className="mb-3">
            <LoadingBlock className="h-4 w-28 rounded" />
            <LoadingBlock className="mt-1 h-8 w-60 rounded-md" />
          </div>
          <LoadingBlock className="h-10 w-full rounded-lg" />
        </div>
      );
      // NutritionView.tsx picks its body from the scope in the URL before
      // mount (initialScope: "compare", "cats", anything else — no param
      // included — is "all"), so this does the same.
      const scope = readNutritionScopeFromUrl();
      if (scope === "compare") {
        // NutritionCompareView: two dashed "N. besin seç" slots side by side
        // (rounded-md border px-2 py-2 text-sm — 38px), nothing else until
        // a food is picked.
        return (
          <div>
            {header}
            <div className="grid grid-cols-2 gap-2">
              <div className="flex h-[38px] items-center rounded-md border border-dashed border-border px-2">
                <LoadingBlock className="h-3.5 w-20 rounded" />
              </div>
              <div className="flex h-[38px] items-center rounded-md border border-dashed border-border px-2">
                <LoadingBlock className="h-3.5 w-20 rounded" />
              </div>
            </div>
          </div>
        );
      }
      if (scope === "cats") {
        // CategoriesView: a 3-line text-sm intro (pb-3), then the category
        // rows (py-2.5, border-b and a 2px top border, ~51px each).
        return (
          <div>
            {header}
            <div className="pb-3">
              <div className="flex h-5 items-center">
                <LoadingBlock className="h-3.5 w-full rounded" />
              </div>
              <div className="flex h-5 items-center">
                <LoadingBlock className="h-3.5 w-full rounded" />
              </div>
              <div className="flex h-5 items-center">
                <LoadingBlock className="h-3.5 w-1/2 rounded" />
              </div>
            </div>
            {[0, 1, 2, 3, 4].map(row => (
              <div
                key={row}
                className="flex h-[51px] items-center border-b border-t-2 border-border border-t-transparent">
                <LoadingBlock className="h-4 w-36 rounded" />
              </div>
            ))}
          </div>
        );
      }
      // "all" (Tümü) is AllFoodsBrowser: a real h-11 search input (Input's
      // own class, see ui/input.tsx) + a "N besin" count label, both
      // measured live, then the list.
      return (
        <div>
          {header}
          <LoadingBlock className="h-11 w-full rounded-md" />
          <div className="px-1 pb-1 pt-4">
            <LoadingBlock className="h-4 w-20 rounded" />
          </div>
          <div className="space-y-2">
            <LoadingBlock className="h-16" />
            <LoadingBlock className="h-16" />
            <LoadingBlock className="h-16" />
          </div>
        </div>
      );
    }
    case "yemek":
      // Mirrors MealPlanView.tsx's outer space-y-4 wrapper — no h1 here, its
      // real "title" is the day-nav row. The body (macro card + meal-slot
      // cards) is MealPlanSkeleton, shared with MealPlanView's own
      // data-loading state so the two phases never disagree about its shape.
      return (
        <div className="space-y-4">
          {/* The real eyebrow sits in a min-h-6 row (room for its "Geri al"
              button), 8px taller than the bare text line. */}
          <div className="flex min-h-6 items-center justify-between">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">Yemek Planı</p>
          </div>
          <div className="flex items-center justify-between">
            <QuietIconPlaceholder />
            <LoadingBlock className="h-7 w-32 rounded-md" />
            <QuietIconPlaceholder />
          </div>
          <MealPlanSkeleton />
        </div>
      );
    case "kisisel": {
      // PersonalPlanView.tsx is a long form-heavy page — matched at the
      // card/heading level (every section boundary, every fixed heading
      // text, every card's real padding/gap) rather than replicating each
      // input field's border pixel-for-pixel, which would be a lot of code
      // for a placeholder seen for a fraction of a second. Card-by-card,
      // measured live against the real page:
      //  - header: eyebrow+h1 (as elsewhere) + a 2-line wrapped description
      //    paragraph, unique to this section.
      //  - "Profil" card (rounded-lg border p-3 — NOT p-4, this one's
      //    narrower than the others): it opens folded, so just its heading
      //    row and one summary line (see the comment at the card below).
      //  - "Kilo takibi": its h2, WeightLogSkeleton (shared with the card's
      //    own loading state) and the h-8 "Bugünkü kilonu gir" button. A
      //    signed-in user always has it; an empty log is shorter.
      //  - "Antrenman defteri": its h2 and WorkoutNotebookSkeleton (shared
      //    with the card's own loading state).
      //  - "Önerilmesin" / "Alerjen grubu hariç tut": both
      //    DropdownChevronButton disclosures, both collapsed by default —
      //    each is just its own rounded-lg border p-3 header bar.
      //  - "Günlük hedeflerin": the 2-line planning note above it, real
      //    heading text, a 2-col (3 from sm) grid of 6 metric tiles
      //    (label/value/suffix), then the 2-line estimate note.
      //  - the two notes under it (start-estimate 2 lines, red flags 3 lines
      //    at phone width).
      //  - "Nasıl hesaplanıyor?" / "Kaynakları göster": native
      //    <details>/<summary> disclosures, also collapsed by default,
      //    each its own bordered p-3 bar.
      return (
        <div className="space-y-5">
          <div>
            <LoadingBlock className="h-4 w-24 rounded" />
            <LoadingBlock className="mt-1 h-8 w-56 rounded-md" />
            {/* Two wrapped lines of one text-sm paragraph, not two separate
                blocks with a gap between them — real line-height is 20px
                and wrapped lines sit flush against each other, no space-y.
                Each row below is a 20px (h-5) slot so the total still lands
                on the real 40px, but the visible bar inside is only 14px
                (h-3.5), vertically centered — a real text line's ink only
                fills part of its line-height, so a bar that fills the full
                20px edge-to-edge reads as heavier/closer to the h1 above
                than the actual text ever does. */}
            <div className="mt-2">
              <div className="flex h-5 items-center">
                <LoadingBlock className="h-3.5 w-full rounded" />
              </div>
              <div className="flex h-5 items-center">
                <LoadingBlock className="h-3.5 w-2/3 rounded" />
              </div>
            </div>
          </div>

          <section className="rounded-lg border border-border p-3">
            {/* px-1 matches the real h2's own class (PersonalPlanView.tsx) —
                it carries a citation-badge feature there, but even with the
                badge hidden its px-1 still applies, shifting the text 4px
                right of a plain text-sm heading. Without it here, "Profil"
                visibly jumps left when the real component mounts. */}
            {/* The real card opens folded: the heading row is h-8 (its Düzenle
                button and fold toggle), then the one-line text-xs summary
                (mt-2, 16px line). A second plan adds its switcher above the
                summary, which this placeholder doesn't guess at. */}
            <div className="flex h-8 items-center">
              <h2 className="px-1 text-sm font-semibold">Profil</h2>
            </div>
            <div className="mt-2 flex h-4 items-center px-1">
              <LoadingBlock className="h-3 w-48 rounded" />
            </div>
          </section>

          <section className="rounded-lg border border-border p-3">
            <h2 className="text-sm font-semibold">Kilo takibi</h2>
            <WeightLogSkeleton />
            <LoadingBlock className="mt-3 h-8 w-full rounded-md" />
          </section>

          <section className="rounded-lg border border-border p-3">
            <h2 className="text-sm font-semibold">Antrenman defteri</h2>
            <WorkoutNotebookSkeleton />
          </section>

          <section className="rounded-lg border border-border p-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Önerilmesin</h2>
              <LoadingBlock className="size-5 shrink-0 rounded-full" />
            </div>
          </section>

          <section className="rounded-lg border border-border p-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Alerjen grubu hariç tut</h2>
              <LoadingBlock className="size-5 shrink-0 rounded-full" />
            </div>
          </section>

          <section className="space-y-3">
            {/* "Yemek Planı, bu aralıklardan kalori hedefinle uyumlu tek bir
                dağılım kullanır…" — text-xs, 2 lines at phone width. */}
            <div>
              <div className="flex h-4 items-center">
                <LoadingBlock className="h-2.5 w-full rounded" />
              </div>
              <div className="flex h-4 items-center">
                <LoadingBlock className="h-2.5 w-4/5 rounded" />
              </div>
            </div>
            <div className="flex items-end justify-between">
              <div>
                <h2 className="text-sm font-semibold">Günlük hedeflerin</h2>
                <div className="mt-1 flex h-4 items-center">
                  <LoadingBlock className="h-3 w-32 rounded" />
                </div>
              </div>
              <div className="flex h-4 items-center">
                <LoadingBlock className="h-3 w-24 rounded" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(["Günlük enerji", "Protein", "Yağ", "Karbonhidrat", "Lif", "Su"] as const).map(
                label => (
                  <div key={label} className="rounded-lg border border-border p-3">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    {/* text-lg value (28px line), then the ~16px suffix line. */}
                    <div className="mt-1 flex h-7 items-center">
                      <LoadingBlock className="h-5 w-16 rounded" />
                    </div>
                    <div className="flex h-4 items-center">
                      <LoadingBlock className="h-2.5 w-12 rounded" />
                    </div>
                  </div>
                )
              )}
            </div>
            {/* "Hedefler tahminidir; düzenli ağırlık ve besin kaydıyla
                zaman içinde kişiselleştirilmelidir." wraps to 2 lines here
                (measured 32px, text-xs's 16px line-height twice), not the
                single 12px bar this used to be — same slotted-line pattern
                as the header description above: a 16px (h-4) row per line,
                with a shorter h-2.5 bar centered inside it. */}
            <div>
              <div className="flex h-4 items-center">
                <LoadingBlock className="h-2.5 w-full rounded" />
              </div>
              <div className="flex h-4 items-center">
                <LoadingBlock className="h-2.5 w-3/5 rounded" />
              </div>
            </div>
          </section>

          {/* TARGET_ESTIMATE_NOTE (2 lines) and RED_FLAG_NOTE (3 lines),
              text-xs in a space-y-1 px-1 block. */}
          <div className="space-y-1 px-1">
            <div>
              <div className="flex h-4 items-center">
                <LoadingBlock className="h-2.5 w-full rounded" />
              </div>
              <div className="flex h-4 items-center">
                <LoadingBlock className="h-2.5 w-3/5 rounded" />
              </div>
            </div>
            <div>
              <div className="flex h-4 items-center">
                <LoadingBlock className="h-2.5 w-full rounded" />
              </div>
              <div className="flex h-4 items-center">
                <LoadingBlock className="h-2.5 w-full rounded" />
              </div>
              <div className="flex h-4 items-center">
                <LoadingBlock className="h-2.5 w-1/3 rounded" />
              </div>
            </div>
          </div>

          {/* Real element uses border-signal-solid (a signal-colored border)
              by default — accurate, but a single colored border standing out
              against an otherwise neutral stack of loading blocks draws the
              eye where there's nothing to look at yet. Plain border-border
              here instead, same as every other card (including Kaynakları
              göster right below it). */}
          <div className="rounded-lg border border-border p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <LoadingBlock className="size-5 shrink-0 rounded-full" />
                Nasıl hesaplanıyor?
              </div>
              <div className="h-5 w-9 rounded-full bg-signal/10" />
            </div>
          </div>

          <div className="rounded-lg border border-border p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <LoadingBlock className="size-5 shrink-0 rounded-full" />
                Kaynakları göster
              </div>
              <div className="h-5 w-9 rounded-full bg-signal/10" />
            </div>
          </div>
        </div>
      );
    }
    case "ayarlar":
    default:
      // Unlike the other three sections, SettingsView.tsx's body isn't
      // data-shaped at all — no list whose length varies, just three fixed
      // cards (Tema, Grup, sign-out/delete) — so this reproduces the real
      // card chrome (border, rounded-lg, bg-card, padding) directly instead
      // of guessing with generic h-16 blocks, and only shimmers the parts
      // that actually come from the lazy chunk: heading text, the
      // ThemeSwitcher pill (h-9 w-16, see ThemeSwitcher.tsx), the
      // TenantSwitcher trigger button (measured ~79px wide, w-20 here — see
      // TenantSwitcher.tsx), and the two account-action rows. All three
      // cards are min-h-[114px] in SettingsView.tsx itself (Tema/Grup
      // content is flex-centered within it) so they're a uniform height —
      // matched here with the same class instead of per-card padding
      // fudge-factors that drifted every time either real card's content
      // changed.
      return (
        <div className="space-y-5">
          <div>
            {/* Both sized to their real line-height, not just glyph height —
                text-xs is a 16px line box (h-4) and text-2xl is 32px (h-8);
                the previous h-3/h-7 pair was 4px short on each, which pushed
                every card below 8px higher than the real page lands. */}
            <LoadingBlock className="h-4 w-20 rounded" />
            {/* "Hesap ve tercihler" renders bold at text-2xl and runs to
                ~60% of the 440px content column (30rem container minus the
                px-5 gutters) — w-44 read as a stub next to the real heading;
                w-64 actually spans close to it. */}
            <LoadingBlock className="mt-1 h-8 w-64 rounded-md" />
          </div>

          <section className="flex min-h-[114px] flex-col justify-center space-y-2 rounded-lg border border-border bg-card p-4">
            <LoadingBlock className="h-5 w-12 rounded" />
            <LoadingBlock className="h-9 w-16 rounded-full" />
          </section>

          <section className="flex min-h-[114px] flex-col justify-center space-y-2 rounded-lg border border-border bg-card p-4">
            <LoadingBlock className="h-5 w-12 rounded" />
            <LoadingBlock className="h-9 w-20 rounded-md" />
          </section>

          {/* text-sm's real line-height is 20px (h-5), not the icon's own
              16px (size-4) — using h-4 for the label undersized both rows
              by 4px each, 8px total short on the card. */}
          <div className="space-y-2 rounded-lg border border-border bg-card p-2">
            <div className="flex items-center gap-3 rounded-lg px-4 py-3">
              <LoadingBlock className="size-4 shrink-0 rounded-full" />
              <LoadingBlock className="h-5 w-24 rounded" />
            </div>
            <div className="flex items-center gap-3 rounded-lg px-4 py-3">
              <LoadingBlock className="size-4 shrink-0 rounded-full" />
              <LoadingBlock className="h-5 w-28 rounded" />
            </div>
          </div>
        </div>
      );
  }
}

// Liste → Geçmiş, matching AppHeader's TabsTrigger order, so a left/right
// swipe moves the same direction the tab bar reads.
const SHOPPING_TAB_ORDER: Tab[] = ["list", "history"];
const SWIPE_MIN_DISTANCE_PX = 60;
// Anything that owns its own horizontal touch gesture (a list row's
// swipe-to-check/delete when swipeMode is on, the horizontally-scrolling tab
// strip itself) or is just a normal tap target opts out, so a page-level
// swipe never fights a more specific one.
const SWIPE_IGNORE_SELECTOR =
  'button, input, a, textarea, select, [role="switch"], [data-swipe-row], .overflow-x-auto, details, summary';

// Swipe left/right anywhere in the Alışveriş section's content to move
// between its sub-tabs — only wired up there (not Besin/Yemek/Kişisel),
// since those don't have a matching row of sibling tabs to move between.
// Bottom-nav order, left to right: a page transition slides toward the side
// the new section's tab lies on.
const SECTION_ORDER: Section[] = ["alisveris", "besin", "yemek", "kisisel", "ayarlar"];

function useSwipeTabs(section: string, tab: Tab, setTab: (t: Tab) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);

  function onTouchStart(e: TouchEvent) {
    start.current = null;
    if (section !== "alisveris") return;
    if ((e.target as HTMLElement).closest(SWIPE_IGNORE_SELECTOR)) return;
    const t = e.touches[0];
    start.current = { x: t.clientX, y: t.clientY };
  }

  function onTouchEnd(e: TouchEvent) {
    const from = start.current;
    start.current = null;
    if (!from || section !== "alisveris") return;
    const t = e.changedTouches[0];
    const dx = t.clientX - from.x;
    const dy = t.clientY - from.y;
    // Horizontal-dominant and past a real swipe distance, so an ordinary
    // vertical scroll (even a slightly diagonal one) never triggers this.
    if (
      Math.abs(dx) < SWIPE_MIN_DISTANCE_PX ||
      Math.abs(dx) < Math.abs(dy) * 1.5
    )
      return;
    const idx = SHOPPING_TAB_ORDER.indexOf(tab);
    if (idx === -1) return;
    if (dx < 0 && idx < SHOPPING_TAB_ORDER.length - 1) {
      setTab(SHOPPING_TAB_ORDER[idx + 1]);
    } else if (dx > 0 && idx > 0) {
      setTab(SHOPPING_TAB_ORDER[idx - 1]);
    }
  }

  return { onTouchStart, onTouchEnd };
}

function AppShell({
  onSignOut,
  onDeleteAccount,
  currentUserId,
  offline,
}: {
  onSignOut: () => void;
  onDeleteAccount: (feedback: DeleteFeedback) => Promise<void>;
  currentUserId: string | null;
  offline: boolean;
}) {
  const {
    theme,
    setTheme,
    swipeMode,
    toggleSwipeMode,
    showNutritionValues,
    toggleShowNutritionValues,
    section,
    setSection,
    tab,
    setTab,
  } = useUiPrefs();

  const swipeTabs = useSwipeTabs(section, tab, setTab);
  // Each section keeps its own scroll position: leaving one records where it
  // was, and arriving restores it (the top on a first visit). A layout effect,
  // so the restore lands before the new page is painted.
  const scrollBySection = useRef<Partial<Record<Section, number>>>({});
  const mainRef = useRef<HTMLElement>(null);
  // Set by a bottom-nav change: the side the new page comes in from.
  const enterFrom = useRef<NavDirection | null>(null);
  useLayoutEffect(() => {
    window.scrollTo(0, scrollBySection.current[section] ?? 0);
    if (enterFrom.current) playPageEnter(mainRef.current, enterFrom.current);
    enterFrom.current = null;
  }, [section]);
  // Publishes the visible-viewport/keyboard geometry as CSS variables — read by
  // the bottom sheets and by <main>'s keyboard padding below.
  useVisualViewportVars();

  const {
    tenants,
    activeTenantId,
    selectTenant,
    addTenant,
    renameTenant,
    deleteTenant,
    consumeFreshTenantId,
  } = useTenants();

  const { state, setState, updateState, stateRef, syncStatus, hydrated } = useListSync(
    activeTenantId,
    consumeFreshTenantId,
  );

  const { undo, showUndo, restore, dismiss } = useUndo(updateState, setState);
  useRollover(activeTenantId, stateRef, setState, showUndo, hydrated);

  const {
    overlay,
    mergedCategories,
    renameCat,
    toggleHidden,
    moveCat,
    reorderCats,
    addCategory,
    removeCategory,
  } = useCategoryOverlay();

  const { itemCategories, rememberCategory } =
    useItemCategories(activeTenantId);

  // Offline the identity is only remembered, so unsent sets wait for the check.
  useEffect(() => {
    if (currentUserId && !offline) return startWorkoutSync(currentUserId);
  }, [currentUserId, offline]);

  const personalization = useMealPersonalization(currentUserId);
  const scopeAttestation = useScopeAttestation(currentUserId);
  const onboarding = useOnboarding(
    currentUserId,
    personalization.hasSavedProfile,
  );

  const catalog = useMemo(
    () => buildCatalog(state?.lists ?? []),
    [state?.lists],
  );

  // Canonical Food Identity implementation: one useFoodCatalog() instance
  // here so createListActions' addItem can resolve a shopping add against
  // the nutrition catalog. Safe to add at this top level (unlike
  // useMealPersonalization, which caused a real staleness bug when tried
  // here previously) — useFoodCatalog is a TanStack Query hook already
  // called from several other components against the same shared cache
  // key, so this instance and theirs stay coherent automatically.
  // Skipped only for "ayarlar" (Settings) — the one section with no add-item
  // flow and no food data of its own, so there's nothing here to resolve
  // against; every other section already needs the catalog for its own
  // rendering, so gating them too wouldn't save a real fetch.
  const { foods: nutritionFoods } = useFoodCatalog(section !== "ayarlar");
  const foodIdentityIndex = useMemo(
    () => buildFoodIdentityIndex(nutritionFoods),
    [nutritionFoods],
  );

  const selection = useSelection(state?.activeId ?? undefined);

  // While onboarding is showing, any section pill tap is treated as if the
  // user had tapped "Atla" — it's a clearer read of intent than leaving the
  // pill silently inert, and the wizard would otherwise sit above app chrome
  // that looks interactive but does nothing (see Finding 3 of the
  // 2026-09-03 final review).
  function selectSection(next: Section) {
    const go = () => {
      if (onboarding.status === "unseen" && !offline) onboarding.skip();
      if (next === section) {
        setSection(next);
        return;
      }
      scrollBySection.current[section] = window.scrollY;
      enterFrom.current =
        SECTION_ORDER.indexOf(next) > SECTION_ORDER.indexOf(section) ? "forward" : "back";
      setSection(next);
    };
    // Re-tapping the current tab is not leaving it.
    if (next === section) go();
    else guardedLeave(go);
  }

  // `tenants` is deliberately absent from this guard. activeTenantId resolves
  // synchronously from the URL / last-used cache (see useTenants), so the app
  // can render a whole session without /api/households ever having answered —
  // the full list is only needed by SettingsView, which falls back to its own
  // suspense skeleton below while it's still null.
  if (!activeTenantId || !state) {
    return <BootSplash />;
  }

  // Everything past the guard runs only with a hydrated state, so
  // createListActions below can assume State (never null).
  const active =
    state.lists.find(l => l.id === state.activeId) ?? state.lists[0];
  const past = state.lists.filter(l => l.id !== active.id);
  const groupByCategory = state.groupByCategory ?? false;

  const {
    addItem,
    toggleItem,
    editItem,
    removeItem,
    removeItemByName,
    bulkRemove,
    startNewList,
    reuseList,
    deleteList,
    renameActive,
    toggleGrouping,
    categorizeActive,
    isOnList,
  } = createListActions({
    state,
    active,
    catalog,
    updateState,
    itemCategories,
    rememberCategory,
    showUndo,
    selectedIds: selection.selectedIds,
    exitSelectMode: selection.exitSelectMode,
    foodIdentityIndex,
  });

  const currentNavTab: NavTab = sectionToNavTab(section);

  function handleNavTabChange(navTab: NavTab) {
    const sectionMap: Record<NavTab, Section> = {
      shopping: "alisveris",
      nutrition: "besin",
      meals: "yemek",
      personal: "kisisel",
      settings: "ayarlar",
    };
    selectSection(sectionMap[navTab]);
  }

  return (
    <Tabs
      value={tab}
      onValueChange={v => setTab(v as Tab)}
      className="mx-auto min-h-dvh w-full max-w-[30rem] px-5 pt-3">
      <AppHeader
        section={section}
        active={active}
        onRenameActive={renameActive}
        onStartNewList={startNewList}
      />

      {/* pb-[var(--kb-inset)]: while the soft keyboard is open the page gets
          that much extra scroll room, so a search's last results can be
          scrolled above the keyboard instead of ending underneath it. */}
      <main
        ref={mainRef as never}
        className="pt-3 pb-[var(--kb-inset,0px)]"
        onTouchStart={swipeTabs.onTouchStart as never}
        onTouchEnd={swipeTabs.onTouchEnd as never}>
        {(offline || syncStatus === "offline") && (
          <p
            role="status"
            className="mb-3 flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
            <CloudOff className="size-4 shrink-0" />
            Çevrimdışısın. Listede yaptıkların bağlantı gelince eşitlenir.
          </p>
        )}
        {offline && section !== "alisveris" ? (
          <div className="flex flex-col items-center gap-4 py-16 text-center">
            <p className="text-sm text-muted-foreground">
              Bu bölüm için internet bağlantısı gerekiyor.
            </p>
            <Button type="button" onClick={() => selectSection("alisveris")}>
              Alışveriş listesine git
            </Button>
          </div>
        ) : onboarding.status === "unseen" && personalization.remoteChecked ? (
          <OnboardingQuickSetup
            initialProfile={personalization.profile}
            onFinish={answers => {
              personalization.update("ageYears", answers.ageYears);
              personalization.update("heightCm", answers.heightCm);
              personalization.update("weightKg", answers.weightKg);
              personalization.setEquationSex(answers.equationSex);
              personalization.setActivity(answers.activity);
              personalization.setGoal(answers.goal);
            }}
            onSkip={onboarding.skip}
            outOfScope={scopeAttestation.outOfScope}
            onOutOfScopeChange={scopeAttestation.setOutOfScope}
          />
        ) : section === "besin" ? (
          <Suspense fallback={<SectionSuspenseFallback section={section} />}>
            <NutritionView
              mergedCategories={mergedCategories}
              overlay={overlay}
              onRenameCategory={renameCat}
              onToggleHiddenCategory={toggleHidden}
              onMoveCategory={moveCat}
              onReorderCategories={reorderCats}
              onAddCategory={addCategory}
              onRemoveCategory={removeCategory}
            />
          </Suspense>
        ) : section === "yemek" ? (
          <Suspense fallback={<SectionSuspenseFallback section={section} />}>
            <MealPlanView
              userId={currentUserId}
              householdId={activeTenantId}
              onAddShoppingItem={addItem}
              isOnShoppingList={isOnList}
              onRemoveShoppingItem={removeItemByName}
              shoppingUndoVisible={!!undo}
              onOpenPersonalPlan={() => selectSection("kisisel")}
              lists={state.lists}
              activeListId={active.id}
            />
          </Suspense>
        ) : section === "kisisel" ? (
          <Suspense fallback={<SectionSuspenseFallback section={section} />}>
            <PersonalPlanView userId={currentUserId} />
          </Suspense>
        ) : section === "ayarlar" ? (
          <Suspense fallback={<SectionSuspenseFallback section={section} />}>
            {tenants ? (
              <SettingsView
                onSignOut={onSignOut}
                onDeleteAccount={onDeleteAccount}
                tenants={tenants}
                activeTenantId={activeTenantId}
                currentUserId={currentUserId}
                onSelectTenant={selectTenant}
                onAddTenant={addTenant}
                onRenameTenant={renameTenant}
                onDeleteTenant={deleteTenant}
                theme={theme}
                onSelectTheme={setTheme}
              />
            ) : (
              // The one consumer of the full household list. Keeps showing the
              // section's own skeleton until /api/households lands, rather than
              // holding the entire app back for it.
              <SectionSuspenseFallback section={section} />
            )}
          </Suspense>
        ) : (
          <AppShoppingTabs
            catalog={catalog}
            onAddItem={addItem}
            active={active}
            past={past}
            groupByCategory={groupByCategory}
            mergedCategories={mergedCategories}
            overlay={overlay}
            selectMode={selection.selectMode}
            selectedIds={selection.selectedIds}
            onToggleSelect={selection.toggleSelectItem}
            onToggleSelectMode={selection.toggleSelectMode}
            onSelectAll={() => selection.selectAll(active.items.map(i => i.id))}
            onSelectCategory={selection.selectCategory}
            onBulkRemove={bulkRemove}
            swipeMode={swipeMode}
            onToggleSwipeMode={toggleSwipeMode}
            onToggleItem={toggleItem}
            onRemoveItem={removeItem}
            onEditItem={editItem}
            onCategorize={categorizeActive}
            onToggleGrouping={toggleGrouping}
            onReuseList={reuseList}
            onDeleteList={deleteList}
            isOnList={isOnList}
            showNutritionValues={showNutritionValues}
            onToggleShowNutritionValues={toggleShowNutritionValues}
          />
        )}
      </main>

      {undo && (
        <UndoToast undo={undo} onRestore={restore} onDismiss={dismiss} />
      )}

      <BottomNavigation
        activeTab={currentNavTab}
        onTabChange={handleNavTabChange}
      />
    </Tabs>
  );
}
