import { emptyState, type State } from "../store";
import { apiFetch } from "@/lib/apiFetch";
import { mergeStates, stableSerialize } from "@/lib/syncMerge";

type Envelope = { version: number; state: State | null };

export type SyncStatus = "synced" | "syncing" | "offline";

type Options = {
  getState: () => State;
  setState: (s: State) => void;
  tenantId: string;
  baseUrl?: string;
  onStatusChange?: (status: SyncStatus) => void;
  // Called when the server has no state for this tenant on the first GET.
  // Lets the caller seed an empty state so the UI can render; the next push
  // will populate the server.
  onEmpty?: () => State;
  // State the caller already rendered before this channel opened — the
  // localStorage cache useListSync seeds from. Presets lastSentSerialized so
  // the restored cache isn't immediately PUT straight back to the server as
  // if it were a fresh local edit.
  initialState?: State | null;
  // The last state the server and this device agreed on, persisted by the
  // caller via onBaseChange. Edits made since are merged, not dropped, when the
  // server has moved on too.
  initialBase?: State | null;
  onBaseChange?: (base: State) => void;
  // Fired once, when the first pull *settles* — success, non-ok response, or
  // network failure alike. Signals "the server has had its say (or has
  // demonstrably failed to)", which is what useRollover needs to know before
  // acting on state that may have come from cache. Settling on failure too is
  // deliberate: offline must not mean rollover never runs.
  onFirstPullSettled?: () => void;
};

const POLL_MS = 30_000;
const PUSH_DEBOUNCE_MS = 500;
const BACKOFF_START_MS = 1_000;
const BACKOFF_MAX_MS = 30_000;

export function createSync({
  getState,
  setState,
  tenantId,
  baseUrl = "",
  onStatusChange,
  onEmpty,
  initialState,
  initialBase,
  onBaseChange,
  onFirstPullSettled,
}: Options) {
  const url = `${baseUrl}/api/state?tenant=${encodeURIComponent(tenantId)}`;

  let started = false;
  // A base without the state it belongs to would read as "everything deleted".
  let base = initialState ? (initialBase ?? null) : null;
  let lastSentSerialized = base ? serialize(base) : initialState ? serialize(initialState) : "";
  let pushTimer: number | undefined;
  let pollTimer: number | undefined;
  let backoff = BACKOFF_START_MS;
  let inflight: Promise<void> | null = null;
  let pulling = false;
  let pushCount = 0; // answered pushes
  let activeRequests = 0;
  let firstPullSettled = false;

  function reportStatus() {
    if (!navigator.onLine) return onStatusChange?.("offline");
    if (activeRequests > 0) return onStatusChange?.("syncing");
    return onStatusChange?.("synced");
  }

  function setBase(state: State) {
    base = state;
    lastSentSerialized = serialize(state);
    onBaseChange?.(state);
  }

  // Take the server's newer copy, keeping whatever this device changed since
  // the last sync. A merged result differs from the base, so the state change
  // it causes pushes it back.
  function adopt(server: State, version: number) {
    const local = getState();
    const hydrated = normalizeHydratedState(server);
    const dirty = base !== null && local.lists.length > 0 && serialize(local) !== serialize(base);
    setState({ ...(dirty && base ? mergeStates(base, local, hydrated) : hydrated), version });
    setBase(server);
    if (dirty) requestPush();
  }

  async function pull() {
    if (pulling) return;
    pulling = true;
    const pushesBefore = pushCount;
    activeRequests++;
    reportStatus();
    try {
      const res = await apiFetch(url, { cache: "no-store" });
      if (!res.ok) return;
      const { version, state } = (await res.json()) as Envelope;
      // Closed while waiting, or a push overlapped and this answer may predate it.
      if (!started || inflight || pushCount !== pushesBefore) return;
      // Empty server: seed via the caller so the UI can render. Adopt at
      // the server's version (0) so the next local edit's PUT matches and
      // gets promoted. Without this the app hangs on the loading spinner
      // for any tenant with no state yet.
      if (state == null) {
        if (!onEmpty) return;
        const seeded = onEmpty();
        setState({ ...seeded, version });
        lastSentSerialized = serialize(seeded);
        onBaseChange?.((base = seeded));
        backoff = BACKOFF_START_MS;
        return;
      }
      const local = getState();
      if (local.version !== version) {
        adopt(state, version);
      } else if (serialize(local) === serialize(state)) {
        setBase(state);
      } else {
        // Same version, different content: nobody else advanced the row, so
        // the local copy is the newer one. This is how an edit made offline
        // and restored from the localStorage cache on the next boot finds its
        // way to the server — initialState deliberately suppresses the mount
        // push (a clean restored cache must not be re-sent), which would
        // otherwise strand those edits locally until the user happened to
        // make another one. Rebaselining on the server's copy first is what
        // makes the queued push actually fire.
        setBase(state);
        requestPush();
      }
      backoff = BACKOFF_START_MS;
    } catch {
      // Network hiccup; poller will try again.
    } finally {
      pulling = false;
      activeRequests--;
      reportStatus();
      if (!firstPullSettled) {
        firstPullSettled = true;
        onFirstPullSettled?.();
      }
    }
  }

  async function push() {
    if (!started) return;
    if (inflight) return inflight;
    const state = getState();
    const body = serialize(state);
    // Nothing new since the last successful send.
    if (body === lastSentSerialized) return;

    activeRequests++;
    reportStatus();
    inflight = (async () => {
      try {
        const res = await apiFetch(url, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ version: state.version ?? 0, state }),
        });
        if (res.ok || res.status === 409) pushCount++;
        if (res.status === 409) {
          const { version, state: server } = (await res.json()) as Envelope;
          if (server != null && started) adopt(server, version);
          backoff = BACKOFF_START_MS;
          return;
        }
        if (!res.ok) throw new Error(`push failed: ${res.status}`);
        const { version } = (await res.json()) as { version: number };
        if (!started) return;
        // Apply the new version without stomping edits made while in flight.
        const current = getState();
        setState({ ...current, version });
        setBase(state);
        backoff = BACKOFF_START_MS;
      } catch {
        // Retry with backoff. Any state change during the wait will re-schedule.
        scheduleRetry();
      } finally {
        inflight = null;
        activeRequests--;
        reportStatus();
      }
    })();
    return inflight;
  }

  function scheduleRetry() {
    if (!started) return;
    window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(push, backoff);
    backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
  }

  function requestPush() {
    if (!started) return;
    window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(push, PUSH_DEBOUNCE_MS);
  }

  // Back online: send what's waiting now instead of at the next poll or retry.
  function onOnline() {
    backoff = BACKOFF_START_MS;
    reportStatus();
    requestPush();
    pull();
  }

  function onVisible() {
    if (document.visibilityState === "visible") pull();
  }

  return {
    start() {
      if (started) return;
      started = true;
      reportStatus();
      pull();
      pollTimer = window.setInterval(pull, POLL_MS);
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", reportStatus);
    },
    stop() {
      started = false;
      window.clearTimeout(pushTimer);
      window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", reportStatus);
    },
    notifyChange: requestPush,
    pushNow: push,
  };
}

// Serialize without the version so a version-only change doesn't re-trigger a push.
function serialize(s: State): string {
  const { version: _v, ...rest } = s;
  return stableSerialize(rest);
}

// Older or partially-created tenant records can contain a non-null state with
// no lists. Keep the list invariant at the hydration boundary: every state
// handed to the app has an active list, and a repaired state is pushed back on
// the next change notification.
function normalizeHydratedState(state: State): State {
  if (state.lists.length === 0) {
    const seeded = emptyState();
    return { ...seeded, groupByCategory: state.groupByCategory };
  }

  const active =
    state.lists.find(list => list.id === state.activeId) ?? state.lists[0];
  return state.activeId === active.id
    ? state
    : { ...state, activeId: active.id };
}
