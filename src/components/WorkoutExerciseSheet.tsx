import { useEffect, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { SmoothPillTabs } from "@/components/ui/smooth-pill";
import { SeriesChart, formatDay, formatMeasure } from "@/components/SeriesChart";
import { WorkoutSetForm, type SetValues } from "@/components/WorkoutSetForm";
import { UnsentMark, WorkoutStatus } from "@/components/WorkoutStatus";
import { cn } from "@/lib/utils";
import { localToday } from "@/lib/weightLog";
import {
  describeSession,
  describeSet,
  formatDuration,
  nextPosition,
  prefillFor,
  progressPoints,
  recordOf,
  sessionsOf,
  type WorkoutExercise,
  type WorkoutNotebook,
  type WorkoutSeries,
  type WorkoutSession,
  type WorkoutSet,
} from "@/lib/workoutLog";
import type { WorkoutState, WorkoutStore } from "@/lib/workoutStore";

type Props = {
  state: WorkoutState;
  notebook: WorkoutNotebook;
  store: WorkoutStore;
  exercise: WorkoutExercise;
  dayName: string;
  onPaste: () => void;
  // To the board.
  onBack: () => void;
  // Closes the notebook.
  onClose: () => void;
};

const SERIES: Record<
  WorkoutSeries,
  { label: string; steps: number[]; format: (value: number) => string }
> = {
  reps: { label: "Tekrar", steps: [1, 2, 5, 10, 20, 50, 100, 200], format: v => String(v) },
  weight: {
    label: "Ağırlık",
    steps: [0.5, 1, 2, 5, 10, 20, 50, 100, 200],
    format: v => `${formatMeasure(v)} kg`,
  },
  time: {
    label: "Süre",
    steps: [1, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 18000],
    format: formatDuration,
  },
};

// Fits the chart's label column: 45 -> "45 sn", 90 -> "1:30".
function clock(seconds: number): string {
  if (seconds < 60) return `${seconds} sn`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function Progress({ sessions, measure }: { sessions: WorkoutSession[]; measure: "reps" | "time" }) {
  const [picked, setPicked] = useState<"reps" | "weight">("reps");
  const hasWeight = sessions.some(session => session.sets.some(set => set.weightKg !== null));
  const series: WorkoutSeries = measure === "time" ? "time" : hasWeight ? picked : "reps";
  const { label, steps, format } = SERIES[series];
  const points = progressPoints(sessions, series);
  const record = recordOf(points);
  const today = localToday();

  let body;
  if (!record || points.length < 2) {
    body = (
      <p className="text-xs text-muted-foreground">
        Gelişimini görmek için en az iki ayrı günde set kaydet.
      </p>
    );
  } else {
    const first = points[0].value;
    const last = points[points.length - 1].value;
    const change = `${last > first ? "+" : last < first ? "−" : ""}${format(Math.abs(last - first))}`;
    body = (
      <>
        <dl className="mb-2 space-y-0.5 text-xs text-muted-foreground">
          <div className="flex justify-between gap-3">
            <dt>Rekor</dt>
            <dd className="ledger text-foreground">
              {format(record.value)} · {formatDay(record.date, today)}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>Başlangıçtan beri</dt>
            <dd className="ledger text-foreground">
              {format(first)} → {format(last)} ({change})
            </dd>
          </div>
        </dl>
        <SeriesChart
          data={points}
          label={`${label} grafiği`}
          height={150}
          steps={steps}
          formatTick={series === "time" ? clock : formatMeasure}
          formatValue={format}
        />
      </>
    );
  }

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          Gelişim <span className="text-xs font-normal text-muted-foreground">(en iyi set)</span>
        </h3>
        {hasWeight && (
          <SmoothPillTabs
            surface="card"
            value={series}
            onChange={setPicked}
            items={[
              { value: "reps", label: SERIES.reps.label },
              { value: "weight", label: SERIES.weight.label },
            ]}
            itemClassName="px-2 py-1 text-xs"
          />
        )}
      </div>
      {body}
    </section>
  );
}

// One move: today's sets, its progress, and the past sessions.
export function WorkoutExerciseSheet({
  state,
  notebook,
  store,
  exercise,
  dayName,
  onPaste,
  onBack,
  onClose,
}: Props) {
  const today = localToday();
  const sessions = sessionsOf(notebook, exercise.id);
  const todaySets = sessions.find(session => session.date === today)?.sets ?? [];
  const past = sessions.filter(session => session.date !== today);
  // The open form: a new set on a date, or a set being edited. It shows inside
  // that date's session.
  const [form, setForm] = useState<{ date: string; editing: WorkoutSet | null } | null>(null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  // "Sil" asks for a second tap; the armed state resets after 3 s.
  const [armedId, setArmedId] = useState<string | null>(null);
  useEffect(() => {
    if (!armedId) return;
    const timer = window.setTimeout(() => setArmedId(null), 3000);
    return () => window.clearTimeout(timer);
  }, [armedId]);

  function openForm(date: string, editing: WorkoutSet | null) {
    setArmedId(null);
    setForm({ date, editing });
  }

  function save(values: SetValues) {
    const editing = form?.editing;
    const onDate = sessions.find(session => session.date === values.performedOn)?.sets ?? [];
    store.enqueue({
      type: "putSet",
      set: {
        ...values,
        id: editing?.id ?? crypto.randomUUID(),
        exerciseId: exercise.id,
        // An edited set keeps its place; a new or re-dated one goes last.
        position:
          editing?.performedOn === values.performedOn ? editing.position : nextPosition(onDate),
      },
    });
    setForm(null);
    if (values.performedOn !== today) setOpenDate(values.performedOn);
  }

  function renderForm(date: string, editing: WorkoutSet | null) {
    return (
      <WorkoutSetForm
        key={editing?.id ?? `new-${date}`}
        measure={exercise.measure}
        date={date}
        from={editing ?? prefillFor(sessions, date)}
        onSave={save}
        onCancel={() => setForm(null)}
      />
    );
  }

  function renderSets(date: string, sets: WorkoutSet[]) {
    const addingHere = form?.date === date && form.editing === null;
    return (
      <div className="space-y-2">
        {sets.length > 0 && (
          <ol className="space-y-1">
            {sets.map((set, index) =>
              form?.editing?.id === set.id ? (
                <li key={set.id}>{renderForm(date, set)}</li>
              ) : (
                <li key={set.id} className="flex items-center gap-3 text-sm">
                  <span className="ledger min-w-0 flex-1 text-foreground">
                    <span className="text-muted-foreground">{index + 1}.</span> {describeSet(set)}{" "}
                    {state.unsentIds.has(set.id) && <UnsentMark />}
                  </span>
                  <button
                    type="button"
                    className="shrink-0 py-1 text-xs text-muted-foreground underline hover:text-foreground"
                    onClick={() => openForm(date, set)}>
                    Düzenle
                  </button>
                  <button
                    type="button"
                    className="shrink-0 py-1 text-xs text-destructive underline"
                    onClick={() => {
                      if (armedId !== set.id) {
                        setArmedId(set.id);
                        return;
                      }
                      setArmedId(null);
                      store.enqueue({ type: "delete", kind: "set", id: set.id });
                    }}>
                    {armedId === set.id ? "Silmek için tekrar dokun" : "Sil"}
                  </button>
                </li>
              ),
            )}
          </ol>
        )}
        {addingHere ? (
          renderForm(date, null)
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => openForm(date, null)}>
            <Plus /> Set
          </Button>
        )}
      </div>
    );
  }

  return (
    <BottomSheet
      title={exercise.name}
      titleId="workout-exercise-title"
      twoStage
      onBack={onBack}
      backLabel="Antrenman defterine dön"
      onClose={onClose}>
      <p className="-mt-3 mb-4 ml-9 shrink-0 text-xs text-muted-foreground">{dayName}</p>
      <div className="-m-1 min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-1">
        <WorkoutStatus state={state} store={store} />
        <section>
          <h3 className="mb-2 text-sm font-semibold">Bugün</h3>
          {renderSets(today, todaySets)}
        </section>
        <Progress sessions={sessions} measure={exercise.measure} />
        <section>
          <h3 className="mb-2 text-sm font-semibold">Geçmiş</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mb-2 w-full"
            onClick={onPaste}>
            Eski kayıtları yapıştır
          </Button>
          {past.length === 0 ? (
            <p className="text-xs text-muted-foreground">Önceki günlerden kayıt yok</p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {past.map(session => {
                const open = openDate === session.date;
                return (
                  <li key={session.date}>
                    <button
                      type="button"
                      aria-expanded={open}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
                      onClick={() => {
                        setForm(null);
                        setOpenDate(open ? null : session.date);
                      }}>
                      <span className="ledger min-w-0 flex-1 text-foreground">
                        {formatDay(session.date, today)} · {describeSession(session.sets)}
                      </span>
                      <ChevronDown
                        className={cn(
                          "size-4 shrink-0 text-muted-foreground transition-transform",
                          open && "rotate-180",
                        )}
                      />
                    </button>
                    {open && (
                      <div className="px-3 pb-3">{renderSets(session.date, session.sets)}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </BottomSheet>
  );
}
