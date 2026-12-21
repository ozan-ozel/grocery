// GET /api/item-category-memory?household_id=<id>            -> Row[]   (read)
// PUT /api/item-category-memory  { household_id, name_lower, category } -> Row (upsert)
//
// Every request authenticates to PostgREST as the caller's own Supabase
// session — RLS's item_category_memory_all policy backs the existing
// owner/invited household access, on top of requireHouseholdAccess.

import {
  requireUser,
  requireHouseholdAccess,
  userRestHeaders,
  authErrorResponse,
  type AuthUser,
  withSessionCookies,
} from "../lib/auth.js";

type Row = {
  name_lower: string;
  category: string;
};

const JSON_HEADERS = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

const SELECT_COLS = "name_lower,category";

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
  const method = request.method.toUpperCase();
  if (method === "GET") return handleGet(request, user);
  if (method === "PUT") return handleWrite(request, user);
  return json({ error: "method not allowed" }, 405);
  },
});

async function handleGet(request: Request, user: AuthUser): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    return json({ error: "supabase not configured" }, 500);
  }

  const url = new URL(request.url);
  const householdId = url.searchParams.get("household_id")?.trim();
  if (!householdId) {
    return json({ error: "expected ?household_id=<id>" }, 400);
  }

  let headers: Record<string, string>;
  try {
    headers = userRestHeaders(user);
  } catch (err) {
    return authErrorResponse(err);
  }

  // Same shape as api/state.ts's handleGet: the access check races the read
  // rather than queueing ahead of it. The read is speculative — its result is
  // never touched before `access` resolves successfully — and it runs under
  // the caller's own token, so RLS's item_category_memory_all policy already
  // returns nothing for a household they can't reach. Reads only; the PUT path
  // below still checks access strictly before writing.
  const [access, read] = await Promise.allSettled([
    requireHouseholdAccess(householdId, user),
    fetch(
      `${restBase(supabaseUrl)}/item_category_memory?select=${SELECT_COLS}&household_id=eq.${encodeURIComponent(
        householdId
      )}`,
      { headers }
    ),
  ]);
  if (access.status === "rejected") {
    return authErrorResponse(access.reason);
  }
  if (read.status === "rejected") {
    return json({ error: String(read.reason) }, 502);
  }

  try {
    const res = read.value;
    if (!res.ok) return json({ error: `supabase ${res.status}` }, 502);
    const rows = ((await res.json()) as unknown[]) ?? [];
    const coerced = rows.map(coerce).filter((r): r is Row => r !== null);
    return json(coerced, 200);
  } catch (err) {
    return json({ error: String(err) }, 502);
  }
}

async function handleWrite(request: Request, user: AuthUser): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    return json({ error: "supabase not configured" }, 500);
  }

  let body: { household_id?: unknown; name_lower?: unknown; category?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  const household_id = typeof body.household_id === "string" ? body.household_id.trim() : "";
  const name_lower = typeof body.name_lower === "string" ? body.name_lower.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  if (!household_id || !name_lower || !category) {
    return json({ error: "expected { household_id, name_lower, category }" }, 400);
  }

  try {
    await requireHouseholdAccess(household_id, user);
  } catch (err) {
    return authErrorResponse(err);
  }

  try {
    const res = await fetch(
      `${restBase(supabaseUrl)}/item_category_memory?select=${SELECT_COLS}`,
      {
        method: "POST",
        headers: {
          ...userRestHeaders(user),
          "content-type": "application/json",
          prefer: "resolution=merge-duplicates,return=representation",
        },
        body: JSON.stringify({ household_id, name_lower, category }),
      }
    );
    if (!res.ok) {
      const text = await res.text();
      return json({ error: `supabase ${res.status}: ${text}` }, 502);
    }
    const returned = (await res.json()) as unknown;
    const saved = Array.isArray(returned) ? returned.map(coerce).filter((r): r is Row => r !== null) : [];
    if (saved.length === 0) return json({ error: "supabase returned no row" }, 502);
    return json(saved[0], 200);
  } catch (err) {
    return json({ error: String(err) }, 502);
  }
}

function coerce(row: unknown): Row | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  if (typeof r.name_lower !== "string" || typeof r.category !== "string") return null;
  return { name_lower: r.name_lower, category: r.category };
}

function json(data: unknown, status: number) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
