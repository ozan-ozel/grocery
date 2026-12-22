// A screen with unsaved edits (Kişisel Plan's edit mode) can hold up a move
// to another section. The guard gets the move as `proceed`; it returns true
// when it took over (e.g. showed "Kaydedilmemiş değişiklikler var") and will
// call `proceed` itself if the user chooses to go on.
type LeaveGuard = (proceed: () => void) => boolean;

let guard: LeaveGuard | null = null;

export function setLeaveGuard(next: LeaveGuard | null) {
  guard = next;
}

export function guardedLeave(proceed: () => void) {
  if (guard && guard(proceed)) return;
  proceed();
}
