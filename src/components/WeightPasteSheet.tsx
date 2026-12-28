import { useMemo, useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
export function WeightPasteSheet({ plan, entries, planWeightKg, onSaved, onClose }: Props) {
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
    <BottomSheet title="Kilo yapıştır" titleId="weight-paste-title" onClose={onClose}>
      <div className="-m-1 min-h-0 space-y-3 overflow-y-auto overscroll-contain p-1">
        <label className="block">
          <span className="block text-xs text-muted-foreground">
            Her satıra bir tarih ve bir kilo. Yıl yazmazsan en son geçen o gün alınır.
          </span>
          <textarea
            value={text}
            rows={5}
            autoComplete="off"
            spellcheck={false}
            disabled={saving}
            placeholder={"12.12 78,4\n05.12.2026 78,9\n28 Kasım 79,2"}
            onInput={(event: Event) => {
              setText((event.target as HTMLTextAreaElement).value);
              setFailed(false);
            }}
            className="ledger mt-1 block w-full resize-none rounded-md border border-input bg-card p-2 text-base text-foreground outline-none focus:ring-1 focus:ring-ring"
          />
        </label>
        {problems.length > 0 && (
          <div role="status" className="text-xs text-signal">
            <p className="font-medium">{problems.length} satır alınmayacak</p>
            <ul className="mt-0.5 space-y-0.5">
              {problems.map((row, index) => (
                <li key={index} className="break-words">
                  “{row.line.length > 60 ? `${row.line.slice(0, 60)}…` : row.line}”:{" "}
                  {PROBLEM_TEXT[row.problem]}
                </li>
              ))}
            </ul>
          </div>
        )}
        {weights.length > 0 && (
          <ul
            aria-label="Önizleme"
            className="divide-y divide-border rounded-md border border-border">
            {weights.map((row, index) => {
              const saved = row.kind === "new" || (row.kind === "replace" && overwrite);
              return (
                <li
                  key={index}
                  className={`flex items-baseline gap-3 px-3 py-1.5 text-sm ${
                    saved ? "text-foreground" : "text-muted-foreground"
                  }`}>
                  <span className="ledger min-w-0 flex-1">
                    {formatDay(row.date, today)} · {formatMeasure(row.weightKg)} kg
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {rowNote(row, overwrite)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="shrink-0 space-y-2 pt-3">
        {replaceCount > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={overwrite}
              disabled={saving}
              onCheckedChange={checked => setOverwrite(checked === true)}
            />
            Kayıtlı {replaceCount} günün üzerine yaz
          </label>
        )}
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
        <Button
          type="button"
          className="w-full"
          disabled={saving || toSave.length === 0 || tooMany}
          onClick={save}>
          {toSave.length > 0 ? `${toSave.length} kaydı kaydet` : "Kaydet"}
        </Button>
      </div>
    </BottomSheet>
  );
}
