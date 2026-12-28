import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { WeightChart, formatDay, formatMeasure } from "@/components/WeightChart";
import { WeightEntrySheet } from "@/components/WeightEntrySheet";
import { WeightPasteSheet } from "@/components/WeightPasteSheet";
import type { PlanSlot } from "@/lib/mealPersonalization";
import {
  deleteWeightEntry,
  localToday,
  type WeightEntry,
  type WeightWriteResult,
} from "@/lib/weightLog";

type Props = {
  plan: PlanSlot;
  entries: WeightEntry[];
  planWeightKg: number;
  onChanged: (result: WeightWriteResult) => void;
  onClose: () => void;
};

// "Kilo geçmişi": the full weight chart, a waist chart when any waist was
// logged, the list (newest first) with edit and delete, and "Eski kayıtları
// yapıştır" for adding many at once.
export function WeightHistorySheet({ plan, entries, planWeightKg, onChanged, onClose }: Props) {
  // The entry being edited replaces this sheet with the entry form until it closes.
  const [editing, setEditing] = useState<WeightEntry | null>(null);
  // So does the paste form.
  const [pasting, setPasting] = useState(false);
  // "Sil" asks for a second tap; the armed state resets after 3 s.
  const [armedId, setArmedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteFailed, setDeleteFailed] = useState(false);
  useEffect(() => {
    if (!armedId) return;
    const timer = window.setTimeout(() => setArmedId(null), 3000);
    return () => window.clearTimeout(timer);
  }, [armedId]);

  if (editing) {
    return (
      <WeightEntrySheet
        plan={plan}
        entries={entries}
        editing={editing}
        onSaved={result => {
          onChanged(result);
          setEditing(null);
        }}
        onBack={() => setEditing(null)}
        onClose={onClose}
      />
    );
  }

  if (pasting) {
    return (
      <WeightPasteSheet
        plan={plan}
        entries={entries}
        planWeightKg={planWeightKg}
        onSaved={result => {
          onChanged(result);
          setPasting(false);
        }}
        onBack={() => setPasting(false)}
        onClose={onClose}
      />
    );
  }

  const today = localToday();
  const newestFirst = [...entries].sort((a, b) => b.measuredOn.localeCompare(a.measuredOn));
  const hasWaist = entries.some(entry => entry.waistCm !== null);

  async function remove(id: string) {
    setArmedId(null);
    setDeleteFailed(false);
    setDeletingId(id);
    try {
      onChanged(await deleteWeightEntry(id));
    } catch {
      setDeleteFailed(true);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <BottomSheet title="Kilo geçmişi" titleId="weight-history-title" twoStage onClose={onClose}>
      <div className="-m-1 min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-1">
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Henüz kayıt yok</p>
        ) : (
          <>
            <div>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Kilo</p>
              <WeightChart entries={entries} measure="weight" height={160} />
            </div>
            {hasWaist && (
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">Bel</p>
                <WeightChart entries={entries} measure="waist" height={120} />
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              disabled={deletingId !== null}
              onClick={() => {
                setArmedId(null);
                setPasting(true);
              }}>
              Eski kayıtları yapıştır
            </Button>
            {deleteFailed && (
              <p role="alert" className="text-xs text-destructive">
                Silinemedi. Bağlantını kontrol edip tekrar dene.
              </p>
            )}
            <ul className="divide-y divide-border rounded-md border border-border">
              {newestFirst.map(entry => (
                <li key={entry.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="ledger min-w-0 flex-1 truncate text-foreground">
                    {formatDay(entry.measuredOn, today)} · {formatMeasure(entry.weightKg)} kg
                    {entry.waistCm !== null && ` · bel ${formatMeasure(entry.waistCm)} cm`}
                  </span>
                  <button
                    type="button"
                    className="shrink-0 text-xs text-muted-foreground underline hover:text-foreground disabled:opacity-50"
                    disabled={deletingId !== null}
                    onClick={() => {
                      setArmedId(null);
                      setEditing(entry);
                    }}>
                    Düzenle
                  </button>
                  <button
                    type="button"
                    className="shrink-0 text-xs text-destructive underline disabled:opacity-50"
                    disabled={deletingId !== null}
                    onClick={() => {
                      if (armedId === entry.id) void remove(entry.id);
                      else setArmedId(entry.id);
                    }}>
                    {armedId === entry.id ? "Silmek için tekrar dokun" : "Sil"}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
