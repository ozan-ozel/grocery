// "Antrenman defteri": training days (lists), moves (cards) and dated sets, one
// notebook per plan (api/personal-plan.ts, exposed as /api/workouts by a
// vercel.json rewrite). Nothing here feeds energy or macros.
//
// This file is the model: types, the requests, and pure helpers. The unsent
// queue and the device copy live in workoutStore.ts.
import type { PlanSlot } from "./mealPersonalization";
import { apiFetch } from "@/lib/apiFetch";

export type WorkoutMeasure = "reps" | "time";
export type WorkoutDay = { id: string; name: string; position: number };
export type WorkoutExercise = {
  id: string;
  dayId: string;
  name: string;
  measure: WorkoutMeasure;
  position: number;
};
export type WorkoutSet = {
  id: string;
  exerciseId: string;
  performedOn: string; // device-local YYYY-MM-DD
  position: number;
  reps: number | null;
  weightKg: number | null;
  durationSec: number | null;
};
// Flat: a move finds its day by dayId, a set its move by exerciseId.
export type WorkoutNotebook = {
  days: WorkoutDay[];
  exercises: WorkoutExercise[];
  sets: WorkoutSet[];
};

// Same limits as WORKOUT_LIMITS in api/personal-plan.ts.
export const WORKOUT_LIMITS = {
  dayNameMax: 40,
  exerciseNameMax: 60,
  reps: [1, 500],
  weightKg: [0, 500],
  durationSec: [1, 36000],
} as const;

// One write, as the user made it. Puts carry the whole row and the ids come
// from the device, so sending one twice changes nothing.
export type WorkoutOp =
  | { type: "putDay"; day: WorkoutDay }
  | { type: "putExercise"; exercise: WorkoutExercise }
  | { type: "putSet"; set: WorkoutSet }
  | { type: "orderDays"; ids: string[] }
  | { type: "orderExercises"; dayId: string; ids: string[] }
  | { type: "delete"; kind: "day" | "exercise" | "set"; id: string };

// ---------------------------------------------------------------------------
// Requests

type SetRow = {
  id: string;
  exercise_id: string;
  performed_on: string;
  position: number;
  reps: number | null;
  weight_kg: number | null;
  duration_sec: number | null;
};
type ExerciseRow = {
  id: string;
  day_id: string;
  name: string;
  measure: WorkoutMeasure;
  position: number;
};

// The container a write changed; it replaces the same part of the notebook.
export type WorkoutContainer =
  | { days: WorkoutDay[] }
  | { exercises: WorkoutExercise[] }
  | { exerciseId: string; sets: WorkoutSet[] };

// The server read the request and refused it, so sending it again is pointless
// (its day or move was deleted on another device). Every other failure (no
// connection, 401, 409, 5xx, a platform error page) is worth another try.
export class WorkoutRejectedError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// A write that never answers would hold up the ones behind it.
const WRITE_TIMEOUT_MS = 15_000;

function setFromRow(row: SetRow): WorkoutSet {
  return {
    id: row.id,
    exerciseId: row.exercise_id,
    performedOn: row.performed_on,
    position: row.position,
    reps: row.reps,
    weightKg: row.weight_kg,
    durationSec: row.duration_sec,
  };
}

function exerciseFromRow(row: ExerciseRow): WorkoutExercise {
  return {
    id: row.id,
    dayId: row.day_id,
    name: row.name,
    measure: row.measure,
    position: row.position,
  };
}

async function request<T>(query: string, init: RequestInit): Promise<T> {
  const baseUrl = import.meta.env.VITE_API_BASE ?? "";
  const res = await apiFetch(`${baseUrl}/api/workouts${query}`, {
    ...init,
    headers: { "content-type": "application/json" },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    // Only this API answers { error: "text" }; a 404 without it means the
    // endpoint is missing, not the row.
    if ((res.status === 400 || res.status === 404) && typeof body?.error === "string") {
      throw new WorkoutRejectedError(res.status, body.error);
    }
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchNotebook(plan: PlanSlot): Promise<WorkoutNotebook> {
  const body = await request<{
    days: (WorkoutDay & { exercises: (ExerciseRow & { sets: SetRow[] })[] })[];
  }>(`?plan=${plan}`, { method: "GET" });
  const exercises = body.days.flatMap(day => day.exercises);
  return {
    days: body.days.map(({ id, name, position }) => ({ id, name, position })),
    exercises: exercises.map(exerciseFromRow),
    sets: exercises.flatMap(exercise => exercise.sets.map(setFromRow)),
  };
}

export async function clearPlanTwoNotebook(): Promise<void> {
  await request<{ ok: true }>("?plan=2", { method: "DELETE" });
}

function opBody(plan: PlanSlot, op: Exclude<WorkoutOp, { type: "delete" }>): object {
  switch (op.type) {
    case "putDay":
      return { kind: "day", plan, ...op.day };
    case "putExercise": {
      const { dayId, ...rest } = op.exercise;
      return { kind: "exercise", ...rest, day_id: dayId };
    }
    case "putSet":
      return {
        kind: "set",
        id: op.set.id,
        exercise_id: op.set.exerciseId,
        performed_on: op.set.performedOn,
        position: op.set.position,
        reps: op.set.reps,
        weight_kg: op.set.weightKg,
        duration_sec: op.set.durationSec,
      };
    case "orderDays":
      return { kind: "order", of: "day", plan, ids: op.ids };
    case "orderExercises":
      return { kind: "order", of: "exercise", day_id: op.dayId, ids: op.ids };
  }
}

export async function sendOp(plan: PlanSlot, op: WorkoutOp): Promise<WorkoutContainer> {
  const signal = AbortSignal.timeout(WRITE_TIMEOUT_MS);
  const body = await request<
    { days: WorkoutDay[] } | { exercises: ExerciseRow[] } | { exercise_id: string; sets: SetRow[] }
  >(
    op.type === "delete" ? `?kind=${op.kind}&id=${encodeURIComponent(op.id)}` : "",
    op.type === "delete"
      ? { method: "DELETE", signal }
      : { method: "PUT", signal, body: JSON.stringify(opBody(plan, op)) },
  );
  if ("days" in body) return body;
  if ("exercises" in body) return { exercises: body.exercises.map(exerciseFromRow) };
  return { exerciseId: body.exercise_id, sets: body.sets.map(setFromRow) };
}

// ---------------------------------------------------------------------------
// The notebook after a write

function put<T extends { id: string }>(rows: T[], row: T): T[] {
  return rows.some(r => r.id === row.id)
    ? rows.map(r => (r.id === row.id ? row : r))
    : [...rows, row];
}

function without<T extends { id: string }>(rows: T[], id: string): T[] {
  return rows.filter(r => r.id !== id);
}

function byPosition<T extends { position: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.position - b.position);
}

// Positions follow `ids`; rows it doesn't name keep their order after it.
function reposition<T extends { id: string; position: number }>(rows: T[], ids: string[]): T[] {
  const rank = (id: string) => (ids.includes(id) ? ids.indexOf(id) : ids.length);
  return byPosition(rows)
    .sort((a, b) => rank(a.id) - rank(b.id))
    .map((row, position) => ({ ...row, position }));
}

// Drops moves without a day and sets without a move (their parent is gone).
export function pruneOrphans(notebook: WorkoutNotebook): WorkoutNotebook {
  const dayIds = new Set(notebook.days.map(day => day.id));
  const exercises = notebook.exercises.filter(exercise => dayIds.has(exercise.dayId));
  const exerciseIds = new Set(exercises.map(exercise => exercise.id));
  return {
    days: notebook.days,
    exercises,
    sets: notebook.sets.filter(set => exerciseIds.has(set.exerciseId)),
  };
}

export function applyOp(notebook: WorkoutNotebook, op: WorkoutOp): WorkoutNotebook {
  const { days, exercises, sets } = notebook;
  switch (op.type) {
    case "putDay":
      return { ...notebook, days: put(days, op.day) };
    case "putExercise":
      return { ...notebook, exercises: put(exercises, op.exercise) };
    case "putSet":
      return { ...notebook, sets: put(sets, op.set) };
    case "orderDays":
      return { ...notebook, days: reposition(days, op.ids) };
    case "orderExercises":
      return {
        ...notebook,
        exercises: [
          ...exercises.filter(exercise => exercise.dayId !== op.dayId),
          ...reposition(
            exercises.filter(exercise => exercise.dayId === op.dayId),
            op.ids,
          ),
        ],
      };
    case "delete":
      if (op.kind === "day") return { ...notebook, days: without(days, op.id) };
      if (op.kind === "exercise") return { ...notebook, exercises: without(exercises, op.id) };
      return { ...notebook, sets: without(sets, op.id) };
  }
}

export function applyContainer(
  notebook: WorkoutNotebook,
  container: WorkoutContainer,
): WorkoutNotebook {
  if ("days" in container) return { ...notebook, days: container.days };
  if ("exercises" in container) return { ...notebook, exercises: container.exercises };
  return {
    ...notebook,
    sets: [
      ...notebook.sets.filter(set => set.exerciseId !== container.exerciseId),
      ...container.sets,
    ],
  };
}

// ---------------------------------------------------------------------------
// Reading the notebook

export function daysInOrder(notebook: WorkoutNotebook): WorkoutDay[] {
  return byPosition(notebook.days);
}

export function exercisesOf(notebook: WorkoutNotebook, dayId: string): WorkoutExercise[] {
  return byPosition(notebook.exercises.filter(exercise => exercise.dayId === dayId));
}

const firstLetters = (text: string, count: number) =>
  [...text].slice(0, count).join("").toLocaleUpperCase("tr-TR");

// Three-letter labels for the closed card: "Squat" is SQU. Two moves of a day
// that would read the same take their last word in ("Barbell row" / "Barbell
// curl": BRO, BCU).
export function shortNames(names: string[]): string[] {
  const plain = names.map(name => firstLetters(name.trim(), 3));
  return names.map((name, i) => {
    const words = name.trim().split(/\s+/);
    if (words.length < 2 || plain.indexOf(plain[i]) === plain.lastIndexOf(plain[i])) return plain[i];
    return firstLetters(words[0], 1) + firstLetters(words[words.length - 1], 2);
  });
}

const WEEKDAYS: Record<string, string> = {
  pazartesi: "PZT",
  salı: "SAL",
  çarşamba: "ÇAR",
  perşembe: "PER",
  cuma: "CUM",
  cumartesi: "CMT",
  pazar: "PAZ",
};

// The same for day names; weekdays take their usual short form (Pazartesi and
// Pazar would both be PAZ).
export function shortDayNames(names: string[]): string[] {
  const short = shortNames(names);
  return names.map((name, i) => WEEKDAYS[name.trim().toLocaleLowerCase("tr-TR")] ?? short[i]);
}

// The position that puts a new row last.
export function nextPosition(rows: { position: number }[]): number {
  return rows.reduce((max, row) => Math.max(max, row.position + 1), 0);
}

export type WorkoutSession = { date: string; sets: WorkoutSet[] };

// A move's sets grouped by date, newest date first, sets in the order done.
export function sessionsOf(notebook: WorkoutNotebook, exerciseId: string): WorkoutSession[] {
  const byDate = new Map<string, WorkoutSet[]>();
  for (const set of notebook.sets) {
    if (set.exerciseId !== exerciseId) continue;
    byDate.set(set.performedOn, [...(byDate.get(set.performedOn) ?? []), set]);
  }
  return [...byDate]
    .map(([date, sets]) => ({ date, sets: byPosition(sets) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

// The day's best single set: most reps (the heavier one on a tie), or longest.
export function bestSet(sets: WorkoutSet[]): WorkoutSet {
  const score = (set: WorkoutSet) => set.reps ?? set.durationSec ?? 0;
  return sets.reduce((best, set) =>
    score(set) > score(best) ||
    (score(set) === score(best) && (set.weightKg ?? 0) > (best.weightKg ?? 0))
      ? set
      : best,
  );
}

// 82.5 -> "82,5".
function decimal(value: number): string {
  return value.toLocaleString("tr-TR", { maximumFractionDigits: 2, useGrouping: false });
}

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest} sn`;
  return rest === 0 ? `${minutes} dk` : `${minutes} dk ${rest} sn`;
}

// "12 tekrar · 60 kg", "45 sn"
export function describeSet(set: WorkoutSet): string {
  if (set.durationSec !== null) return formatDuration(set.durationSec);
  return `${set.reps} tekrar${set.weightKg !== null ? ` · ${decimal(set.weightKg)} kg` : ""}`;
}

// "10×55 kg", "10 tekrar", "45 sn"
function describeBest(sets: WorkoutSet[]): string {
  const best = bestSet(sets);
  if (best.durationSec !== null) return formatDuration(best.durationSec);
  return best.weightKg !== null ? `${best.reps}×${decimal(best.weightKg)} kg` : `${best.reps} tekrar`;
}

// A history row: "3 set · en iyi 10×55 kg"
export function describeSession(sets: WorkoutSet[]): string {
  return `${sets.length} set · en iyi ${describeBest(sets)}`;
}

// The card's one line. Equal sets read as "4×12 @60kg" / "3 × 45 sn"; mixed
// ones as the history row does.
export function summarizeSession(sets: WorkoutSet[]): string {
  const [first] = sets;
  const equal = sets.every(
    set =>
      set.reps === first.reps &&
      set.weightKg === first.weightKg &&
      set.durationSec === first.durationSec,
  );
  if (!equal) return describeSession(sets);
  if (first.durationSec !== null) return `${sets.length} × ${formatDuration(first.durationSec)}`;
  const weight = first.weightKg !== null ? ` @${decimal(first.weightKg)}kg` : "";
  return `${sets.length}×${first.reps}${weight}`;
}

export type WorkoutSeries = "reps" | "weight" | "time";
export type ProgressPoint = { id: string; date: string; value: number };

// One point per session date, oldest first: the most reps in one set, the
// longest set, or the heaviest kg (dates without any kg have no weight point).
export function progressPoints(sessions: WorkoutSession[], series: WorkoutSeries): ProgressPoint[] {
  return sessions
    .flatMap(({ date, sets }) => {
      const values = sets.flatMap(set => {
        const value =
          series === "reps" ? set.reps : series === "weight" ? set.weightKg : set.durationSec;
        return value === null ? [] : [value];
      });
      return values.length === 0 ? [] : [{ id: date, date, value: Math.max(...values) }];
    })
    .reverse();
}

// The best point; on a tie the first time it was reached.
export function recordOf(points: ProgressPoint[]): ProgressPoint | null {
  return points.reduce<ProgressPoint | null>(
    (best, point) => (best === null || point.value > best.value ? point : best),
    null,
  );
}

// What "+ Set" starts from: the last set of that date, else the first set of
// the session before it (or of the latest one, when it is the earliest date).
export function prefillFor(sessions: WorkoutSession[], date: string): WorkoutSet | null {
  const same = sessions.find(session => session.date === date);
  if (same) return same.sets[same.sets.length - 1];
  const from = sessions.find(session => session.date < date) ?? sessions[0];
  return from?.sets[0] ?? null;
}

// The latest date with a set, and the day it belongs to (the one with the most
// sets, when two were trained).
export function latestTraining(notebook: WorkoutNotebook): { date: string; dayName: string } | null {
  const date = notebook.sets.reduce(
    (max, set) => (set.performedOn > max ? set.performedOn : max),
    "",
  );
  if (!date) return null;
  const dayOf = new Map(notebook.exercises.map(exercise => [exercise.id, exercise.dayId]));
  const counts = new Map<string, number>();
  for (const set of notebook.sets) {
    const dayId = set.performedOn === date ? dayOf.get(set.exerciseId) : undefined;
    if (dayId) counts.set(dayId, (counts.get(dayId) ?? 0) + 1);
  }
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  const day = notebook.days.find(d => d.id === top?.[0]);
  return day ? { date, dayName: day.name } : null;
}
