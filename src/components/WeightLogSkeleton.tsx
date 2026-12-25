import { LoadingBlock } from "@/components/LoadingBlock";

// Height of the Kilo takibi card's chart row: four rows of earlier entries
// (text-xs, leading-4, 2px apart) or the chart beside them, whichever shows.
// Fixed, so the card is the same height however many entries it lists and
// its loading placeholder can match it exactly.
export const WEIGHT_CHART_ROW_HEIGHT = 72;

// The Kilo takibi card's body while its entries load: the latest-entry line
// (its text-lg value makes a 28px line box) and the chart row. Shared by the
// card and the Kişisel Plan Suspense fallback in App.tsx (like
// MealPlanSkeleton), so neither shifts when the real body arrives.
export function WeightLogSkeleton() {
  return (
    <div className="mt-2" aria-hidden="true">
      <div className="flex h-7 items-center">
        <LoadingBlock className="h-5 w-32 rounded" />
      </div>
      {/* h-[72px] = WEIGHT_CHART_ROW_HEIGHT (Tailwind needs the literal). */}
      <LoadingBlock className="mt-2 h-[72px] w-full rounded-md" />
    </div>
  );
}
