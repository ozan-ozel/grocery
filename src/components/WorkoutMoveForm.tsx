import { useState } from "react";
import { SmoothPillTabs } from "@/components/ui/smooth-pill";
import { WorkoutNameForm } from "@/components/WorkoutNameForm";
import { SetErrors, useSetAmount, type SetAmount } from "@/components/WorkoutSetForm";
import { WORKOUT_LIMITS, type WorkoutMeasure } from "@/lib/workoutLog";

const MEASURES: { value: WorkoutMeasure; label: string }[] = [
  { value: "reps", label: "Tekrar" },
  { value: "time", label: "Süre" },
];

type Props = {
  // `firstSet` is null when its fields were left empty.
  onSubmit: (name: string, measure: WorkoutMeasure, firstSet: SetAmount | null) => void;
  onCancel: () => void;
};

// "+ Hareket": the move's name, how it is measured, and today's first set.
export function WorkoutMoveForm({ onSubmit, onCancel }: Props) {
  const [measure, setMeasure] = useState<WorkoutMeasure>("reps");
  const [errors, setErrors] = useState<string[]>([]);
  const amount = useSetAmount(measure, null);

  return (
    <WorkoutNameForm
      label="Hareket adı"
      maxLength={WORKOUT_LIMITS.exerciseNameMax}
      submitLabel="Ekle"
      onSubmit={name => {
        if (amount.empty) return onSubmit(name, measure, null);
        const { values, errors: found } = amount.read();
        setErrors(found);
        if (found.length === 0) onSubmit(name, measure, values);
      }}
      onCancel={onCancel}>
      <SmoothPillTabs
        surface="card"
        value={measure}
        onChange={next => {
          setErrors([]);
          setMeasure(next);
        }}
        items={MEASURES}
        className="flex"
        itemClassName="flex-1"
      />
      <p className="pt-1 text-xs text-muted-foreground">Bugünkü ilk set (boş bırakabilirsin)</p>
      {amount.fields}
      <SetErrors errors={errors} />
    </WorkoutNameForm>
  );
}
