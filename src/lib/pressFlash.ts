// Press feedback for collapsible cards: a short glow on the element that was
// pressed (the [data-press-flash] keyframes in index.css). Restartable, so a
// second press mid-glow starts it again.
export function flashPress(el: Element | null | undefined) {
  if (!el) return;
  el.removeAttribute("data-press-flash");
  // Reading layout restarts the animation when the attribute comes back.
  void (el as HTMLElement).offsetWidth;
  el.setAttribute("data-press-flash", "");
  el.addEventListener("animationend", () => el.removeAttribute("data-press-flash"), {
    once: true,
  });
}

// A press that turns into a scroll is not a press: the browser fires
// pointercancel when it takes the touch over, so the glow is dropped there.
export function cancelPress(el: Element | null | undefined) {
  el?.removeAttribute("data-press-flash");
}

// Presses on a control inside the card (a button, link or field other than
// the card's own toggle) belong to that control.
export function pressOnInnerControl(event: Event, own: Element | null): boolean {
  const target = event.target as Element | null;
  const control = target?.closest("button, a, input, select, textarea, label, [role=tab]");
  return !!control && control !== own;
}
