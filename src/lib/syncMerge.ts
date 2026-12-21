// Three-way merge for the shopping state: what this device changed since the
// last sync (base -> local) is replayed onto what the server has now. Used when
// both sides moved on, typically because this device was offline in a store
// while someone else in the household edited the list.
//
// Rules: an edit beats no edit; if both edited the same field, this device
// wins; a deleted item stays deleted; a deleted list survives if the other side
// edited it.

import type { Item, List, State } from "./store";

// Key-order independent: Postgres jsonb reorders object keys, so a state that
// went to the server and back would otherwise never compare equal.
export function stableSerialize(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v
  );
}

const same = (a: unknown, b: unknown) => stableSerialize(a) === stableSerialize(b);
const nameKey = (i: Item) => i.name.toLocaleLowerCase("tr-TR");
const byName = (items: Item[]) => new Map(items.map((i) => [nameKey(i), i]));

// Every field this device changed since base, on top of the server's object.
function mergeFields<T extends object>(base: T, local: T, server: T): T {
  const out = { ...server };
  for (const key of new Set([...Object.keys(base), ...Object.keys(local)]) as Set<keyof T>) {
    if (!same(base[key], local[key])) out[key] = local[key];
  }
  return out;
}

function mergeItems(base: Item[], local: Item[], server: Item[]): Item[] {
  const baseById = new Map(base.map((i) => [i.id, i]));
  const localById = new Map(local.map((i) => [i.id, i]));
  const serverIds = new Set(server.map((i) => i.id));
  const out: Item[] = [];
  for (const s of server) {
    const b = baseById.get(s.id);
    const l = localById.get(s.id);
    // Known here and there but not in base: this device's own push arrived and
    // only the reply was lost, so its later edits are the newer copy.
    if (!b) out.push(l ?? s);
    else if (l) out.push(mergeFields(b, l, s));
  }
  const names = new Set(out.map(nameKey));
  for (const l of local) {
    if (baseById.has(l.id) || serverIds.has(l.id) || names.has(nameKey(l))) continue;
    out.push(l);
  }
  return out;
}

// The server already moved to another active list (midnight rollover or "yeni
// liste" on another device), whose carried-over items have new ids. Replay this
// device's edits to the old list onto the new one, matching items by name.
function replayByName(base: Item[], local: Item[], target: Item[]): Item[] {
  const baseNames = byName(base);
  const localNames = byName(local);
  const out: Item[] = [];
  for (const t of target) {
    const b = baseNames.get(nameKey(t));
    const l = localNames.get(nameKey(t));
    if (b && !l) continue;
    out.push(
      b && l
        ? {
            ...t,
            checked: b.checked !== l.checked ? l.checked : t.checked,
            qty: b.qty !== l.qty ? l.qty : t.qty,
          }
        : t
    );
  }
  const names = new Set(out.map(nameKey));
  for (const [name, l] of localNames) {
    if (!baseNames.has(name) && !names.has(name)) out.push(l);
  }
  return out;
}

export function mergeStates(base: State, local: State, server: State): State {
  const find = (s: State, id: string | null) => s.lists.find((l) => l.id === id);
  const oldActive = find(base, base.activeId);
  const newActive = find(server, server.activeId);
  const serverMovedOn = !!oldActive && !!newActive &&
    server.activeId !== base.activeId && server.activeId !== local.activeId;
  // A list this device opened on its own from the same old list; its items are
  // folded into the server's new list rather than leaving two current lists.
  const localFork =
    serverMovedOn && local.activeId !== base.activeId && !find(base, local.activeId)
      ? find(local, local.activeId)
      : undefined;

  const lists: List[] = [];
  for (const s of server.lists) {
    if (serverMovedOn && s.id === newActive.id) {
      const edited = find(local, oldActive.id)?.items ?? oldActive.items;
      const mine = localFork ? [...edited, ...localFork.items] : edited;
      lists.push({ ...s, items: replayByName(oldActive.items, mine, s.items) });
      continue;
    }
    const b = find(base, s.id);
    const l = find(local, s.id);
    if (serverMovedOn && s.id === oldActive.id) lists.push(s);
    else if (!b) lists.push(l ? { ...l, items: mergeItems([], l.items, s.items) } : s);
    else if (l) {
      const { items: _items, ...fields } = mergeFields(b, l, s);
      lists.push({ ...fields, items: mergeItems(b.items, l.items, s.items) });
    } else if (!same(b, s)) lists.push(s);
  }
  const kept = new Set(lists.map((l) => l.id));
  const extra = local.lists.filter((l) => {
    if (kept.has(l.id) || l.id === localFork?.id) return false;
    const b = find(base, l.id);
    return !b || (!find(server, l.id) && !same(b, l));
  });

  const all = [...extra, ...lists];
  const wanted = serverMovedOn || local.activeId === base.activeId ? server.activeId : local.activeId;
  return {
    ...server,
    lists: all,
    activeId: all.some((l) => l.id === wanted) ? wanted : (all[0]?.id ?? null),
    groupByCategory: same(base.groupByCategory, local.groupByCategory)
      ? server.groupByCategory
      : local.groupByCategory,
  };
}
