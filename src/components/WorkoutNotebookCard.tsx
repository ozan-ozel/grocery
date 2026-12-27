import { useRef, useState } from "react";
import { cancelPress, flashPress, pressOnInnerControl } from "@/lib/pressFlash";
import { Button } from "@/components/ui/button";
import { WorkoutBoardSheet } from "@/components/WorkoutBoardSheet";
import { WorkoutExerciseSheet } from "@/components/WorkoutExerciseSheet";
import { WorkoutNotebookSkeleton } from "@/components/WorkoutNotebookSkeleton";
import { WorkoutStatus } from "@/components/WorkoutStatus";
import { useWorkoutNotebook } from "@/hooks/useWorkoutNotebook";
import type { PlanSlot } from "@/lib/mealPersonalization";
import { localToday, relativeDay } from "@/lib/weightLog";
import { latestTraining } from "@/lib/workoutLog";

// "Antrenman defteri" on Kişisel Plan: how much is in the notebook and the
// last training. Tapping anywhere on the card opens the board; a move opened
// there takes the board's place until it closes.
export function WorkoutNotebookCard({ userId, plan }: { userId: string; plan: PlanSlot }) {
  const { store, ...state } = useWorkoutNotebook(userId, plan);
  const { notebook } = state;
  const [open, setOpen] = useState(false);
  const [startAdding, setStartAdding] = useState(false);
  const [exerciseId, setExerciseId] = useState<string | null>(null);
  // The list the board returns to after a move was open.
  const [focusDayId, setFocusDayId] = useState<string | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);

  const filled = notebook !== null && notebook.days.length > 0;
  const last = notebook && latestTraining(notebook);
  // Undefined once the move is gone (deleted on another device): back to the board.
  const exercise = notebook?.exercises.find(item => item.id === exerciseId);

  function openBoard(adding: boolean) {
    setStartAdding(adding);
    setFocusDayId(null);
    setExerciseId(null);
    setOpen(true);
  }

  return (
    <section
      ref={cardRef as never}
      className={`rounded-lg border border-border p-3 ${filled ? "cursor-pointer" : ""}`}
      onPointerDown={event => {
        if (filled && !pressOnInnerControl(event, openRef.current)) flashPress(cardRef.current);
      }}
      onPointerCancel={() => cancelPress(cardRef.current)}
      onClick={event => {
        if (filled && !pressOnInnerControl(event, openRef.current)) openBoard(false);
      }}>
      <h2 className="text-sm font-semibold">Antrenman defteri</h2>
      {notebook === null ? (
        !state.loadFailed && <WorkoutNotebookSkeleton />
      ) : filled ? (
        // The card's own click opens the board; this button is its keyboard /
        // screen-reader handle.
        <button ref={openRef} type="button" className="mt-2 block w-full rounded-md text-left">
          <span className="block text-sm text-foreground">
            {notebook.days.length} gün · {notebook.exercises.length} hareket
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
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
      {open && notebook && exercise && (
        <WorkoutExerciseSheet
          key={exercise.id}
          state={state}
          notebook={notebook}
          store={store}
          exercise={exercise}
          dayName={notebook.days.find(day => day.id === exercise.dayId)?.name ?? ""}
          onClose={() => setExerciseId(null)}
        />
      )}
      {open && notebook && !exercise && (
        <WorkoutBoardSheet
          state={state}
          notebook={notebook}
          store={store}
          startAdding={startAdding}
          focusDayId={focusDayId}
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
