// The training notebook on this device. A set logged at the gym must survive a
// dropped connection and a closed app, so a write goes into a stored queue
// first and is sent from there, in order (a day before its moves, a move
// before its sets). What the screens show is always the server's notebook with
// the queue applied over it.
import type { PlanSlot } from "./mealPersonalization";
import { WORKOUT_CACHE_KEY, WORKOUT_QUEUE_KEY } from "@/lib/bootCache";
import {
  applyContainer,
  applyOp,
  clearPlanTwoNotebook,
  fetchNotebook,
  pruneOrphans,
  sendOp,
  WorkoutRejectedError,
  type WorkoutContainer,
  type WorkoutNotebook,
  type WorkoutOp,
} from "@/lib/workoutLog";

type QueuedOp = { uid: string; op: WorkoutOp };

export type WorkoutState = {
  // null until the first load (or device copy).
  notebook: WorkoutNotebook | null;
  loadFailed: boolean;
  // True once a write failed to go out; cleared when the queue is empty again.
  unsent: boolean;
  // The rows those writes put, for their "gönderilmedi" mark.
  unsentIds: ReadonlySet<string>;
  // The server refused a write and it was dropped.
  rejected: boolean;
};

export type WorkoutStore = ReturnType<typeof createStore>;

const RETRY_MS = 30_000;

// The account the server confirmed for this session. Nothing is sent or loaded
// for any other: the cookie may belong to someone else than a stored queue.
let confirmedUserId: string | null = null;

function readStored(key: string): unknown {
  const raw = localStorage.getItem(key);
  return raw ? (JSON.parse(raw) as unknown) : null;
}

function createStore(userId: string, plan: PlanSlot) {
  const cacheKey = `${WORKOUT_CACHE_KEY}:${userId}:${plan}`;
  const queueKey = `${WORKOUT_QUEUE_KEY}:${userId}:${plan}`;
  const listeners = new Set<() => void>();

  let server: WorkoutNotebook | null = loadCache();
  let loadFailed = false;
  let sendFailed = false;
  let rejected = false;
  let flushing: Promise<void> | null = null;
  let paused = false;
  // Counts writes that reached the server, so a load that overlapped one is
  // known to be possibly older than it.
  let landed = 0;
  // The queue lives in localStorage (another tab may add to it); this copy
  // takes over when storage is full or blocked.
  let memoryQueue: QueuedOp[] = [];
  let storageWorks = true;
  let state = compute();

  function loadCache(): WorkoutNotebook | null {
    try {
      const stored = readStored(cacheKey) as WorkoutNotebook | null;
      return Array.isArray(stored?.days) &&
        Array.isArray(stored.exercises) &&
        Array.isArray(stored.sets)
        ? stored
        : null;
    } catch {
      return null;
    }
  }

  function saveCache() {
    // Signed out meanwhile: the boot caches were just cleared.
    if (confirmedUserId !== userId) return;
    try {
      if (server) localStorage.setItem(cacheKey, JSON.stringify(server));
      else localStorage.removeItem(cacheKey);
    } catch {
      // Best-effort: the notebook loads again from the server.
    }
  }

  function readQueue(): QueuedOp[] {
    if (!storageWorks) return memoryQueue;
    try {
      const stored = readStored(queueKey);
      memoryQueue = Array.isArray(stored) ? (stored as QueuedOp[]) : [];
    } catch {
      // Blocked or unreadable: go on with what this page knows.
    }
    return memoryQueue;
  }

  function writeQueue(queue: QueuedOp[]) {
    memoryQueue = queue;
    try {
      if (queue.length > 0) localStorage.setItem(queueKey, JSON.stringify(queue));
      else localStorage.removeItem(queueKey);
      storageWorks = true;
    } catch {
      storageWorks = false;
    }
  }

  function compute(): WorkoutState {
    const queue = readQueue();
    const unsent = sendFailed && queue.length > 0;
    const unsentIds = new Set<string>();
    if (unsent) {
      for (const { op } of queue) {
        if (op.type === "putDay") unsentIds.add(op.day.id);
        else if (op.type === "putExercise") unsentIds.add(op.exercise.id);
        else if (op.type === "putSet") unsentIds.add(op.set.id);
      }
    }
    return {
      notebook: server && pruneOrphans(queue.reduce((nb, { op }) => applyOp(nb, op), server)),
      loadFailed,
      unsent,
      unsentIds,
      rejected,
    };
  }

  function emit() {
    state = compute();
    listeners.forEach(listener => listener());
  }

  const canSend = () => confirmedUserId === userId && !paused;

  // A container that names a day or move this device never had (added on
  // another one) comes without its contents, so the notebook is loaded again.
  function hasForeign(before: WorkoutNotebook, container: WorkoutContainer, op: WorkoutOp) {
    const own =
      op.type === "putDay" ? op.day.id : op.type === "putExercise" ? op.exercise.id : null;
    const [rows, known] =
      "days" in container
        ? [container.days, before.days]
        : "exercises" in container
          ? [container.exercises, before.exercises]
          : [[], []];
    const ids = new Set(known.map(row => row.id));
    return rows.some(row => row.id !== own && !ids.has(row.id));
  }

  async function sendQueue() {
    let reload = false;
    while (canSend()) {
      const [next] = readQueue();
      if (!next) {
        sendFailed = false;
        break;
      }
      try {
        const container = await sendOp(plan, next.op);
        landed++;
        if (server) {
          reload ||= hasForeign(server, container, next.op);
          server = pruneOrphans(applyContainer(server, container));
        }
      } catch (error) {
        if (!(error instanceof WorkoutRejectedError)) {
          sendFailed = true;
          break;
        }
        // Deleting what is already gone is not worth a notice.
        if (!(next.op.type === "delete" && error.status === 404)) rejected = true;
        landed++;
        reload = true;
      }
      writeQueue(readQueue().filter(item => item.uid !== next.uid));
      saveCache();
      emit();
    }
    emit();
    if (reload) void load();
  }

  function flush(): Promise<void> {
    flushing ??= sendQueue().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  async function load(): Promise<void> {
    if (!canSend()) return;
    if (loadFailed) {
      loadFailed = false;
      emit();
    }
    void flush();
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const before = landed;
        const loaded = await fetchNotebook(plan);
        if (!canSend()) return;
        if (landed === before) {
          server = loaded;
          saveCache();
          break;
        }
        // A write landed during the read: read again once the queue settles.
        if (flushing) await flushing;
      }
    } catch {
      loadFailed = true;
    }
    emit();
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isWatched: () => listeners.size > 0,
    enqueue(...ops: WorkoutOp[]) {
      rejected = false;
      writeQueue([...readQueue(), ...ops.map(op => ({ uid: crypto.randomUUID(), op }))]);
      emit();
      void flush();
    },
    flush,
    load,
    // Empties plan 2's notebook when the plan is removed. An unsent write must
    // not land afterwards (the next plan 2 would inherit it), so sending stops
    // first and the queue goes only once the server has emptied its copy.
    async empty() {
      paused = true;
      try {
        await flushing;
        await clearPlanTwoNotebook();
        landed++;
        writeQueue([]);
        server = null;
        sendFailed = false;
        saveCache();
      } finally {
        paused = false;
        emit();
      }
    },
  };
}

const stores = new Map<string, WorkoutStore>();

export function getWorkoutStore(userId: string, plan: PlanSlot): WorkoutStore {
  const key = `${userId}:${plan}`;
  let store = stores.get(key);
  if (!store) {
    store = createStore(userId, plan);
    stores.set(key, store);
  }
  return store;
}

// Runs while a confirmed account is signed in, on every page: sends what an
// earlier visit left unsent, then again on reconnect, on return to the app and
// every half minute (a weak signal fires no event).
export function startWorkoutSync(userId: string): () => void {
  confirmedUserId = userId;
  const both = [getWorkoutStore(userId, 1), getWorkoutStore(userId, 2)];
  // A notebook already on screen could not load before this.
  for (const store of both) void (store.isWatched() ? store.load() : store.flush());

  const flushAll = () => both.forEach(store => void store.flush());
  const onVisible = () => {
    if (document.visibilityState === "visible") flushAll();
  };
  const timer = window.setInterval(onVisible, RETRY_MS);
  window.addEventListener("online", flushAll);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    if (confirmedUserId === userId) confirmedUserId = null;
    window.clearInterval(timer);
    window.removeEventListener("online", flushAll);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
