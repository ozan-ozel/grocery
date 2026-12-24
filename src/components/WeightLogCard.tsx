import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { WeightChart, formatMeasure } from "@/components/WeightChart";
import { WeightEntrySheet } from "@/components/WeightEntrySheet";
import { WeightHistorySheet } from "@/components/WeightHistorySheet";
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
};

const RECENT_DAYS = 30;

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / 86_400_000;
}

// "Kilo takibi" on Kişisel Plan: the plan's latest entry, a small chart of the
// last 30 days, and the entry button. Tapping the card opens the history.
export function WeightLogCard({ plan, planWeightKg, onMeasured }: Props) {
  // null while loading.
  const [entries, setEntries] = useState<WeightEntry[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [sheet, setSheet] = useState<"entry" | "history" | null>(null);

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

  function applyResult(result: WeightWriteResult) {
    setEntries(result.entries);
    setLoadFailed(false);
    onMeasured(result.planWeightKg, result.planWaistCm);
  }

  const today = localToday();
  const latest = entries?.length
    ? entries.reduce((a, b) => (b.measuredOn > a.measuredOn ? b : a))
    : null;
  const recent = (entries ?? []).filter(
    entry => dayNumber(today) - dayNumber(entry.measuredOn) <= RECENT_DAYS,
  );

  return (
    <section className="rounded-lg border border-border p-3">
      <h2 className="text-sm font-semibold">Kilo takibi</h2>
      {loadFailed ? (
        <p className="mt-2 text-xs text-destructive">
          Kayıtlar yüklenemedi.{" "}
          <button type="button" className="underline" onClick={() => setReload(n => n + 1)}>
            Tekrar dene
          </button>
        </p>
      ) : entries === null ? (
        <div className="mt-2 h-14" aria-hidden="true" />
      ) : latest ? (
        <button
          type="button"
          className="mt-2 block w-full rounded-md text-left transition-colors hover:bg-accent/50 active:bg-accent/50"
          onClick={() => setSheet("history")}>
          <p className="text-sm">
            <span className="ledger text-lg font-semibold text-foreground">
              {formatMeasure(latest.weightKg)} kg
            </span>
            <span className="text-muted-foreground"> · {relativeDay(latest.measuredOn, today)}</span>
          </p>
          <div className="mt-2">
            <WeightChart entries={recent} measure="weight" height={48} compact />
          </div>
        </button>
      ) : (
        <div className="mt-2 text-sm text-muted-foreground">
          <p>Henüz kayıt yok</p>
          <p className="mt-0.5 text-xs">
            Plandaki kilon: <span className="ledger">{formatMeasure(planWeightKg)} kg</span>
          </p>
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
      {sheet === "history" && entries && (
        <WeightHistorySheet
          plan={plan}
          entries={entries}
          onChanged={applyResult}
          onClose={() => setSheet(null)}
        />
      )}
    </section>
  );
}
