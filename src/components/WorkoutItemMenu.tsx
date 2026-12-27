import { useState } from "react";
import { Button } from "@/components/ui/button";
import { WorkoutNameForm } from "@/components/WorkoutNameForm";

type Props = {
  name: string;
  nameLabel: string;
  nameMax: number;
  // "Sola" / "Sağa" for a list, "Yukarı" / "Aşağı" for a card. Null at the end.
  previousLabel: string;
  nextLabel: string;
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
  // The other lists a card can go to.
  targets?: { id: string; name: string }[];
  onMoveTo?: (dayId: string) => void;
  // What deleting loses, shown before the second tap.
  deleteWarning: string;
  onRename: (name: string) => void;
  onDelete: () => void;
  onClose: () => void;
};

const ACTION = "h-8 px-2 text-xs";

// The row of actions that opens under a list's title or a card.
export function WorkoutItemMenu({
  name,
  nameLabel,
  nameMax,
  previousLabel,
  nextLabel,
  onPrevious,
  onNext,
  targets = [],
  onMoveTo,
  deleteWarning,
  onRename,
  onDelete,
  onClose,
}: Props) {
  const [step, setStep] = useState<"actions" | "rename" | "move" | "delete">("actions");

  if (step === "rename") {
    return (
      <WorkoutNameForm
        label={nameLabel}
        initial={name}
        maxLength={nameMax}
        submitLabel="Kaydet"
        onSubmit={next => {
          if (next !== name) onRename(next);
          onClose();
        }}
        onCancel={() => setStep("actions")}
      />
    );
  }

  if (step === "move") {
    return (
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">Hangi güne taşınsın?</p>
        {targets.map(target => (
          <Button
            key={target.id}
            type="button"
            variant="outline"
            size="sm"
            className="w-full justify-start"
            onClick={() => {
              onMoveTo?.(target.id);
              onClose();
            }}>
            <span className="truncate">{target.name}</span>
          </Button>
        ))}
        <Button
          type="button"
          variant="quiet"
          size="sm"
          className="w-full"
          onClick={() => setStep("actions")}>
          Vazgeç
        </Button>
      </div>
    );
  }

  if (step === "delete") {
    return (
      <div className="space-y-2">
        <p role="alert" className="break-words text-xs text-foreground">
          {deleteWarning}
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => setStep("actions")}>
            Vazgeç
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="flex-1"
            onClick={() => {
              onDelete();
              onClose();
            }}>
            Sil
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-1">
      <Button
        type="button"
        variant="outline"
        className={ACTION}
        disabled={!onPrevious}
        onClick={() => onPrevious?.()}>
        {previousLabel}
      </Button>
      <Button
        type="button"
        variant="outline"
        className={ACTION}
        disabled={!onNext}
        onClick={() => onNext?.()}>
        {nextLabel}
      </Button>
      {targets.length > 0 && (
        <Button type="button" variant="outline" className={ACTION} onClick={() => setStep("move")}>
          Başka güne taşı
        </Button>
      )}
      <Button type="button" variant="outline" className={ACTION} onClick={() => setStep("rename")}>
        Yeniden adlandır
      </Button>
      <Button
        type="button"
        variant="destructive"
        className={ACTION}
        onClick={() => setStep("delete")}>
        Sil
      </Button>
    </div>
  );
}
