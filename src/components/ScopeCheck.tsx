import { Checkbox } from "@/components/ui/checkbox";
import { SCOPE_QUESTION } from "@/lib/safetyCopy";

// DEC-012 self-attestation (see useScopeAttestation.ts). Replaces the old
// passive "not designed for…" line with a question the user answers.
export function ScopeCheck({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={
        "mt-3 flex items-start gap-2.5 text-xs text-muted-foreground " +
        (disabled ? "cursor-default" : "cursor-pointer")
      }>
      <Checkbox
        className="mt-0.5 disabled:cursor-default disabled:opacity-60"
        disabled={disabled}
        checked={checked}
        onCheckedChange={value => onChange(value === true)}
      />
      <span>
        <span className="text-foreground">{SCOPE_QUESTION}</span>{" "}
        Bu durumlar için uygulama otomatik hedef vermez.
      </span>
    </label>
  );
}
