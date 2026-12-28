import { useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/PersonalPlanFields";
import { formatDay, formatMeasure } from "@/components/WeightChart";
import { parseDecimal, sanitizeDecimal } from "@/lib/decimal";
import type { PlanSlot } from "@/lib/mealPersonalization";
import {
  localToday,
  saveWeightEntry,
  WAIST_RANGE,
  WEIGHT_RANGE,
  type WeightEntry,
  type WeightWriteResult,
} from "@/lib/weightLog";

type Props = {
  plan: PlanSlot;
  // The plan's log, for the "a record exists on this date" notice.
  entries: WeightEntry[];
  // Set to edit that entry; left out for a new one.
  editing?: WeightEntry;
  onSaved: (result: WeightWriteResult) => void;
  // Set when it was opened from the history.
  onBack?: () => void;
  onClose: () => void;
};

const FIELD_CLASS = "h-9 text-sm";

function decimalText(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value).replace(".", ",");
}

function inRange(value: number, [low, high]: readonly [number, number]): boolean {
  return Number.isFinite(value) && value >= low && value <= high;
}

// "Kilo kaydı": one dated measurement for the plan. A date that already has an
// entry is overwritten by the server (one entry per plan per day).
export function WeightEntrySheet({ plan, entries, editing, onSaved, onBack, onClose }: Props) {
  const today = localToday();
  const [date, setDate] = useState(editing?.measuredOn ?? today);
  const [weightText, setWeightText] = useState(decimalText(editing?.weightKg));
  const [waistText, setWaistText] = useState(decimalText(editing?.waistCm));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // Set after the first Kaydet onto a date that already has an entry: the
  // second tap ("Üzerine yaz") replaces it, so one is never lost by accident.
  const [confirming, setConfirming] = useState(false);

  const existing = entries.find(
    entry => entry.measuredOn === date && entry.id !== editing?.id,
  );
  const overwrites = existing !== undefined;

  async function save() {
    const weightKg = parseDecimal(weightText);
    const waistEmpty = waistText.trim() === "";
    const waistCm = waistEmpty ? null : parseDecimal(waistText);
    const found: string[] = [];
    if (!inRange(weightKg, WEIGHT_RANGE)) found.push("Kilo 35–300 kg arasında olmalı.");
    if (waistCm !== null && !inRange(waistCm, WAIST_RANGE))
      found.push("Bel 40–250 cm arasında olmalı.");
    // YYYY-MM-DD strings compare in date order.
    if (date > today) found.push("Gelecek bir tarih seçilemez.");
    setErrors(found);
    setFailed(false);
    if (found.length > 0) return;
    if (overwrites && !confirming) {
      setConfirming(true);
      return;
    }

    setSaving(true);
    try {
      const result = await saveWeightEntry({
        id: editing?.id,
        plan,
        measuredOn: date,
        weightKg,
        // An empty waist clears it when editing or when overwriting another
        // entry on this date (the whole record is replaced); a new entry on a
        // free date leaves it out.
        ...(waistCm !== null ? { waistCm } : editing || overwrites ? { waistCm: null } : {}),
      });
      onSaved(result);
    } catch {
      // The server's text is English; the values stay for another try.
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      title="Kilo kaydı"
      titleId="weight-entry-title"
      onBack={onBack}
      backLabel="Kilo geçmişine dön"
      onClose={onClose}>
      <div className="-m-1 min-h-0 space-y-3 overflow-y-auto overscroll-contain p-1">
        <Field label="Tarih">
          <Input
            type="date"
            className={FIELD_CLASS}
            value={date}
            min="2000-01-01"
            max={today}
            onInput={(event: Event) => {
              setDate((event.target as HTMLInputElement).value);
              setConfirming(false);
            }}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Kilo (kg)">
            <Input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className={FIELD_CLASS}
              value={weightText}
              onInput={(event: Event) =>
                setWeightText(sanitizeDecimal((event.target as HTMLInputElement).value))
              }
            />
          </Field>
          <Field label="Bel (cm, isteğe bağlı)">
            <Input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className={FIELD_CLASS}
              value={waistText}
              onInput={(event: Event) =>
                setWaistText(sanitizeDecimal((event.target as HTMLInputElement).value))
              }
            />
          </Field>
        </div>
        {existing && !confirming && (
          <p role="status" className="text-xs text-muted-foreground">
            Bu tarihte bir kayıt var, üzerine yazılacak
          </p>
        )}
        {existing && confirming && (
          <p role="alert" className="text-sm text-foreground">
            {formatDay(existing.measuredOn, today)} için{" "}
            <span className="ledger font-semibold">{formatMeasure(existing.weightKg)} kg</span>{" "}
            kaydın var. Üzerine yazılsın mı? Eski kayıt silinir.
          </p>
        )}
        {errors.length > 0 && (
          <ul role="alert" className="space-y-0.5 text-xs text-signal">
            {errors.map(error => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}
        {failed && (
          <p role="alert" className="text-xs text-destructive">
            Kaydedilemedi. Bağlantını kontrol edip tekrar dene.
          </p>
        )}
        {confirming && existing ? (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              disabled={saving}
              onClick={() => setConfirming(false)}>
              Vazgeç
            </Button>
            <Button type="button" className="flex-1" disabled={saving} onClick={save}>
              Üzerine yaz
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            className="w-full"
            disabled={saving || date === ""}
            onClick={save}>
            Kaydet
          </Button>
        )}
      </div>
    </BottomSheet>
  );
}
