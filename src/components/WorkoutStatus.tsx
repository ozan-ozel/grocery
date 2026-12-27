import type { WorkoutState, WorkoutStore } from "@/lib/workoutStore";

// What the notebook still owes the server, if anything. Shown on the card and
// at the top of both sheets.
export function WorkoutStatus({ state, store }: { state: WorkoutState; store: WorkoutStore }) {
  const retry = (
    <button type="button" className="underline" onClick={() => void store.load()}>
      Tekrar dene
    </button>
  );
  if (!state.unsent && !state.rejected && !state.loadFailed) return null;
  return (
    <div role="status" className="space-y-1 text-xs text-destructive">
      {state.rejected && (
        <p>
          Bir değişiklik kaydedilemedi. Günü veya hareketi başka bir cihazda silinmiş olabilir.
        </p>
      )}
      {state.unsent ? (
        <p>Gönderilmeyen değişiklikler var; bu cihazda saklanıyor. {retry}</p>
      ) : state.loadFailed ? (
        <p>
          {state.notebook ? "Defterin güncel hali yüklenemedi." : "Defter yüklenemedi."} {retry}
        </p>
      ) : null}
    </div>
  );
}

export function UnsentMark() {
  return <span className="text-xs text-destructive">gönderilmedi</span>;
}
