import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/PersonalPlanFields";
import { parseDecimal, sanitizeDecimal } from "@/lib/decimal";
import { localToday } from "@/lib/weightLog";
import { WORKOUT_LIMITS, type WorkoutMeasure, type WorkoutSet } from "@/lib/workoutLog";

export type SetValues = Pick<WorkoutSet, "performedOn" | "reps" | "weightKg" | "durationSec">;

type Props = {
  measure: WorkoutMeasure;
  date: string;
  // The values to start from: the set being edited, or the one to repeat.
  from: WorkoutSet | null;
  onSave: (values: SetValues) => void;
  onCancel: () => void;
};

const FIELD_CLASS = "h-9 text-sm";

function digits(text: string): string {
  return text.replace(/\D/g, "");
}

function inRange(value: number, [low, high]: readonly [number, number]): boolean {
  return Number.isFinite(value) && value >= low && value <= high;
}

function text(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value).replace(".", ",");
}

// One set: reps with an optional weight, or a duration. It opens filled in, so
// repeating a set is a tap on Kaydet.
export function WorkoutSetForm({ measure, date: initialDate, from, onSave, onCancel }: Props) {
  const today = localToday();
  const [date, setDate] = useState(initialDate);
  const [reps, setReps] = useState(text(from?.reps));
  const [weight, setWeight] = useState(text(from?.weightKg));
  const startSec = from?.durationSec ?? null;
  const [minutes, setMinutes] = useState(
    startSec === null || startSec < 60 ? "" : String(Math.floor(startSec / 60)),
  );
  const [seconds, setSeconds] = useState(
    startSec === null || (startSec >= 60 && startSec % 60 === 0) ? "" : String(startSec % 60),
  );
  const [errors, setErrors] = useState<string[]>([]);

  function save() {
    const found: string[] = [];
    // YYYY-MM-DD strings compare in date order.
    if (!date || date < "2000-01-01") found.push("Geçerli bir tarih seç.");
    else if (date > today) found.push("Gelecek bir tarih seçilemez.");

    const values: SetValues = { performedOn: date, reps: null, weightKg: null, durationSec: null };
    if (measure === "reps") {
      values.reps = reps === "" ? Number.NaN : Number(reps);
      if (!inRange(values.reps, WORKOUT_LIMITS.reps)) found.push("Tekrar 1–500 arasında olmalı.");
      if (weight.trim() !== "") {
        const kg = parseDecimal(weight);
        if (!inRange(kg, WORKOUT_LIMITS.weightKg)) found.push("Ağırlık 0–500 kg arasında olmalı.");
        // 0 kg is a set without a weight.
        values.weightKg = kg === 0 ? null : kg;
      }
    } else {
      values.durationSec = Number(minutes) * 60 + Number(seconds);
      if (!inRange(values.durationSec, WORKOUT_LIMITS.durationSec))
        found.push("Süre 1 saniye ile 10 saat arasında olmalı.");
    }
    setErrors(found);
    if (found.length === 0) onSave(values);
  }

  const numberField = (
    label: string,
    value: string,
    set: (value: string) => void,
    clean: (value: string) => string,
  ) => (
    <Field label={label}>
      <Input
        type="text"
        inputMode={clean === sanitizeDecimal ? "decimal" : "numeric"}
        autoComplete="off"
        className={FIELD_CLASS}
        value={value}
        onInput={(event: Event) => {
          const input = event.target as HTMLInputElement;
          const next = clean(input.value);
          // A refused character leaves the state as it was, so no render puts
          // the field back.
          input.value = next;
          set(next);
        }}
      />
    </Field>
  );

  return (
    <form
      className="space-y-3 rounded-md border border-border p-3"
      onSubmit={(event: Event) => {
        event.preventDefault();
        save();
      }}>
      <div className="grid grid-cols-2 gap-3">
        {measure === "reps" ? (
          <>
            {numberField("Tekrar", reps, setReps, digits)}
            {numberField("Ağırlık (kg, isteğe bağlı)", weight, setWeight, sanitizeDecimal)}
          </>
        ) : (
          <>
            {numberField("Dakika", minutes, setMinutes, digits)}
            {numberField("Saniye", seconds, setSeconds, digits)}
          </>
        )}
      </div>
      <Field label="Tarih">
        <Input
          type="date"
          className={FIELD_CLASS}
          value={date}
          min="2000-01-01"
          max={today}
          onInput={(event: Event) => setDate((event.target as HTMLInputElement).value)}
        />
      </Field>
      {errors.length > 0 && (
        <ul role="alert" className="space-y-0.5 text-xs text-signal">
          {errors.map(error => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
          Vazgeç
        </Button>
        <Button type="submit" className="flex-1">
          Kaydet
        </Button>
      </div>
    </form>
  );
}
