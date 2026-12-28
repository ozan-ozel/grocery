import { useMemo, useState } from "react";
import { PasteSheet } from "@/components/PasteSheet";
import { formatDay, formatMeasure } from "@/components/SeriesChart";
import { localToday } from "@/lib/weightLog";
import {
  formatDuration,
  type WorkoutExercise,
  type WorkoutNotebook,
  type WorkoutOp,
} from "@/lib/workoutLog";
import {
  parseWorkoutPaste,
  type PastedSet,
  type WorkoutPasteProblem,
  type WorkoutPasteRow,
} from "@/lib/workoutPaste";
import type { WorkoutStore } from "@/lib/workoutStore";

type Props = {
  notebook: WorkoutNotebook;
  store: WorkoutStore;
  // The move whose sheet this was opened from; null on the board, where the
  // lines name their moves.
  exercise: WorkoutExercise | null;
  onSaved: () => void;
  onBack: () => void;
  backLabel: string;
  onClose: () => void;
};

// Each set is a write of its own in the unsent queue.
const MAX_SETS = 300;

const PROBLEM_TEXT: Record<WorkoutPasteProblem, string> = {
  unreadable: "okunamadı",
  date: "tarih geçersiz",
  future: "gelecek bir tarih",
  noDate: "önce bir tarih yaz",
  noSets: "set yazılmamış",
  noMove: "hangi hareket olduğunu yaz",
  unknownMove: "bu hareket defterde yok",
  whichDay: "bu hareket birden çok günde var, gününü de yaz",
  range: "tekrar 1–500, ağırlık 0–500 kg, süre en çok 10 saat olmalı",
};

// "17 + 8 + 8 tekrar", "12 + 10 tekrar · 20 kg", "12×20 kg + 10×22,5 kg"
function describeSets(sets: PastedSet[]): string {
  if (sets[0].durationSec !== null)
    return sets.map(set => formatDuration(set.durationSec ?? 0)).join(" + ");
  const kg = sets[0].weightKg;
  if (sets.every(set => set.weightKg === kg))
    return `${sets.map(set => set.reps).join(" + ")} tekrar${kg === null ? "" : ` · ${formatMeasure(kg)} kg`}`;
  return sets
    .map(set =>
      set.weightKg === null ? `${set.reps}` : `${set.reps}×${formatMeasure(set.weightKg)} kg`,
    )
    .join(" + ");
}

function rowNote(row: WorkoutPasteRow, overwrite: boolean): string {
  if (row.kind === "new") return "yeni";
  if (row.kind === "same") return "zaten kayıtlı";
  return `${describeSets(row.current)} ${overwrite ? "yerine" : "kalır"}`;
}

// "Set yapıştır": past sets typed, pasted or dictated as lines. A day that has
// sets already changes only when the box for it is ticked.
export function WorkoutPasteSheet({
  notebook,
  store,
  exercise,
  onSaved,
  onBack,
  backLabel,
  onClose,
}: Props) {
  const today = localToday();
  const [text, setText] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const { rows, problems } = useMemo(
    () => parseWorkoutPaste(text, notebook, today, exercise),
    [text, notebook, today, exercise],
  );
  const replaceCount = rows.filter(row => row.kind === "replace").length;
  const isSaved = (row: WorkoutPasteRow) =>
    row.kind === "new" || (row.kind === "replace" && overwrite);
  const toSave = rows.filter(isSaved);
  const tooMany = toSave.reduce((sum, row) => sum + row.sets.length, 0) > MAX_SETS;
  const timed = exercise?.measure === "time";

  function save() {
    const ops = toSave.flatMap((row): WorkoutOp[] => [
      ...row.current.map(set => ({ type: "delete" as const, kind: "set" as const, id: set.id })),
      ...row.sets.map((set, position) => ({
        type: "putSet" as const,
        set: {
          ...set,
          id: crypto.randomUUID(),
          exerciseId: row.exercise.id,
          performedOn: row.date,
          position,
        },
      })),
    ]);
    store.enqueue(...ops);
    onSaved();
  }

  return (
    <PasteSheet
      title={exercise ? `${exercise.name}: yapıştır` : "Set yapıştır"}
      titleId="workout-paste-title"
      hint={
        exercise
          ? "Her satıra bir tarih ve o günün setleri. Tarihsiz satır bir sonraki hafta sayılır, “boş” o haftayı atlar."
          : "Hareketin adı, tarih ve o günün setleri. Klavyenin mikrofonuyla da söyleyebilirsin. Tarihsiz satır bir sonraki hafta sayılır, “boş” o haftayı atlar."
      }
      placeholder={
        timed
          ? "21.12 1 dk 30 sn\n14 Aralık 45 + 40 sn\n07.12 3 x 45 sn"
          : exercise
            ? "21.12 17 + 8 + 8\n14 Aralık 12 artı 9\n07.12 3x8 20 kg"
            : "Şınav\n21.12 17 + 8 + 8\n28 Aralık şınav 12 artı 9"
      }
      text={text}
      onText={setText}
      problems={problems.map(({ problem, text: said }) => ({
        text: said,
        reason: PROBLEM_TEXT[problem],
      }))}
      lines={rows.map(row => ({
        text: `${exercise ? "" : `${row.exercise.name} · `}${formatDay(row.date, today)} · ${describeSets(row.sets)}`,
        note: rowNote(row, overwrite),
        saved: isSaved(row),
      }))}
      overwrite={
        replaceCount > 0
          ? {
              label: `Kayıtlı ${replaceCount} günün setlerini değiştir`,
              checked: overwrite,
              onChange: setOverwrite,
            }
          : null
      }
      message={
        tooMany && (
          <p role="alert" className="text-xs text-signal">
            Tek seferde en fazla {MAX_SETS} set eklenebilir. Listeyi bölerek yapıştır.
          </p>
        )
      }
      saveLabel={toSave.length > 0 ? `${toSave.length} günü kaydet` : "Kaydet"}
      canSave={toSave.length > 0 && !tooMany}
      onSave={save}
      onBack={onBack}
      backLabel={backLabel}
      onClose={onClose}
    />
  );
}
