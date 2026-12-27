// A deploy installs a new service worker (pwa/sw.js) that waits while an
// older one still controls the page. This notices it and lets the page ask the
// waiting worker to take over, then reloads once it has.
type Listener = (ready: boolean) => void;

let waiting: ServiceWorker | null = null;
let registration: ServiceWorkerRegistration | null = null;
const listeners = new Set<Listener>();

function setWaiting(worker: ServiceWorker | null) {
  waiting = worker;
  for (const listener of listeners) listener(worker !== null);
}

export function subscribeUpdate(listener: Listener): () => void {
  listeners.add(listener);
  listener(waiting !== null);
  return () => listeners.delete(listener);
}

// Called once with the registration from main.tsx.
export function watchForUpdate(reg: ServiceWorkerRegistration) {
  registration = reg;
  // No controller yet = first install on this device: nothing old to replace.
  if (!navigator.serviceWorker.controller) return;
  if (reg.waiting) setWaiting(reg.waiting);
  reg.addEventListener("updatefound", () => {
    const installing = reg.installing;
    if (!installing) return;
    installing.addEventListener("statechange", () => {
      if (installing.state === "installed" && navigator.serviceWorker.controller) {
        setWaiting(installing);
      }
    });
  });
  // One explicit check at launch, so a deploy shows up (the Ayarlar badge and
  // the "Yeni sürüm hazır" bar) without waiting for the browser's own check.
  reg.update().catch(() => {});
  // An open app checks again when it comes back to the foreground.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") reg.update().catch(() => {});
  });
}

export type UpdateCheck = "found" | "current" | "failed";

// Ayarlar's "Güncellemeleri denetle": asks the server for a newer sw.js now.
// A version already waiting is loaded straight away; one found by this check
// installs in the background and shows the "Yeni sürüm hazır" bar.
export async function checkForUpdate(): Promise<UpdateCheck> {
  if (waiting) {
    applyUpdate();
    return "found";
  }
  if (!registration) return "failed";
  try {
    await registration.update();
  } catch {
    return "failed";
  }
  return registration.installing || registration.waiting ? "found" : "current";
}

export function applyUpdate() {
  if (!waiting) {
    window.location.reload();
    return;
  }
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  waiting.postMessage({ type: "SKIP_WAITING" });
}
