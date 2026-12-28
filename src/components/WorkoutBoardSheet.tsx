import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { PenStroke, penColor } from "@/components/PenMark";
import { WorkoutItemMenu } from "@/components/WorkoutItemMenu";
import { WorkoutMoveForm } from "@/components/WorkoutMoveForm";
import { WorkoutNameForm } from "@/components/WorkoutNameForm";
import { WorkoutSetForm } from "@/components/WorkoutSetForm";
import { UnsentMark, WorkoutStatus } from "@/components/WorkoutStatus";
import { localToday } from "@/lib/weightLog";
import {
  daysInOrder,
  exercisesOf,
  nextPosition,
  prefillFor,
  sessionsOf,
  summarizeSession,
  WORKOUT_LIMITS,
  type WorkoutDay,
  type WorkoutExercise,
  type WorkoutNotebook,
} from "@/lib/workoutLog";
import type { WorkoutState, WorkoutStore } from "@/lib/workoutStore";

type Props = {
  state: WorkoutState;
  notebook: WorkoutNotebook;
  store: WorkoutStore;
  // Opens with the "+ Liste" form ready ("Gün ekle" on the empty card).
  startAdding: boolean;
  // The list to scroll to: the one whose move was just open.
  focusDayId: string | null;
  onOpenExercise: (exercise: WorkoutExercise) => void;
  onPaste: () => void;
  onClose: () => void;
};

const ICON_BUTTON =
  "shrink-0 rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:bg-accent active:text-foreground";
// Narrow, so two days fit side by side on a phone; a list with an open form or
// menu widens to fit it.
const listClass = (wide: boolean) =>
  `${wide ? "w-64 max-w-[80%]" : "w-40"} shrink-0 snap-start`;

// The ids with the item at `index` swapped with its neighbour.
function swapped(rows: { id: string }[], index: number, by: -1 | 1): string[] {
  const ids = rows.map(row => row.id);
  [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
  return ids;
}

// "Antrenman defteri": the training days side by side, each with its moves.
export function WorkoutBoardSheet({
  state,
  notebook,
  store,
  startAdding,
  focusDayId,
  onOpenExercise,
  onPaste,
  onClose,
}: Props) {
  // The one open menu, by its list's or card's id.
  const [menuId, setMenuId] = useState<string | null>(null);
  // The one open add form: "day", the id of the list getting a move, or the
  // id of the move getting a set.
  const [adding, setAdding] = useState<string | null>(startAdding ? "day" : null);
  const boardRef = useRef<HTMLDivElement>(null);
  const days = daysInOrder(notebook);
  const openId = adding ?? menuId;
  // The list the open form or menu is in ("day" for the "+ Liste" form).
  const wideId = notebook.exercises.find(item => item.id === openId)?.dayId ?? openId;

  // A list that widened may now end past the board's edge.
  useEffect(() => {
    const board = boardRef.current;
    const list = wideId && board?.querySelector<HTMLElement>(`[data-day="${wideId}"]`);
    if (!board || !list) return;
    const over = list.getBoundingClientRect().right - board.getBoundingClientRect().right + 20;
    if (over > 0) board.scrollLeft += over;
  }, [wideId]);

  useEffect(() => {
    const board = boardRef.current;
    const list = focusDayId && board?.querySelector<HTMLElement>(`[data-day="${focusDayId}"]`);
    // Not scrollIntoView: it would also move the page under the sheet.
    if (board && list) board.scrollLeft = list.offsetLeft - board.offsetLeft;
  }, []);

  function openAdd(target: string) {
    setMenuId(null);
    setAdding(target);
  }

  function toggleMenu(id: string) {
    setAdding(null);
    setMenuId(current => (current === id ? null : id));
  }

  function renderCard(exercise: WorkoutExercise, index: number, siblings: WorkoutExercise[]) {
    const sessions = sessionsOf(notebook, exercise.id);
    const [latest] = sessions;
    const today = localToday();
    const setCount = notebook.sets.filter(set => set.exerciseId === exercise.id).length;
    const reorder = (by: -1 | 1) => () =>
      store.enqueue({
        type: "orderExercises",
        dayId: exercise.dayId,
        ids: swapped(siblings, index, by),
      });
    return (
      <li key={exercise.id} className="notebook-card rounded-md border">
        <div className="notebook-card-head relative flex items-center">
          <button
            type="button"
            className="min-w-0 flex-1 rounded-md py-2 pl-4 pr-2 text-left transition-colors hover:bg-accent active:bg-accent"
            onClick={() => onOpenExercise(exercise)}>
            <span className="block break-words text-sm font-medium text-foreground">
              {exercise.name}
            </span>
            <span className="ledger block text-xs text-muted-foreground">
              {latest ? `son: ${summarizeSession(latest.sets)}` : "henüz set yok"}
            </span>
            {state.unsentIds.has(exercise.id) && <UnsentMark />}
          </button>
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={`${exercise.name} menüsü`}
            aria-expanded={menuId === exercise.id}
            onClick={() => toggleMenu(exercise.id)}>
            <MoreHorizontal className="size-4" />
          </button>
        </div>
        {menuId === exercise.id && (
          <div className="border-t border-border p-2">
            <WorkoutItemMenu
              name={exercise.name}
              nameLabel="Hareket adı"
              nameMax={WORKOUT_LIMITS.exerciseNameMax}
              previousLabel="Yukarı"
              nextLabel="Aşağı"
              onPrevious={index > 0 ? reorder(-1) : null}
              onNext={index < siblings.length - 1 ? reorder(1) : null}
              targets={days.filter(day => day.id !== exercise.dayId)}
              onMoveTo={dayId =>
                store.enqueue({
                  type: "putExercise",
                  exercise: {
                    ...exercise,
                    dayId,
                    position: nextPosition(exercisesOf(notebook, dayId)),
                  },
                })
              }
              deleteWarning={
                setCount > 0
                  ? `${exercise.name} ve ${setCount} set silinecek.`
                  : `${exercise.name} silinecek.`
              }
              onRename={name =>
                store.enqueue({ type: "putExercise", exercise: { ...exercise, name } })
              }
              onDelete={() => store.enqueue({ type: "delete", kind: "exercise", id: exercise.id })}
              onClose={() => setMenuId(null)}
            />
          </div>
        )}
        <div className="notebook-card-foot border-t p-1">
          {adding === exercise.id ? (
            <WorkoutSetForm
              unframed
              measure={exercise.measure}
              date={today}
              from={prefillFor(sessions, today)}
              onSave={values => {
                const onDate = sessions.find(session => session.date === values.performedOn);
                store.enqueue({
                  type: "putSet",
                  set: {
                    ...values,
                    id: crypto.randomUUID(),
                    exerciseId: exercise.id,
                    position: nextPosition(onDate?.sets ?? []),
                  },
                });
                setAdding(null);
              }}
              onCancel={() => setAdding(null)}
            />
          ) : (
            <Button
              type="button"
              variant="quiet"
              size="sm"
              className="w-full justify-start"
              aria-label={`${exercise.name}: set ekle`}
              onClick={() => openAdd(exercise.id)}>
              <Plus /> Set
            </Button>
          )}
        </div>
      </li>
    );
  }

  function renderDay(day: WorkoutDay, index: number) {
    const exercises = exercisesOf(notebook, day.id);
    const exerciseIds = new Set(exercises.map(exercise => exercise.id));
    const setCount = notebook.sets.filter(set => exerciseIds.has(set.exerciseId)).length;
    const reorder = (by: -1 | 1) => () =>
      store.enqueue({ type: "orderDays", ids: swapped(days, index, by) });
    return (
      <section
        key={day.id}
        data-day={day.id}
        aria-label={day.name}
        style={{ "--pen": penColor(index) }}
        className={`notebook-list flex max-h-full flex-col self-start rounded-lg border-2 p-2 ${listClass(wideId === day.id)}`}>
        <PenStroke index={index} />
        <div className="flex shrink-0 items-center gap-1 pl-1">
          <h3 className="min-w-0 flex-1 break-words text-sm font-semibold text-foreground">
            {day.name}
          </h3>
          {state.unsentIds.has(day.id) && <UnsentMark />}
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={`${day.name} menüsü`}
            aria-expanded={menuId === day.id}
            onClick={() => toggleMenu(day.id)}>
            <MoreHorizontal className="size-4" />
          </button>
        </div>
        <div className="-m-1 min-h-0 space-y-2 overflow-y-auto overscroll-y-contain p-1">
          {menuId === day.id && (
            <WorkoutItemMenu
              name={day.name}
              nameLabel="Gün adı"
              nameMax={WORKOUT_LIMITS.dayNameMax}
              previousLabel="Sola"
              nextLabel="Sağa"
              onPrevious={index > 0 ? reorder(-1) : null}
              onNext={index < days.length - 1 ? reorder(1) : null}
              deleteWarning={
                exercises.length > 0
                  ? `${day.name}, ${exercises.length} hareket ve ${setCount} set silinecek.`
                  : `${day.name} silinecek.`
              }
              onRename={name => store.enqueue({ type: "putDay", day: { ...day, name } })}
              onDelete={() => store.enqueue({ type: "delete", kind: "day", id: day.id })}
              onClose={() => setMenuId(null)}
            />
          )}
          {exercises.length > 0 && <ul className="space-y-2">{exercises.map(renderCard)}</ul>}
          {adding === day.id ? (
            <WorkoutMoveForm
              onSubmit={(name, measure, firstSet) => {
                const id = crypto.randomUUID();
                store.enqueue({
                  type: "putExercise",
                  exercise: {
                    id,
                    dayId: day.id,
                    name,
                    measure,
                    position: nextPosition(exercises),
                  },
                });
                if (firstSet) {
                  store.enqueue({
                    type: "putSet",
                    set: {
                      ...firstSet,
                      id: crypto.randomUUID(),
                      exerciseId: id,
                      performedOn: localToday(),
                      position: 0,
                    },
                  });
                }
                setAdding(null);
              }}
              onCancel={() => setAdding(null)}
            />
          ) : (
            <Button
              type="button"
              variant="quiet"
              size="sm"
              className="w-full justify-start"
              onClick={() => openAdd(day.id)}>
              <Plus /> Hareket
            </Button>
          )}
        </div>
      </section>
    );
  }

  return (
    <BottomSheet title="Antrenman defteri" titleId="workout-board-title" twoStage className="graph-paper" onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <WorkoutStatus state={state} store={store} />
        {notebook.exercises.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full shrink-0 bg-card"
            onClick={onPaste}>
            Eski kayıtları yapıştır
          </Button>
        )}
        <div
          ref={boardRef}
          className="-mx-5 flex min-h-0 flex-1 snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto overscroll-x-contain px-5">
          {days.map(renderDay)}
          <div data-day="day" className={`self-start ${listClass(wideId === "day")}`}>
            {adding === "day" ? (
              <div className="rounded-lg border border-border bg-card p-2">
                <WorkoutNameForm
                  label="Gün adı"
                  maxLength={WORKOUT_LIMITS.dayNameMax}
                  submitLabel="Ekle"
                  onSubmit={name => {
                    store.enqueue({
                      type: "putDay",
                      day: { id: crypto.randomUUID(), name, position: nextPosition(days) },
                    });
                    setAdding(null);
                  }}
                  onCancel={() => setAdding(null)}
                />
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full justify-start border-dashed bg-card"
                onClick={() => openAdd("day")}>
                <Plus /> Liste
              </Button>
            )}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
