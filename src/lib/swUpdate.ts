// A deploy installs a new service worker (pwa/sw.js) that waits while an
// older one still controls the page. This notices it and lets the page ask the
// waiting worker to take over, then reloads once it has.
type Listener = (ready: boolean) => void;

let waiting: ServiceWorker | null = null;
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
export function watchForUpdate(registration: ServiceWorkerRegistration) {
  // No controller yet = first install on this device: nothing old to replace.
  if (!navigator.serviceWorker.controller) return;
  if (registration.waiting) setWaiting(registration.waiting);
  registration.addEventListener("updatefound", () => {
    const installing = registration.installing;
    if (!installing) return;
    installing.addEventListener("statechange", () => {
      if (installing.state === "installed" && navigator.serviceWorker.controller) {
        setWaiting(installing);
      }
    });
  });
  // An open app checks again when it comes back to the foreground.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") registration.update().catch(() => {});
  });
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
