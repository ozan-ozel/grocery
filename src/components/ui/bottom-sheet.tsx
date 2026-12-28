import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ComponentChildren } from "preact";
import { ArrowLeft, X } from "lucide-react";
import { SheetDragHandle } from "@/components/ui/sheet-drag-handle";
import { useSwipeToDismiss } from "@/hooks/useSwipeToDismiss";

type Props = {
  title: string;
  // Id for the title element, so the dialog's aria-labelledby has a target.
  titleId: string;
  onClose: () => void;
  // Shows a back arrow before the title, for a sheet opened from another one.
  onBack?: () => void;
  backLabel?: string;
  // A swipe down first rests the sheet at half height (see useSwipeToDismiss).
  // The sheet then opens at one fixed tall height whatever it holds, so its
  // main area must fill and shrink (min-h-0 flex-1).
  twoStage?: boolean;
  // Extra classes for the sheet itself, e.g. a background pattern.
  className?: string;
  children: ComponentChildren;
};

// The shell the search sheets (Ürünler / Yemekler) share: backdrop, dialog,
// grabber, and the title + close-button header. Mount it only while open —
// the swipe hook binds to the sheet element on mount.
//
// Two mobile behaviours live here so every sheet gets them for free:
//  - Swipe down from anywhere on the sheet to dismiss (see useSwipeToDismiss).
//    Only the close button is opted out (data-sheet-no-drag) so a tap on it
//    never starts a drag; the title and the empty stretch beside it drag like
//    the rest of the sheet. Text fields are skipped by the hook itself.
//  - Keyboard-aware sizing. The outer container tracks the *visual* viewport
//    (--visual-vh/--visual-top, set by useVisualViewportVars) instead of the
//    layout viewport, so with the soft keyboard open the sheet sits just above
//    it and its max-height shrinks with the visible area. A flex-col sheet
//    plus a `min-h-0 overflow-y-auto` results list then squeezes the list —
//    not the search field — to fit. Without visualViewport support the vars
//    are unset and this degrades to the old full-viewport overlay.
// The close button, the backdrop and Escape slide the sheet out (and fade the
// backdrop) before it unmounts, the same 200ms the swipe dismiss uses; before,
// only the swipe animated and the others made it vanish.
const CLOSE_MS = 200;
// The sheet's own bottom padding (p-5).
const PADDING_BOTTOM_PX = 20;

export function BottomSheet({ title, titleId, onClose, onBack, backLabel = "Geri", twoStage = false, className = "", children }: Props) {
  const { sheetRef, dragY, isDragging, half } = useSwipeToDismiss(onClose, twoStage);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  function requestClose() {
    if (closeTimer.current !== undefined) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => onCloseRef.current(), CLOSE_MS);
  }
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") requestClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Portaled to <body>: a sheet rendered inside <main> would be positioned and
  // stacked by it whenever it animates (the page change), under the bottom nav.
  return createPortal(
    <div
      className="fixed inset-x-0 top-0 z-50 flex items-end"
      style={{
        height: "var(--visual-vh, 100dvh)",
        transform: "translateY(var(--visual-top, 0px))",
      }}>
      <button
        type="button"
        aria-label="Kapat"
        onClick={requestClose}
        className={`absolute inset-0 touch-none bg-black/50 transition-opacity duration-200 starting:opacity-0 ${closing ? "pointer-events-none opacity-0" : ""}`}
      />
      <div
        ref={sheetRef as never}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={
          closing
            ? undefined
            : {
                transform: dragY ? `translateY(${dragY}px)` : undefined,
                // At half height the lower part is off screen: padding keeps
                // the content above it.
                ...(half && {
                  height: half.height,
                  paddingBottom: PADDING_BOTTOM_PX + Math.min(dragY, half.offset),
                }),
              }
        }
        className={`relative z-10 flex ${twoStage ? "h-[85vh]" : ""} max-h-[calc(100%-1rem)] w-full flex-col rounded-t-2xl border border-border bg-card p-5 pt-2 starting:translate-y-full ${isDragging ? "" : "transition-transform duration-200"} ${closing ? "pointer-events-none translate-y-full ease-in" : "ease-out"} ${className}`}>
        <SheetDragHandle />
        <div className="mb-4 flex shrink-0 items-center gap-2">
          {onBack && (
            <button
              type="button"
              data-sheet-no-drag
              onClick={onBack}
              aria-label={backLabel}
              className="-ml-2 shrink-0 rounded-md p-2 text-foreground transition-colors hover:bg-accent active:bg-accent">
              <ArrowLeft className="size-5" />
            </button>
          )}
          <h2 id={titleId} className="min-w-0 flex-1 break-words text-lg font-semibold text-foreground">
            {title}
          </h2>
          <button
            type="button"
            data-sheet-no-drag
            onClick={requestClose}
            aria-label="Kapat"
            className="shrink-0 rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent active:bg-accent hover:text-foreground active:text-foreground">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
