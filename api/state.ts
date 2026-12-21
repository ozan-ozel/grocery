// Shared grocery state.
// Backed by the `sync_state` Supabase table (one row per tenant):
// household_id -> { version, state }. Concurrent PUTs are last-write-wins by
// design; the version check is an optimistic-concurrency guard, not a
// transaction. Fine for a household of 2-4.
//
// Every request authenticates to PostgREST as the caller's own Supabase
// session — RLS's sync_state_all / lists_select / items_select policies
// back the existing owner/invited household access, on top of
// requireHouseholdAccess.

import {
  requireUser,
  requireHouseholdAccess,
  userRestHeaders,
  authErrorResponse,
  type AuthUser,
  withSessionCookies,
} from "../lib/auth.js";

type Envelope = { version: number; state: unknown };

// Shape mirrors src/lib/store.ts State/List/Item. Kept as a local type so this
// function doesn't need to import client code.
type HydratedItem = {
  id: string;
  name: string;
  qty: string;
  checked: boolean;
  addedAt: number;
  category?: string;
};
type HydratedList = {
  id: string;
  title: string;
  createdAt: number;
  closedAt?: number;
  items: HydratedItem[];
};
type HydratedState = {
  lists: HydratedList[];
  activeId: string | null;
  version?: number;
  groupByCategory?: boolean;
};

const DEFAULT_TENANT = "default";

const JSON_HEADERS = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

function tenantIdFrom(request: Request): string {
  const url = new URL(request.url);
  const raw = url.searchParams.get("tenant")?.trim();
  if (!raw) return DEFAULT_TENANT;
  const safe = raw.replace(/[^a-zA-Z0-9_-]/g, "");
  return safe || DEFAULT_TENANT;
}

function restBase(url: string): string {
  return `${url.replace(/\/$/, "")}/rest/v1`;
}

export default withSessionCookies({
  async fetch(request: Request): Promise<Response> {
  let user: AuthUser;
  try {
    user = await requireUser(request);
  } catch (err) {
    return authErrorResponse(err);
  }
  const tenantId = tenantIdFrom(request);
  const method = request.method.toUpperCase();

  // GET runs its own access check concurrently with the read (see handleGet).
  // PUT keeps it strictly ahead of the write — a speculative mutation would
  // be a real vulnerability, unlike a speculative read.
  if (method === "GET") return handleGet(tenantId, user);
  if (method === "PUT") {
    try {
      await requireHouseholdAccess(tenantId, user);
    } catch (err) {
      return authErrorResponse(err);
    }
    return handlePut(request, tenantId, user);
  }
  // Unsupported method: answer 405 without looking the household up at all.
  // Identical for every tenant, so it says nothing about which households
  // exist or are reachable — strictly less than the old ordering, which
  // returned 404 here for an inaccessible tenant and 405 for an accessible one.
  return json({ error: "method not allowed" }, 405);
  },
});

async function fetchRow(
  supabaseUrl: string,
  headers: Record<string, string>,
  tenantId: string
): Promise<{ version: number; state: unknown } | null> {
  const response = await fetch(
    `${restBase(supabaseUrl)}/sync_state?household_id=eq.${encodeURIComponent(tenantId)}&select=version,state`,
    { headers }
  );
  if (!response.ok) throw new Error(`supabase ${response.status}`);
  const rows = (await response.json()) as Array<{ version: number; state: unknown }>;
  return rows[0] ?? null;
}

async function handleGet(tenantId: string, user: AuthUser): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    return json({ error: "supabase not configured" }, 500);
  }

  let headers: Record<string, string>;
  try {
    headers = userRestHeaders(user);
  } catch (err) {
    return authErrorResponse(err);
  }

  // The access check and the row read race each other instead of queueing —
  // roughly halving this endpoint's latency. The read is speculative and safe
  // on two independent counts: (1) nothing derived from it is touched, let
  // alone returned, until `access` has resolved successfully, and (2) it runs
  // under the caller's own Supabase token (userRestHeaders), so RLS's
  // sync_state_all policy already returns zero rows for a household they
  // can't see. requireHouseholdAccess stays as the documented first layer —
  // parallelized, it now costs nothing to keep.
  const [access, read] = await Promise.allSettled([
    requireHouseholdAccess(tenantId, user),
    fetchRow(supabaseUrl, headers, tenantId),
  ]);
  if (access.status === "rejected") {
    return authErrorResponse(access.reason);
  }
  if (read.status === "rejected") {
    console.error(`[state] Supabase read failed tenant=${tenantId}:`, read.reason);
    return json({ error: "storage read failed" }, 500);
  }
  const row = read.value;
  if (row) {
    return json({ version: row.version, state: row.state }, 200);
  }

  // No row for this tenant yet: try hydrating from Supabase (households/lists/items).
  // One-time bridge — the first client PUT will populate sync_state and this
  // path won't run again for that tenant.
  const hydrated = await hydrateFromSupabase(tenantId, user);
  if (hydrated) {
    console.info(`[state] hydrated tenant=${tenantId} from Supabase (${hydrated.lists.length} lists)`);
    return json({ version: 0, state: hydrated }, 200);
  }

  return json({ version: 0, state: null }, 200);
}

async function hydrateFromSupabase(householdId: string, user: AuthUser): Promise<HydratedState | null> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) return null;

  const base = restBase(supabaseUrl);
  const headers = userRestHeaders(user);

  try {
    const listsRes = await fetch(
      `${base}/lists?select=id,title,created_at,closed_at&household_id=eq.${encodeURIComponent(
        householdId
      )}&order=created_at.desc`,
      { headers }
    );
    if (!listsRes.ok) {
      console.error(`[state] hydrateFromSupabase: lists fetch failed tenant=${householdId} status=${listsRes.status}`);
      return null;
    }
    const listRows = (await listsRes.json()) as Array<{
      id: string;
      title: string;
      created_at: string;
      closed_at: string | null;
    }>;
    if (listRows.length === 0) return null;

    const listIds = listRows.map((l) => l.id);
    const inClause = `(${listIds.map((id) => `"${id}"`).join(",")})`;
    const itemsRes = await fetch(
      `${base}/items?select=id,list_id,name,qty,checked,category,added_at&list_id=in.${encodeURIComponent(
        inClause
      )}&order=added_at.asc`,
      { headers }
    );
    if (!itemsRes.ok) {
      console.error(`[state] hydrateFromSupabase: items fetch failed tenant=${householdId} status=${itemsRes.status}`);
      return null;
    }
    const itemRows = (await itemsRes.json()) as Array<{
      id: string;
      list_id: string;
      name: string;
      qty: string;
      checked: boolean;
      category: string | null;
      added_at: string;
    }>;

    const itemsByList = new Map<string, HydratedItem[]>();
    for (const row of itemRows) {
      const arr = itemsByList.get(row.list_id) ?? [];
      arr.push({
        id: row.id,
        name: row.name,
        qty: row.qty,
        checked: row.checked,
        addedAt: Date.parse(row.added_at),
        ...(row.category ? { category: row.category } : {}),
      });
      itemsByList.set(row.list_id, arr);
    }

    const lists: HydratedList[] = listRows.map((l) => ({
      id: l.id,
      title: l.title,
      createdAt: Date.parse(l.created_at),
      ...(l.closed_at ? { closedAt: Date.parse(l.closed_at) } : {}),
      items: itemsByList.get(l.id) ?? [],
    }));

    const active = lists.find((l) => l.closedAt === undefined);
    return {
      lists,
      activeId: active?.id ?? lists[0]?.id ?? null,
    };
  } catch (err) {
    console.error(`[state] hydrateFromSupabase threw tenant=${householdId}:`, err);
    return null;
  }
}

async function handlePut(request: Request, tenantId: string, user: AuthUser): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    return json({ error: "supabase not configured" }, 500);
  }

  let body: Envelope;
  try {
    body = (await request.json()) as Envelope;
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (typeof body?.version !== "number" || body.state == null) {
    return json({ error: "expected { version, state }" }, 400);
  }

  const base = restBase(supabaseUrl);
  const headers = {
    ...userRestHeaders(user),
    "content-type": "application/json",
    prefer: "return=representation",
  };

  try {
    // Attempt the optimistic-concurrency update first — succeeds whether or
    // not the row previously existed, as long as its version matches.
    const patchRes = await fetch(
      `${base}/sync_state?household_id=eq.${encodeURIComponent(tenantId)}&version=eq.${body.version}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          version: body.version + 1,
          state: body.state,
          updated_at: new Date().toISOString(),
        }),
      }
    );
    if (!patchRes.ok) {
      console.error(`[state] update failed tenant=${tenantId}:`, patchRes.status, await patchRes.text());
      return json({ error: "storage write failed" }, 500);
    }
    const updated = (await patchRes.json()) as Array<{ version: number }>;
    if (updated.length > 0) {
      return json({ version: updated[0].version }, 200);
    }

    // No row matched — either it doesn't exist yet, or the version is stale.
    const current = await fetchRow(supabaseUrl, userRestHeaders(user), tenantId);
    if (current) {
      console.warn(
        `[state] 409 conflict tenant=${tenantId} clientVersion=${body.version} serverVersion=${current.version}`
      );
      return json({ version: current.version, state: current.state }, 409);
    }

    // Genuinely new tenant: insert. ignore-duplicates guards a concurrent
    // first-write race between two clients.
    const insertRes = await fetch(`${base}/sync_state?on_conflict=household_id`, {
      method: "POST",
      headers: { ...headers, prefer: "return=representation,resolution=ignore-duplicates" },
      body: JSON.stringify({ household_id: tenantId, version: body.version + 1, state: body.state }),
    });
    if (!insertRes.ok) {
      console.error(`[state] insert failed tenant=${tenantId}:`, insertRes.status, await insertRes.text());
      return json({ error: "storage write failed" }, 500);
    }
    const inserted = (await insertRes.json()) as Array<{ version: number }>;
    if (inserted.length === 0) {
      const race = await fetchRow(supabaseUrl, userRestHeaders(user), tenantId);
      return json({ version: race?.version ?? 0, state: race?.state ?? null }, 409);
    }
    return json({ version: inserted[0].version }, 200);
  } catch (err) {
    console.error(`[state] Supabase write failed tenant=${tenantId}:`, err);
    return json({ error: "storage write failed" }, 500);
  }
}

function json(data: unknown, status: number) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
