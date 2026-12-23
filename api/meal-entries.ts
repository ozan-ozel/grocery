// GET    /api/meal-entries?householdId=<id>&from=<date>&to=<date>  -> MealEntryRow[]  (read range)
// POST   /api/meal-entries                                          -> MealEntryRow    (create)
// PATCH  /api/meal-entries?id=<id>                                  -> MealEntryRow    (update; quantity_g, position, eaten_at)
// DELETE /api/meal-entries?id=<id>                                  -> { ok: true }    (delete)
//
// Persists the Meal Plan tab's daily food+quantity entries. Nutrition is
// never stored here. Every request authenticates to PostgREST as the
// caller's own Supabase session — RLS's meal_entries_all policy backs the
// existing owner/invited household access, on top of requireHouseholdAccess.
// The one lookup that must stay on service_role is mealEntryHouseholdId:
// resolving which household an entry belongs to, for a PATCH/DELETE that
// only has the entry's own id, needs to work even for an entry a stranger
// is trying to touch — the access decision comes after that lookup, not
// from it.

import {
  requireUser,
  requireHouseholdAccess,
  userRestHeaders,
  authErrorResponse,
  type AuthUser,
  withSessionCookies,
} from "../lib/auth.js";

export type MealEntryRow = {
  id: string;
  household_id: string;
  date: string;
  slot: string;
  food_id: string;
  quantity_g: number;
  position: number;
  combo_id: string | null;
  batch_id: string | null;
  // null = planned, not yet eaten (supabase/32-meal-entries-eaten-at.sql).
  eaten_at: string | null;
};

const JSON_HEADERS = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

const SELECT_COLS = "id,household_id,date,slot,food_id,quantity_g,position,combo_id,batch_id,eaten_at";

// eaten_at: an ISO timestamp, or null for "planned". Returns undefined when invalid.
function parseEatenAt(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return undefined;
  return new Date(value).toISOString();
}

const VALID_SLOTS = ["kahvalti", "ogle", "aksam", "ara"];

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
    if (method === "POST") return handleCreate(request, user);
    if (method === "PATCH") return handleUpdate(request, user);
    if (method === "DELETE") return handleDelete(request, user);
    return json({ error: "method not allowed" }, 405);
  },
});

async function mealEntryHouseholdId(entryId: string): Promise<string | null> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !serviceKey) throw new Error("supabase not configured");
  const headers = {
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    accept: "application/json",
  };
  const res = await fetch(
    `${restBase(supabaseUrl)}/meal_entries?id=eq.${encodeURIComponent(entryId)}&select=household_id`,
    { headers }
  );
  if (!res.ok) throw new Error(`supabase ${res.status}`);
  const rows = (await res.json()) as { household_id: string }[];
  return rows[0]?.household_id ?? null;
}

async function handleGet(request: Request, user: AuthUser): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    return json({ error: "supabase not configured" }, 500);
  }

  const url = new URL(request.url);
  const householdId = url.searchParams.get("householdId")?.trim();
  const from = url.searchParams.get("from")?.trim();
  const to = url.searchParams.get("to")?.trim();
  // DEC-069: fetch every allocation ever drawn from one batch, regardless of
  // date, instead of a day-range window — a batch can feed meals on any
  // number of days, so leftover derivation can't be bounded by from/to.
  const batchId = url.searchParams.get("batchId")?.trim();

  if (!householdId || (!batchId && (!from || !to))) {
    return json(
      { error: "expected ?householdId=<id>&from=<date>&to=<date>, or ?householdId=<id>&batchId=<id>" },
      400,
    );
  }

  try {
    await requireHouseholdAccess(householdId, user);
  } catch (err) {
    return authErrorResponse(err);
  }

  const headers = userRestHeaders(user);

  try {
    const target = batchId
      ? `${restBase(supabaseUrl)}/meal_entries?select=${SELECT_COLS}` +
        `&household_id=eq.${encodeURIComponent(householdId)}` +
        `&batch_id=eq.${encodeURIComponent(batchId)}` +
        `&order=date.asc,slot.asc,position.asc`
      : `${restBase(supabaseUrl)}/meal_entries?select=${SELECT_COLS}` +
        `&household_id=eq.${encodeURIComponent(householdId)}` +
        `&date=gte.${encodeURIComponent(from!)}&date=lte.${encodeURIComponent(to!)}` +
        `&order=date.asc,slot.asc,position.asc`;

    const response = await fetch(target, { headers });
    if (!response.ok) {
      return json({ error: `supabase ${response.status}` }, 502);
    }
    const data = (await response.json()) as MealEntryRow[];
    return json(data, 200);
  } catch (e) {
    return json({ error: `failed to fetch meal entries: ${e}` }, 500);
  }
}

async function handleCreate(request: Request, user: AuthUser): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    return json({ error: "supabase not configured" }, 500);
  }

  let body: {
    id?: unknown;
    household_id?: unknown;
    date?: unknown;
    slot?: unknown;
    food_id?: unknown;
    quantity_g?: unknown;
    position?: unknown;
    combo_id?: unknown;
    batch_id?: unknown;
    eaten_at?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  if (typeof body.id !== "string" || body.id.trim().length === 0) {
    return json({ error: "expected id: string (non-empty)" }, 400);
  }
  if (typeof body.household_id !== "string" || body.household_id.trim().length === 0) {
    return json({ error: "expected household_id: string (non-empty)" }, 400);
  }

  try {
    await requireHouseholdAccess(body.household_id.trim(), user);
  } catch (err) {
    return authErrorResponse(err);
  }

  if (typeof body.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
    return json({ error: "expected date: string (YYYY-MM-DD)" }, 400);
  }
  if (typeof body.slot !== "string" || !VALID_SLOTS.includes(body.slot)) {
    return json({ error: "expected slot: 'kahvalti' | 'ogle' | 'aksam' | 'ara'" }, 400);
  }
  if (typeof body.food_id !== "string" || body.food_id.trim().length === 0) {
    return json({ error: "expected food_id: string (non-empty)" }, 400);
  }
  if (typeof body.quantity_g !== "number" || !Number.isFinite(body.quantity_g) || body.quantity_g <= 0) {
    return json({ error: "expected quantity_g: positive number" }, 400);
  }
  if (
    body.combo_id !== undefined &&
    body.combo_id !== null &&
    (typeof body.combo_id !== "string" || body.combo_id.trim().length === 0)
  ) {
    return json({ error: "expected combo_id: string (non-empty) or null" }, 400);
  }
  if (
    body.batch_id !== undefined &&
    body.batch_id !== null &&
    (typeof body.batch_id !== "string" || body.batch_id.trim().length === 0)
  ) {
    return json({ error: "expected batch_id: string (non-empty) or null" }, 400);
  }
  const eatenAt = body.eaten_at === undefined ? null : parseEatenAt(body.eaten_at);
  if (eatenAt === undefined) {
    return json({ error: "expected eaten_at: ISO timestamp or null" }, 400);
  }

  const headers = {
    ...userRestHeaders(user),
    "content-type": "application/json",
    prefer: "return=representation",
  };

  const payload = {
    id: body.id.trim(),
    household_id: body.household_id.trim(),
    date: body.date,
    slot: body.slot,
    food_id: body.food_id.trim(),
    quantity_g: body.quantity_g,
    position: typeof body.position === "number" ? body.position : 0,
    combo_id: typeof body.combo_id === "string" ? body.combo_id.trim() : null,
    batch_id: typeof body.batch_id === "string" ? body.batch_id.trim() : null,
    // Left out when null so a create still works against a pre-32 table.
    ...(eatenAt !== null ? { eaten_at: eatenAt } : {}),
  };

  try {
    const response = await fetch(`${restBase(supabaseUrl)}/meal_entries`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const errorData = await response.text();
      return json(
        { error: `supabase ${response.status}`, details: errorData },
        response.status === 409 ? 409 : 502
      );
    }
    const data = (await response.json()) as MealEntryRow[];
    if (data.length === 0) return json({ error: "meal entry creation failed" }, 500);
    return json(data[0], 201);
  } catch (e) {
    return json({ error: `failed to create meal entry: ${e}` }, 500);
  }
}

async function handleUpdate(request: Request, user: AuthUser): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    return json({ error: "supabase not configured" }, 500);
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id")?.trim();
  if (!id) {
    return json({ error: "expected ?id=<meal_entry_id>" }, 400);
  }

  let householdId: string | null;
  try {
    householdId = await mealEntryHouseholdId(id);
  } catch (e) {
    return json({ error: `failed to look up meal entry: ${e}` }, 502);
  }
  if (householdId === null) return json({ error: "not found" }, 404);
  try {
    await requireHouseholdAccess(householdId, user);
  } catch (err) {
    return authErrorResponse(err);
  }

  let body: { quantity_g?: unknown; position?: unknown; eaten_at?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  const payload: Record<string, unknown> = {};
  if (body.quantity_g !== undefined) {
    if (typeof body.quantity_g !== "number" || !Number.isFinite(body.quantity_g) || body.quantity_g <= 0) {
      return json({ error: "quantity_g must be a positive number" }, 400);
    }
    payload.quantity_g = body.quantity_g;
  }
  if (typeof body.position === "number") payload.position = body.position;
  if (body.eaten_at !== undefined) {
    const eatenAt = parseEatenAt(body.eaten_at);
    if (eatenAt === undefined) return json({ error: "eaten_at must be an ISO timestamp or null" }, 400);
    payload.eaten_at = eatenAt;
  }

  if (Object.keys(payload).length === 0) {
    return json({ error: "no fields to update (quantity_g, position, eaten_at)" }, 400);
  }

  const headers = {
    ...userRestHeaders(user),
    "content-type": "application/json",
    prefer: "return=representation",
  };

  try {
    const response = await fetch(
      `${restBase(supabaseUrl)}/meal_entries?id=eq.${encodeURIComponent(id)}`,
      { method: "PATCH", headers, body: JSON.stringify(payload) }
    );
    if (!response.ok) {
      const errorData = await response.text();
      return json(
        { error: `supabase ${response.status}`, details: errorData },
        response.status === 404 ? 404 : 502
      );
    }
    const data = (await response.json()) as MealEntryRow[];
    if (data.length === 0) return json({ error: "meal entry not found" }, 404);
    return json(data[0], 200);
  } catch (e) {
    return json({ error: `failed to update meal entry: ${e}` }, 500);
  }
}

async function handleDelete(request: Request, user: AuthUser): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    return json({ error: "supabase not configured" }, 500);
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id")?.trim();
  if (!id) {
    return json({ error: "expected ?id=<meal_entry_id>" }, 400);
  }

  let householdId: string | null;
  try {
    householdId = await mealEntryHouseholdId(id);
  } catch (e) {
    return json({ error: `failed to look up meal entry: ${e}` }, 502);
  }
  if (householdId === null) return json({ error: "not found" }, 404);
  try {
    await requireHouseholdAccess(householdId, user);
  } catch (err) {
    return authErrorResponse(err);
  }

  const headers = userRestHeaders(user);

  try {
    const response = await fetch(
      `${restBase(supabaseUrl)}/meal_entries?id=eq.${encodeURIComponent(id)}`,
      { method: "DELETE", headers }
    );
    if (!response.ok) {
      const errorData = await response.text();
      return json({ error: `supabase ${response.status}`, details: errorData }, 502);
    }
    return json({ ok: true }, 200);
  } catch (e) {
    return json({ error: `failed to delete meal entry: ${e}` }, 500);
  }
}

function json(data: unknown, status: number) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
