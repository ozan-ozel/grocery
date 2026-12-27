import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { createPortal } from "react-dom";
import {
  OVERLAY_BACKDROP_MOTION,
  OVERLAY_CARD_MOTION,
  overlayClosing,
  useExitTransition,
} from "@/hooks/useExitTransition";

type Props = {
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
};

// Asked when leaving Kişisel Plan's edit mode (another section, the other
// plan) with changes not yet saved. Same centered-card shape as InfoModal.
export function UnsavedChangesDialog({ onSave, onDiscard, onCancel }: Props) {
  // "Düzenlemeye dön" fades out first; save and discard go straight on.
  const { closing, exit } = useExitTransition();
  const cancel = () => exit(onCancel);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") cancel();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="unsaved-changes-title"
      className="fixed inset-0 z-50 flex items-center justify-center px-5">
      <button
        type="button"
        aria-label="Düzenlemeye dön"
        onClick={cancel}
        className={`absolute inset-0 bg-foreground/20 ${OVERLAY_BACKDROP_MOTION} ${closing ? "opacity-0" : ""}`}
      />
      <div
        className={`relative z-10 w-full max-w-[22rem] rounded-xl border border-border bg-card p-5 shadow-lg ${OVERLAY_CARD_MOTION} ${overlayClosing(closing)}`}>
        <h2
          id="unsaved-changes-title"
          className="text-base font-semibold text-foreground">
          Kaydedilmemiş değişiklikler var
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Profilde yaptığın değişiklikleri kaydetmek ister misin?
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Button type="button" onClick={onSave}>
            Kaydet
          </Button>
          <Button
            type="button"
            variant="outline"
            className="text-destructive"
            onClick={onDiscard}>
            Değişiklikleri at
          </Button>
          <Button type="button" variant="ghost" onClick={cancel}>
            Düzenlemeye dön
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
