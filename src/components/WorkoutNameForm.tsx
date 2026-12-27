import { useEffect, useRef, useState } from "react";
import type { ComponentChildren } from "preact";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  label: string;
  initial?: string;
  maxLength: number;
  submitLabel: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
  // Extra choices under the name (a new move's measure).
  children?: ComponentChildren;
};

// The one-field form behind "+ Liste", "+ Hareket" and "Yeniden adlandır".
export function WorkoutNameForm({
  label,
  initial = "",
  maxLength,
  submitLabel,
  onSubmit,
  onCancel,
  children,
}: Props) {
  const [name, setName] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);
  const trimmed = name.trim();

  return (
    <form
      className="space-y-2"
      onSubmit={(event: Event) => {
        event.preventDefault();
        if (trimmed) onSubmit(trimmed);
      }}>
      <Input
        ref={inputRef}
        type="text"
        autoComplete="off"
        aria-label={label}
        placeholder={label}
        maxLength={maxLength}
        className="h-9 text-sm"
        value={name}
        onInput={(event: Event) => setName((event.target as HTMLInputElement).value)}
      />
      {children}
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" className="flex-1" onClick={onCancel}>
          Vazgeç
        </Button>
        <Button type="submit" size="sm" className="flex-1" disabled={!trimmed}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
