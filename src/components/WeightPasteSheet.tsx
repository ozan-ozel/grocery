import { useMemo, useState } from "react";
import { PasteSheet } from "@/components/PasteSheet";
import { formatDay, formatMeasure } from "@/components/WeightChart";
import type { PlanSlot } from "@/lib/mealPersonalization";
import {
  importWeightEntries,
  localToday,
  type WeightEntry,
  type WeightWriteResult,
} from "@/lib/weightLog";
import {
  parseWeightPaste,
  PASTE_MAX_ENTRIES,
  type PasteProblem,
  type PasteRow,
} from "@/lib/weightPaste";

type Props = {
  plan: PlanSlot;
  entries: WeightEntry[];
  // The plan's weight now; the import can change it (the latest entry wins).
  planWeightKg: number;
  onSaved: (result: WeightWriteResult) => void;
  // Set when it was opened from the history.
  onBack?: () => void;
  onClose: () => void;
};

const PROBLEM_TEXT: Record<PasteProblem, string> = {
  unreadable: "okunamadı",
  date: "tarih geçersiz",
  future: "gelecek bir tarih",
  range: "kilo 35–300 kg arasında olmalı",
};

type WeightRow = Exclude<PasteRow, { kind: "problem" }>;

function rowNote(row: WeightRow, overwrite: boolean): string {
  if (row.kind === "new") return "yeni";
  if (row.kind === "same") return "zaten kayıtlı";
  if (row.kind === "repeated") return "aynı tarih, alttaki alınır";
  const current = `${formatMeasure(row.current ?? 0)} kg`;
  return overwrite ? `${current} yerine` : `${current} kalır`;
}

// "Kilo yapıştır": old weights pasted as lines, previewed as they are read, and
// saved together. Logged days change only when the box for them is ticked.
export function WeightPasteSheet({ plan, entries, planWeightKg, onSaved, onBack, onClose }: Props) {
  const today = localToday();
  const [text, setText] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const rows = useMemo(() => parseWeightPaste(text, entries, today), [text, entries, today]);
  const problems = rows.flatMap(row => (row.kind === "problem" ? [row] : []));
  const weights = rows.flatMap(row => (row.kind === "problem" ? [] : [row]));
  const replaceCount = weights.filter(row => row.kind === "replace").length;
  const toSave = weights.filter(
    row => row.kind === "new" || (row.kind === "replace" && overwrite),
  );
  const tooMany = toSave.length > PASTE_MAX_ENTRIES;

  // The plan takes the latest entry's weight, so old notes pasted into an empty
  // log can move it; say so before saving.
  const latest = [
    ...entries.map(entry => ({ date: entry.measuredOn, weightKg: entry.weightKg })),
    ...toSave,
  ].reduce<{ date: string; weightKg: number } | null>(
    // On a shared date the pasted value (later in the list) wins.
    (best, item) => (!best || item.date >= best.date ? item : best),
    null,
  );
  const planChanges = toSave.length > 0 && latest !== null && latest.weightKg !== planWeightKg;

  async function save() {
    setFailed(false);
    setSaving(true);
    try {
      onSaved(
        await importWeightEntries(
          plan,
          toSave.map(row => ({ measuredOn: row.date, weightKg: row.weightKg })),
        ),
      );
    } catch {
      // Nothing was stored (one request); the text stays for another try.
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <PasteSheet
      title="Kilo yapıştır"
      titleId="weight-paste-title"
      hint="Her satıra bir tarih ve bir kilo. Yıl yazmazsan en son geçen o gün alınır."
      placeholder={"12.12 78,4\n05.12.2026 78,9\n28 Kasım 79,2"}
      text={text}
      onText={next => {
        setText(next);
        setFailed(false);
      }}
      problems={problems.map(row => ({ text: row.line, reason: PROBLEM_TEXT[row.problem] }))}
      lines={weights.map(row => ({
        text: `${formatDay(row.date, today)} · ${formatMeasure(row.weightKg)} kg`,
        note: rowNote(row, overwrite),
        saved: row.kind === "new" || (row.kind === "replace" && overwrite),
      }))}
      overwrite={
        replaceCount > 0
          ? {
              label: `Kayıtlı ${replaceCount} günün üzerine yaz`,
              checked: overwrite,
              onChange: setOverwrite,
            }
          : null
      }
      message={
        <>
          {planChanges && !tooMany && (
            <p className="text-xs text-muted-foreground">
              Plandaki kilon {formatMeasure(planWeightKg)} kg yerine{" "}
              {formatMeasure(latest.weightKg)} kg olacak ({formatDay(latest.date, today)}, en yeni
              kayıt).
            </p>
          )}
          {tooMany && (
            <p role="alert" className="text-xs text-signal">
              Tek seferde en fazla {PASTE_MAX_ENTRIES} kayıt eklenebilir. Listeyi bölerek yapıştır.
            </p>
          )}
          {failed && (
            <p role="alert" className="text-xs text-destructive">
              Kaydedilemedi. Bağlantını kontrol edip tekrar dene.
            </p>
          )}
        </>
      }
      saveLabel={toSave.length > 0 ? `${toSave.length} kaydı kaydet` : "Kaydet"}
      canSave={toSave.length > 0 && !tooMany}
      saving={saving}
      onSave={save}
      onBack={onBack}
      backLabel="Kilo geçmişine dön"
      onClose={onClose}
    />
  );
}
