import { TriangleAlert } from "lucide-react";

// On a planned food (or a folded meal holding one) that matches an allergy the
// person marked. `reason` is allergyWarning's sentence, for screen readers.
export function AllergyBadge({ reason }: { reason: string }) {
  return (
    <span
      title={reason}
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
      <TriangleAlert aria-hidden="true" className="size-3" />
      <span aria-hidden="true">Alerji</span>
      <span className="sr-only">{reason}</span>
    </span>
  );
}
