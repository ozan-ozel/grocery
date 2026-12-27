import type { ComponentChildren } from "preact";
import { useDetailsTransition } from "@/hooks/useDetailsTransition";
import { cn } from "@/lib/utils";
import { cancelPress, flashPress } from "@/lib/pressFlash";

// The folding card with a switch at the bottom of Kişisel Plan. The caller holds
// `open` and the transition, so it can also open the card from a jump.
export function PlanDisclosure({
  title,
  icon,
  iconClassName,
  bodyClassName,
  open,
  onOpenChange,
  transition,
  children,
}: {
  title: string;
  icon: ComponentChildren;
  iconClassName?: string;
  bodyClassName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transition: ReturnType<typeof useDetailsTransition<HTMLElement>>;
  children: ComponentChildren;
}) {
  return (
    <div className="glow-signal rounded-lg">
      <details
        open={open}
        onToggle={event => {
          // Native toggles not started by the summary click below (e.g.
          // find-in-page opening it) still land here.
          const opened = (event.target as HTMLDetailsElement).open;
          if (opened === open) return;
          onOpenChange(opened);
          transition.onToggle(opened);
        }}
        className={cn(
          "group rounded-lg",
          open && transition.settled
            ? "gradient-edge-flow p-px"
            : "border-signal-solid",
        )}>
        <summary
          ref={transition.ref}
          // The summary drives the state itself, so the animated gradient
          // edge is swapped for the plain border in the same frame the
          // close starts. Left to the native toggle event (which fires a
          // task later), the closing panel faded out over that gradient
          // and the whole card flashed red.
          onClick={event => {
            event.preventDefault();
            const opened = !open;
            onOpenChange(opened);
            transition.onToggle(opened);
          }}
          onPointerDown={event => flashPress(event.currentTarget)}
          onPointerCancel={event => cancelPress(event.currentTarget)}
          className={`flex cursor-pointer list-none items-center justify-between bg-background p-3 text-sm font-semibold ${
            open
              ? "rounded-t-[calc(0.5rem-1px)]"
              : "rounded-[calc(0.5rem-1px)]"
          }`}>
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border border-signal/70 bg-signal/10 text-signal shadow-sm",
                iconClassName,
              )}>
              {icon}
            </span>
            {title}
          </span>
          <span
            aria-hidden="true"
            className="relative inline-flex items-center">
            <span className="h-5 w-9 rounded-full bg-signal/10 transition-colors group-open:bg-signal" />
            <span className="pointer-events-none absolute left-0.5 size-4 rounded-full bg-background shadow transition-transform group-open:translate-x-4" />
          </span>
        </summary>
        <div className={cn("rounded-b-[calc(0.5rem-1px)] bg-background px-3 pb-3", bodyClassName)}>
          {children}
        </div>
      </details>
    </div>
  );
}
