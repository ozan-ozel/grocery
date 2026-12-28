import type { ComponentChildren } from "preact";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

export type PasteLine = {
  text: string;
  // What happens to it: "yeni", "zaten kayıtlı", …
  note: string;
  saved: boolean;
};

type Props = {
  title: string;
  titleId: string;
  hint: string;
  placeholder: string;
  text: string;
  onText: (text: string) => void;
  // What will not be taken, and why.
  problems: { text: string; reason: string }[];
  lines: PasteLine[];
  // The box that allows replacing what is already logged; null when nothing is.
  overwrite: { label: string; checked: boolean; onChange: (checked: boolean) => void } | null;
  // Shown above the button.
  message?: ComponentChildren;
  saveLabel: string;
  canSave: boolean;
  saving?: boolean;
  onSave: () => void;
  // Back to the sheet this one was opened from, if any.
  onBack?: () => void;
  backLabel?: string;
  onClose: () => void;
};

// The "Yapıştır" sheets: lines go in at the top, what was read from them shows
// under it as they are typed, and one button saves them.
export function PasteSheet({
  title,
  titleId,
  hint,
  placeholder,
  text,
  onText,
  problems,
  lines,
  overwrite,
  message,
  saveLabel,
  canSave,
  saving = false,
  onSave,
  onBack,
  backLabel,
  onClose,
}: Props) {
  return (
    <BottomSheet
      title={title}
      titleId={titleId}
      onBack={onBack}
      backLabel={backLabel}
      onClose={onClose}>
      <div className="-m-1 min-h-0 space-y-3 overflow-y-auto overscroll-contain p-1">
        <label className="block">
          <span className="block text-xs text-muted-foreground">{hint}</span>
          <textarea
            value={text}
            rows={5}
            autoComplete="off"
            spellcheck={false}
            disabled={saving}
            placeholder={placeholder}
            onInput={(event: Event) => onText((event.target as HTMLTextAreaElement).value)}
            className="ledger mt-1 block w-full resize-none rounded-md border border-input bg-card p-2 text-base text-foreground outline-none focus:ring-1 focus:ring-ring"
          />
        </label>
        {problems.length > 0 && (
          <div role="status" className="text-xs text-signal">
            <p className="font-medium">Alınmayacak olanlar: {problems.length}</p>
            <ul className="mt-0.5 space-y-0.5">
              {problems.map((problem, index) => (
                <li key={index} className="break-words">
                  “{problem.text.length > 60 ? `${problem.text.slice(0, 60)}…` : problem.text}”:{" "}
                  {problem.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
        {lines.length > 0 && (
          <ul
            aria-label="Önizleme"
            className="divide-y divide-border rounded-md border border-border">
            {lines.map((line, index) => (
              <li
                key={index}
                className={`flex items-baseline gap-3 px-3 py-1.5 text-sm ${
                  line.saved ? "text-foreground" : "text-muted-foreground"
                }`}>
                <span className="ledger min-w-0 flex-1 break-words">{line.text}</span>
                <span className="max-w-[45%] shrink-0 text-right text-xs text-muted-foreground">
                  {line.note}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="shrink-0 space-y-2 pt-3">
        {overwrite && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={overwrite.checked}
              disabled={saving}
              onCheckedChange={checked => overwrite.onChange(checked === true)}
            />
            {overwrite.label}
          </label>
        )}
        {message}
        <Button type="button" className="w-full" disabled={saving || !canSave} onClick={onSave}>
          {saveLabel}
        </Button>
      </div>
    </BottomSheet>
  );
}
