import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { applyUpdate, subscribeUpdate } from "@/lib/swUpdate";

// "Yeni sürüm hazır" above the bottom nav once a deploy's service worker is
// waiting (src/lib/swUpdate.ts). "Sonra" hides it until the next page load.
export function UpdateBar() {
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [applying, setApplying] = useState(false);
  useEffect(() => subscribeUpdate(setReady), []);

  if (!ready || dismissed) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-[88px] z-40 flex justify-center px-3">
      <div className="flex w-full max-w-md items-center gap-2 rounded-xl border border-border bg-card p-2 pl-3 shadow-lg">
        <p className="flex-1 text-sm text-foreground">Yeni sürüm hazır</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setDismissed(true)}>
          Sonra
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={applying}
          onClick={() => {
            setApplying(true);
            applyUpdate();
          }}>
          Yenile
        </Button>
      </div>
    </div>
  );
}
