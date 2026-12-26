import { Plus, X } from "lucide-react";
import { useRef } from "react";
import { Field, NumberInput, Select } from "@/components/PersonalPlanFields";
import {
  DAILY_LIFE_OPTIONS,
  SPORT_LIMITS,
  SPORT_OPTIONS,
  TEMPO_LABELS,
  type ActivityDetail,
  type DailyLife,
  type Sport,
  type SportEntry,
  type SportTempo,
} from "@/lib/activityEnergy";
import { cn } from "@/lib/utils";

// "Sporlarımı gir": daily life without sport plus up to eight sport rows
// (src/lib/activityEnergy.ts). Out-of-range numbers are left as typed so the
// user sees them; validateProfile blocks Kaydet until they are fixed.
export function ActivityDetailFields({
  value,
  disabled,
  onChange,
  fieldClassName,
  sourceBadge,
  onSourceBadgeClick,
}: {
  value: ActivityDetail;
  disabled: boolean;
  onChange: (next: ActivityDetail) => void;
  fieldClassName?: string;
  sourceBadge?: string;
  onSourceBadgeClick?: () => void;
}) {
  // Stable row keys (the stored rows carry no id), so removing a middle row
  // does not hand its typed text to the next row's inputs.
  const nextKey = useRef(0);
  const keys = useRef<number[]>([]);
  while (keys.current.length < value.sports.length) keys.current.push(nextKey.current++);
  if (keys.current.length > value.sports.length)
    keys.current = keys.current.slice(0, value.sports.length);

  const daily =
    DAILY_LIFE_OPTIONS.find(option => option.value === value.daily) ??
    DAILY_LIFE_OPTIONS[0];

  function setRow(index: number, patch: Partial<SportEntry>) {
    onChange({
      ...value,
      sports: value.sports.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    });
  }

  return (
    <div className="space-y-3">
      <Field
        label="Sporsuz günün"
        sourceBadge={sourceBadge}
        onSourceBadgeClick={onSourceBadgeClick}>
        <Select
          className={fieldClassName}
          disabled={disabled}
          value={value.daily}
          onChange={event =>
            onChange({
              ...value,
              daily: (event.target as HTMLSelectElement).value as DailyLife,
            })
          }>
          {DAILY_LIFE_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </Field>
      <p className="-mt-2 text-[0.7rem] leading-snug text-muted-foreground">
        {daily.assumedDay}
      </p>

      <div className="space-y-2">
        <div className="text-xs text-muted-foreground">Sporların</div>
        {value.sports.length === 0 && (
          <p className="text-xs text-muted-foreground/80">Henüz spor eklenmedi.</p>
        )}
        {value.sports.map((row, index) => {
          const sport =
            SPORT_OPTIONS.find(option => option.value === row.sport) ??
            SPORT_OPTIONS[0];
          return (
            <div
              key={keys.current[index]}
              className="grid grid-cols-2 gap-2 rounded-md border border-border p-2">
              <Field label="Spor">
                <Select
                  className={fieldClassName}
                  disabled={disabled}
                  value={row.sport}
                  onChange={event =>
                    setRow(index, {
                      sport: (event.target as HTMLSelectElement).value as Sport,
                    })
                  }>
                  {SPORT_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tempo">
                <Select
                  className={fieldClassName}
                  disabled={disabled}
                  value={row.tempo}
                  onChange={event =>
                    setRow(index, {
                      tempo: (event.target as HTMLSelectElement).value as SportTempo,
                    })
                  }>
                  {(Object.keys(TEMPO_LABELS) as SportTempo[]).map(tempo => (
                    <option key={tempo} value={tempo}>
                      {TEMPO_LABELS[tempo]} · {sport.tempos[tempo].pace}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Gün / hafta">
                <NumberInput
                  className={cn("h-9 text-sm", fieldClassName)}
                  disabled={disabled}
                  value={row.sessionsPerWeek}
                  onChange={next => setRow(index, { sessionsPerWeek: next })}
                />
              </Field>
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Field label="Dk / seans">
                    <NumberInput
                      className={cn("h-9 text-sm", fieldClassName)}
                      disabled={disabled}
                      value={row.minutes}
                      onChange={next => setRow(index, { minutes: next })}
                    />
                  </Field>
                </div>
                {!disabled && (
                  <button
                    type="button"
                    aria-label={`${sport.label} satırını kaldır`}
                    onClick={() => {
                      keys.current = keys.current.filter((_, i) => i !== index);
                      onChange({
                        ...value,
                        sports: value.sports.filter((_, i) => i !== index),
                      });
                    }}
                    className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent active:bg-accent">
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {!disabled && value.sports.length < SPORT_LIMITS.maxRows && (
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                sports: [
                  ...value.sports,
                  { sport: "walk", tempo: "moderate", sessionsPerWeek: 3, minutes: 30 },
                ],
              })
            }
            className="flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-border p-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent active:bg-accent">
            <Plus className="size-3.5" />
            Spor ekle
          </button>
        )}
      </div>
    </div>
  );
}
