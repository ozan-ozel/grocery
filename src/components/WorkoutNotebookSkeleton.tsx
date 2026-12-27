import { LoadingBlock } from "@/components/LoadingBlock";

// The Antrenman defteri card's two lines while the notebook loads. Shared by
// the card and the Kişisel Plan Suspense fallback in App.tsx, like
// WeightLogSkeleton.
export function WorkoutNotebookSkeleton() {
  return (
    <div className="mt-2" aria-hidden="true">
      <div className="flex h-5 items-center">
        <LoadingBlock className="h-3.5 w-32 rounded" />
      </div>
      <div className="mt-0.5 flex h-4 items-center">
        <LoadingBlock className="h-3 w-44 rounded" />
      </div>
    </div>
  );
}
