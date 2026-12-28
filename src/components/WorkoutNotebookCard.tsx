import { useRef, useState } from "react";
import { Dumbbell } from "lucide-react";
import { cancelPress, flashPress, pressOnInnerControl } from "@/lib/pressFlash";
import { Button } from "@/components/ui/button";
import { PenDot } from "@/components/PenMark";
import { WorkoutBoardSheet } from "@/components/WorkoutBoardSheet";
import { WorkoutExerciseSheet } from "@/components/WorkoutExerciseSheet";
import { WorkoutPasteSheet } from "@/components/WorkoutPasteSheet";
import { WorkoutNotebookSkeleton } from "@/components/WorkoutNotebookSkeleton";
import { WorkoutStatus } from "@/components/WorkoutStatus";
import { useWorkoutNotebook } from "@/hooks/useWorkoutNotebook";
import type { PlanSlot } from "@/lib/mealPersonalization";
import { localToday, relativeDay } from "@/lib/weightLog";
import { daysInOrder, exercisesOf, latestTraining, shortDayNames, shortNames } from "@/lib/workoutLog";

// A full week; longer notebooks end with "+N gün".
const DAYS_SHOWN = 7;

// "Antrenman defteri" on Kişisel Plan: the days with their moves in short, and
// the last training. Tapping anywhere on the card opens the board; a move opened
// there takes the board's place; its back arrow returns to the board.
export function WorkoutNotebookCard({ userId, plan }: { userId: string; plan: PlanSlot }) {
  const { store, ...state } = useWorkoutNotebook(userId, plan);
  const { notebook } = state;
  const [open, setOpen] = useState(false);
  const [startAdding, setStartAdding] = useState(false);
  const [exerciseId, setExerciseId] = useState<string | null>(null);
  // The paste form, over the board or the open move.
  const [pasting, setPasting] = useState(false);
  // The list the board returns to after a move was open.
  const [focusDayId, setFocusDayId] = useState<string | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);

  const filled = notebook !== null && notebook.days.length > 0;
  const days = notebook ? daysInOrder(notebook) : [];
  const dayLabels = shortDayNames(days.map(day => day.name));
  const last = notebook && latestTraining(notebook);
  // Undefined once the move is gone (deleted on another device): back to the board.
  const exercise = notebook?.exercises.find(item => item.id === exerciseId);

  function openBoard(adding: boolean) {
    setStartAdding(adding);
    setFocusDayId(null);
    setExerciseId(null);
    setPasting(false);
    setOpen(true);
  }

  return (
    <section
      ref={cardRef as never}
      className={`graph-paper-fade flex gap-3 rounded-lg border border-border p-3 ${filled ? "cursor-pointer" : ""}`}
      onPointerDown={event => {
        if (filled && !pressOnInnerControl(event, openRef.current)) flashPress(cardRef.current);
      }}
      onPointerCancel={() => cancelPress(cardRef.current)}
      onClick={event => {
        if (filled && !pressOnInnerControl(event, openRef.current)) openBoard(false);
      }}>
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-signal/10 text-signal">
        <Dumbbell className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold">Antrenman defteri</h2>
        {notebook === null ? (
          !state.loadFailed && <WorkoutNotebookSkeleton />
        ) : filled ? (
          // The card's own click opens the board; this button is its keyboard /
          // screen-reader handle.
          <button ref={openRef} type="button" className="mt-2 block w-full rounded-md text-left">
            {days.slice(0, DAYS_SHOWN).map((day, index) => {
              const names = exercisesOf(notebook, day.id).map(item => item.name);
              return (
                <span
                  key={day.id}
                  className="grid grid-cols-[0.875rem_2.25rem_minmax(0,1fr)] items-center gap-x-2 text-sm">
                  <PenDot index={index} />
                  <span aria-hidden="true" className="font-medium text-foreground">
                    {dayLabels[index]}
                  </span>
                  <span aria-hidden="true" className="truncate text-muted-foreground">
                    {shortNames(names).join(" · ") || "boş"}
                  </span>
                  <span className="sr-only">
                    {day.name}: {names.join(", ") || "boş"}
                  </span>
                </span>
              );
            })}
            {notebook.days.length > DAYS_SHOWN && (
              <span className="block text-xs text-muted-foreground">
                +{notebook.days.length - DAYS_SHOWN} gün
              </span>
            )}
            <span className="mt-1 block text-xs text-muted-foreground">
              {last
                ? `Son antrenman: ${relativeDay(last.date, localToday())} (${last.dayName})`
                : "Henüz set kaydı yok"}
            </span>
          </button>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted-foreground">Henüz antrenman günü yok</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3 w-full"
              onClick={() => openBoard(true)}>
              Gün ekle
            </Button>
          </>
        )}
        <div className="mt-2 empty:hidden">
          <WorkoutStatus state={state} store={store} />
        </div>
      </div>
      {open && notebook && pasting && (
        <WorkoutPasteSheet
          notebook={notebook}
          store={store}
          exercise={exercise ?? null}
          onSaved={() => setPasting(false)}
          onBack={() => setPasting(false)}
          backLabel={exercise ? "Harekete dön" : "Antrenman defterine dön"}
          onClose={() => setOpen(false)}
        />
      )}
      {open && notebook && !pasting && exercise && (
        <WorkoutExerciseSheet
          key={exercise.id}
          state={state}
          notebook={notebook}
          store={store}
          exercise={exercise}
          dayName={notebook.days.find(day => day.id === exercise.dayId)?.name ?? ""}
          onPaste={() => setPasting(true)}
          onBack={() => setExerciseId(null)}
          onClose={() => setOpen(false)}
        />
      )}
      {open && notebook && !pasting && !exercise && (
        <WorkoutBoardSheet
          state={state}
          notebook={notebook}
          store={store}
          startAdding={startAdding}
          focusDayId={focusDayId}
          onPaste={() => {
            setStartAdding(false);
            setPasting(true);
          }}
          onOpenExercise={item => {
            setStartAdding(false);
            setFocusDayId(item.dayId);
            setExerciseId(item.id);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </section>
  );
}
