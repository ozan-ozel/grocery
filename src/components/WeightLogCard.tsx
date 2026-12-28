import { useEffect, useRef, useState } from "react";
import { cancelPress, flashPress, pressOnInnerControl } from "@/lib/pressFlash";
import { Button } from "@/components/ui/button";
import { WeightChart, formatDay, formatMeasure } from "@/components/WeightChart";
import { WeightEntrySheet } from "@/components/WeightEntrySheet";
import { WeightHistorySheet } from "@/components/WeightHistorySheet";
import { WeightPasteSheet } from "@/components/WeightPasteSheet";
import { WEIGHT_CHART_ROW_HEIGHT, WeightLogSkeleton } from "@/components/WeightLogSkeleton";
import type { PlanSlot } from "@/lib/mealPersonalization";
import {
  fetchWeightEntries,
  localToday,
  relativeDay,
  type WeightEntry,
  type WeightWriteResult,
} from "@/lib/weightLog";

type Props = {
  plan: PlanSlot;
  // The plan's current weight, shown for reference while the log is empty.
  planWeightKg: number;
  // Every write returns the plan's new values; the caller stores them.
  onMeasured: (weightKg: number, waistCm: number | null) => void;
  // The plan's entries each time they load or change, so the profile's Kaydet
  // can ask before it replaces today's entry.
  onEntries?: (entries: WeightEntry[]) => void;
};

const RECENT_DAYS = 30;
// Earlier entries listed beside the chart, newest first, under the latest one
// (four rows fill WEIGHT_CHART_ROW_HEIGHT).
const PREVIOUS_COUNT = 4;

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / 86_400_000;
}

// "Kilo takibi" on Kişisel Plan: the plan's latest entry, the few before it
// beside a small chart of the last 30 days, and the entry button. Tapping
// anywhere on the card (title included) but its own buttons opens the history.
export function WeightLogCard({ plan, planWeightKg, onMeasured, onEntries }: Props) {
  // null while loading.
  const [entries, setEntries] = useState<WeightEntry[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [sheet, setSheet] = useState<"entry" | "history" | "paste" | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const historyRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    setEntries(null);
    setLoadFailed(false);
    fetchWeightEntries(plan).then(
      list => {
        if (!cancelled) setEntries(list);
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [plan, reload]);

  useEffect(() => {
    if (entries) onEntries?.(entries);
  }, [entries]);

  function applyResult(result: WeightWriteResult) {
    setEntries(result.entries);
    setLoadFailed(false);
    onMeasured(result.planWeightKg, result.planWaistCm);
  }

  const today = localToday();
  // YYYY-MM-DD strings sort in date order; newest first.
  const byDate = [...(entries ?? [])].sort((a, b) => b.measuredOn.localeCompare(a.measuredOn));
  const latest = byDate[0] ?? null;
  const previous = byDate.slice(1, 1 + PREVIOUS_COUNT);
  const recent = (entries ?? []).filter(
    entry => dayNumber(today) - dayNumber(entry.measuredOn) <= RECENT_DAYS,
  );

  return (
    <section
      ref={cardRef as never}
      className={`rounded-lg border border-border p-3 ${latest ? "cursor-pointer" : ""}`}
      onPointerDown={event => {
        if (latest && !pressOnInnerControl(event, historyRef.current)) flashPress(cardRef.current);
      }}
      onPointerCancel={() => cancelPress(cardRef.current)}
      onClick={event => {
        if (latest && !pressOnInnerControl(event, historyRef.current)) setSheet("history");
      }}>
      <h2 className="text-sm font-semibold">Kilo takibi</h2>
      {loadFailed ? (
        <p className="mt-2 text-xs text-destructive">
          Kayıtlar yüklenemedi.{" "}
          <button type="button" className="underline" onClick={() => setReload(n => n + 1)}>
            Tekrar dene
          </button>
        </p>
      ) : entries === null ? (
        <WeightLogSkeleton />
      ) : latest ? (
        // The card's own click opens the history; this button is its
        // keyboard / screen-reader handle.
        <button
          ref={historyRef}
          type="button"
          className="mt-2 block w-full rounded-md text-left">
          <p className="text-sm">
            <span className="ledger text-lg font-semibold text-foreground">
              {formatMeasure(latest.weightKg)} kg
            </span>
            <span className="text-muted-foreground"> · {relativeDay(latest.measuredOn, today)}</span>
          </p>
          <span className="mt-2 flex items-center gap-3" style={{ height: WEIGHT_CHART_ROW_HEIGHT }}>
            {previous.length > 0 && (
              <span className="shrink-0 space-y-0.5 text-xs text-muted-foreground">
                {previous.map(entry => (
                  <span key={entry.id} className="block whitespace-nowrap leading-4">
                    {formatDay(entry.measuredOn, today)} ·{" "}
                    <span className="ledger">{formatMeasure(entry.weightKg)} kg</span>
                  </span>
                ))}
              </span>
            )}
            <span className="block h-full min-w-0 flex-1">
              {recent.length > 0 ? (
                <WeightChart entries={recent} measure="weight" height={WEIGHT_CHART_ROW_HEIGHT} compact />
              ) : (
                // The chart covers the last RECENT_DAYS days; an empty one
                // would be a blank box.
                <span className="flex h-full items-center justify-center rounded-md border border-dashed border-border px-2 text-center text-xs text-muted-foreground">
                  Son {RECENT_DAYS} günde kayıt yok
                </span>
              )}
            </span>
          </span>
        </button>
      ) : (
        <div className="mt-2 text-sm text-muted-foreground">
          <p>Henüz kayıt yok</p>
          <p className="mt-0.5 text-xs">
            Plandaki kilon: <span className="ledger">{formatMeasure(planWeightKg)} kg</span>
          </p>
          {/* The history, which has the same button, only opens once there is an entry. */}
          <button
            type="button"
            className="mt-2 text-xs underline hover:text-foreground"
            onClick={() => setSheet("paste")}>
            Eski kayıtları yapıştır
          </button>
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-3 w-full"
        onClick={() => setSheet("entry")}>
        Bugünkü kilonu gir
      </Button>
      {sheet === "entry" && (
        <WeightEntrySheet
          plan={plan}
          entries={entries ?? []}
          onSaved={result => {
            applyResult(result);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "paste" && entries && (
        <WeightPasteSheet
          plan={plan}
          entries={entries}
          planWeightKg={planWeightKg}
          onSaved={result => {
            applyResult(result);
            setSheet("history");
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "history" && entries && (
        <WeightHistorySheet
          plan={plan}
          entries={entries}
          planWeightKg={planWeightKg}
          onChanged={applyResult}
          onClose={() => setSheet(null)}
        />
      )}
    </section>
  );
}
