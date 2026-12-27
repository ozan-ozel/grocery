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
  // Inside a card that already has a border.
  unframed?: boolean;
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

export type SetAmount = Omit<SetValues, "performedOn">;

// The number fields of a set, reps with an optional weight or a duration, and
// their check. Shared by the set form and a new move's first set.
export function useSetAmount(measure: WorkoutMeasure, from: WorkoutSet | null) {
  const [reps, setReps] = useState(text(from?.reps));
  const [weight, setWeight] = useState(text(from?.weightKg));
  const startSec = from?.durationSec ?? null;
  const [minutes, setMinutes] = useState(
    startSec === null || startSec < 60 ? "" : String(Math.floor(startSec / 60)),
  );
  const [seconds, setSeconds] = useState(
    startSec === null || (startSec >= 60 && startSec % 60 === 0) ? "" : String(startSec % 60),
  );

  const empty =
    measure === "reps" ? reps === "" && weight.trim() === "" : minutes === "" && seconds === "";

  function read(): { values: SetAmount; errors: string[] } {
    const found: string[] = [];
    const values: SetAmount = { reps: null, weightKg: null, durationSec: null };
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
    return { values, errors: found };
  }

  const numberField = (
    label: string,
    value: string,
    set: (value: string) => void,
    clean: (value: string) => string,
    placeholder?: string,
  ) => (
    <Field label={label}>
      <Input
        type="text"
        inputMode={clean === sanitizeDecimal ? "decimal" : "numeric"}
        autoComplete="off"
        placeholder={placeholder}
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

  const fields = (
    <div className="grid grid-cols-2 gap-3">
      {measure === "reps" ? (
        <>
          {numberField("Tekrar", reps, setReps, digits)}
          {numberField("Ağırlık (kg)", weight, setWeight, sanitizeDecimal, "isteğe bağlı")}
        </>
      ) : (
        <>
          {numberField("Dakika", minutes, setMinutes, digits)}
          {numberField("Saniye", seconds, setSeconds, digits)}
        </>
      )}
    </div>
  );

  return { fields, empty, read };
}

export function SetErrors({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <ul role="alert" className="space-y-0.5 text-xs text-signal">
      {errors.map(error => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}

// One set. It opens filled in, so repeating a set is a tap on Kaydet.
export function WorkoutSetForm({
  measure,
  date: initialDate,
  from,
  onSave,
  onCancel,
  unframed,
}: Props) {
  const today = localToday();
  const [date, setDate] = useState(initialDate);
  const [errors, setErrors] = useState<string[]>([]);
  const amount = useSetAmount(measure, from);

  function save() {
    const found: string[] = [];
    // YYYY-MM-DD strings compare in date order.
    if (!date || date < "2000-01-01") found.push("Geçerli bir tarih seç.");
    else if (date > today) found.push("Gelecek bir tarih seçilemez.");
    const { values, errors: amountErrors } = amount.read();
    found.push(...amountErrors);
    setErrors(found);
    if (found.length === 0) onSave({ performedOn: date, ...values });
  }

  return (
    <form
      className={unframed ? "space-y-3 p-2" : "space-y-3 rounded-md border border-border p-3"}
      onSubmit={(event: Event) => {
        event.preventDefault();
        save();
      }}>
      {amount.fields}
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
      <SetErrors errors={errors} />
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
