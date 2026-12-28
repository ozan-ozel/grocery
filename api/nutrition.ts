// GET  /api/nutrition  ?q&limit&offset               -> Nutrition[]     (browse)
// POST /api/nutrition  { names: string[] }           -> Nutrition[]     (read)
// PUT  /api/nutrition  { rows: NutritionRow[] }      -> { saved }       (bulk upsert, ADMIN ONLY)
// GET  /api/keep-alive (rewrite, _resource=keep-alive) -> { ok }         (no session, Vercel cron)
//
// The reads proxy to PostgREST so the anon key stays server-side. The write
// uses the service_role key (also server-side) so RLS on public.nutrition can
// stay locked to reads only.
//
// public.nutrition is ONE global table shared by every household, so a write
// here changes what every user sees. PUT therefore requires requireAdmin()
// (the ADMIN_EMAILS allowlist in lib/auth.ts) on top of a normal session; the
// only client is the hidden maintenance modal in Settings. Reads stay open to
// any signed-in user.

import { requireUser, requireAdmin, authErrorResponse, withSessionCookies } from "../lib/auth.js";

// Türkiye/EU 14 — see src/lib/allergenClasses.ts for the canonical
// definition; duplicated here per this file's existing pattern of not
// cross-importing from src/ (a separate build/deploy target).
type AllergenClassId =
  | "gluten_cereals" | "crustaceans" | "eggs" | "fish" | "peanuts"
  | "soybeans" | "milk" | "tree_nuts" | "celery" | "mustard"
  | "sesame" | "sulphites" | "lupin" | "molluscs";

type AllergenClassMapping = {
  class: AllergenClassId;
  status: "present" | "confirmed_absent";
  source: "regulatory" | "curated";
};

type Nutrition = {
  name_tr: string;
  aliases: string[];
  source?: string;
  preparation_state?: string;
  is_active?: boolean;
  canonical_name?: string;
  equivalent_food_ids?: string[];
  equivalent_names?: string[];
  kcal_per_100: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  fiber_g: number;
  // Per 100 g. null = unknown (never 0); undefined = migration 36 not applied.
  sugar_g?: number | null;
  salt_g?: number | null;
  // Read-only through this endpoint — see validateWrite/WriteRow below,
  // which deliberately never accept it from client input. Curated
  // allergen data must not be alterable through the macro upload with no
  // review step.
  allergen_classes?: AllergenClassMapping[];
  // Opaque, stable canonical Food identity (Phase 9 Canonical Food Identity
  // implementation — see src/lib/foodIdentity.ts and
  // supabase/16-nutrition-food-id.sql). Read-only through this endpoint,
  // same as allergen_classes: WriteRow below has no food_id field, so a
  // client can never set or override it. Assigned by the database column's
  // own default (gen_random_uuid()) on first insert and left untouched by
  // every subsequent merge-duplicates upsert.
  food_id?: string;
};

const JSON_HEADERS = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

// GET/browse success responses only — deliberately a separate object rather
// than an edit to JSON_HEADERS, which every error and write response also
// uses and which must stay no-store.
//
// `private` is load-bearing, not decoration: this endpoint sits behind
// requireUser(), so the response is only ever served to an authenticated
// caller and must never be stored by a shared CDN, proxy, or Vercel's edge —
// only by the requesting browser itself. The 5-minute window matches
// browseNutritionCached's existing localStorage TTL over the same data
// (src/lib/nutrition.ts), so a macro edit's visible staleness is unchanged;
// this just also covers TTL misses and the offset > 0 pagination path, which
// bypass that cache entirely.
const BROWSE_CACHE_HEADERS = {
  "content-type": "application/json",
  "cache-control": "private, max-age=300, stale-while-revalidate=3600",
};

const MAX_NAMES = 200;
const BROWSE_LIMIT_DEFAULT = 60;
// High enough to pull the whole catalog in one request for the grouped
// "Tümü" view and the food picker — cheap for PostgREST, still capped so a
// caller can't force a pathological single query.
const BROWSE_LIMIT_MAX = 1000;
const LEGACY_SELECT_COLS =
  "name_tr,aliases,kcal_per_100,protein_g,fat_g,carbs_g,fiber_g,allergen_classes,food_id";
const CATALOG_SELECT_COLS = LEGACY_SELECT_COLS +
  ",source,preparation_state,is_active,canonical_name,equivalent_food_ids,equivalent_names";
const SELECT_COLS = CATALOG_SELECT_COLS + ",sugar_g,salt_g";

// Rolling migration: older databases remain readable until migrations 36 and 29
// are applied. Retry only a missing-column/schema-cache error, never an auth error.
async function readRows(url: string, headers: Record<string, string>): Promise<Response> {
  let response = await fetch(url, { headers });
  for (const cols of [CATALOG_SELECT_COLS, LEGACY_SELECT_COLS]) {
    if (response.ok) return response;
    const error = await response.clone().json().catch(() => null) as { code?: string } | null;
    if (error?.code !== "42703" && error?.code !== "PGRST204") return response;
    response = await fetch(url.replace(`select=${SELECT_COLS}`, `select=${cols}`), { headers });
  }
  return response;
}

function normalize(name: string): string {
  return name.trim().toLocaleLowerCase("tr-TR");
}

function restBase(url: string): string {
  return `${url.replace(/\/$/, "")}/rest/v1`;
}

export default withSessionCookies({
  async fetch(request: Request): Promise<Response> {
  const method = request.method.toUpperCase();
  // Before the session check: Vercel cron calls this without a cookie.
  if (method === "GET" && new URL(request.url).searchParams.get("_resource") === "keep-alive") {
    return handleKeepAlive();
  }
  try {
    const user = await requireUser(request);
    if (method === "PUT") requireAdmin(user);
  } catch (err) {
    return authErrorResponse(err);
  }
  if (method === "GET") return handleBrowse(request);
  if (method === "POST") return handleRead(request);
  if (method === "PUT") return handleWrite(request);
  return json({ error: "method not allowed" }, 405);
  },
});

// -------- KEEP-ALIVE -----------------------------------------------------------
// Supabase pauses a Free project after a week with too little database
// activity, so vercel.json's crons hit this to run one real query. Public on
// purpose: it reads a single row and returns none of it.

async function handleKeepAlive(): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    return json({ error: "supabase not configured" }, 500);
  }
  try {
    const res = await fetch(`${restBase(supabaseUrl)}/nutrition?select=name_tr&limit=1`, {
      headers: { apikey: anonKey, authorization: `Bearer ${anonKey}`, accept: "application/json" },
    });
    if (!res.ok) return json({ error: `supabase ${res.status}` }, 502);
    return json({ ok: true, commit: process.env.APP_COMMIT ?? null }, 200);
  } catch (err) {
    console.error("keep-alive failed", err);
    return json({ error: "supabase unreachable" }, 502);
  }
}

// -------- BROWSE / SEARCH ------------------------------------------------------
// GET /api/nutrition?q=<text>&limit=<n>&offset=<n> -> Nutrition[]
// Powers the "Tümü" (all foods) panel: a name search over the whole table,
// not just the caller-supplied names handleRead handles. Empty q still
// returns a page (alphabetical) so the panel isn't blank before typing.
// offset paginates the alphabetical list past the first page (the panel's
// "daha fazla göster" button) — without it, rows past `limit` (e.g. "tavuk
// göğsü") never appear when just scrolling, only when searched.

async function handleBrowse(request: Request): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    return json({ error: "supabase not configured" }, 500);
  }

  const url = new URL(request.url);
  const q = normalize(url.searchParams.get("q") ?? "");
  const rawLimit = Number(url.searchParams.get("limit"));
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(Math.floor(rawLimit), BROWSE_LIMIT_MAX)
    : BROWSE_LIMIT_DEFAULT;
  const rawOffset = Number(url.searchParams.get("offset"));
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;

  const headers = {
    apikey: anonKey,
    authorization: `Bearer ${anonKey}`,
    accept: "application/json",
  };

  let queryUrl = `${restBase(supabaseUrl)}/nutrition?select=${SELECT_COLS}&order=name_tr.asc&limit=${limit}&offset=${offset}`;
  if (q) {
    queryUrl += `&name_tr=ilike.*${encodeURIComponent(q)}*`;
  }

  try {
    const res = await readRows(queryUrl, headers);
    if (!res.ok) return json({ error: `supabase ${res.status}` }, 502);
    const rows = ((await res.json()) as unknown[]) ?? [];
    const coerced = rows.map(coerce).filter((n): n is Nutrition => n !== null);
    return new Response(JSON.stringify(coerced), {
      status: 200,
      headers: BROWSE_CACHE_HEADERS,
    });
  } catch (err) {
    return json({ error: String(err) }, 502);
  }
}

// -------- READ ---------------------------------------------------------------

async function handleRead(request: Request): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    return json({ error: "supabase not configured" }, 500);
  }

  let body: { names?: unknown };
  try {
    body = (await request.json()) as { names?: unknown };
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!Array.isArray(body.names)) {
    return json({ error: "expected { names: string[] }" }, 400);
  }

  const normalized = Array.from(
    new Set(
      body.names
        .filter((n): n is string => typeof n === "string")
        .map(normalize)
        .filter((n) => n.length > 0)
    )
  ).slice(0, MAX_NAMES);

  if (normalized.length === 0) return json([], 200);

  const headers = {
    apikey: anonKey,
    authorization: `Bearer ${anonKey}`,
    accept: "application/json",
  };

  const inList = `(${normalized.map(encodePgrstLiteral).join(",")})`;
  const ovList = `{${normalized.map(encodePgrstLiteral).join(",")}}`;

  const base = restBase(supabaseUrl);
  const byNameUrl = `${base}/nutrition?select=${SELECT_COLS}&name_tr=in.${inList}`;
  const byAliasUrl = `${base}/nutrition?select=${SELECT_COLS}&aliases=ov.${ovList}`;

  try {
    const [byName, byAlias] = await Promise.all([
      readRows(byNameUrl, headers),
      readRows(byAliasUrl, headers),
    ]);
    if (!byName.ok) return json({ error: `supabase ${byName.status}` }, 502);
    if (!byAlias.ok) return json({ error: `supabase ${byAlias.status}` }, 502);

    const merged = new Map<string, Nutrition>();
    for (const raw of ((await byName.json()) as unknown[]) ?? []) {
      const n = coerce(raw);
      if (n) merged.set(n.name_tr, n);
    }
    for (const raw of ((await byAlias.json()) as unknown[]) ?? []) {
      const n = coerce(raw);
      if (n && !merged.has(n.name_tr)) merged.set(n.name_tr, n);
    }
    return json([...merged.values()], 200);
  } catch (err) {
    return json({ error: String(err) }, 502);
  }
}

// -------- WRITE --------------------------------------------------------------

async function handleWrite(request: Request): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: "supabase not configured" }, 500);
  }

  let body: { rows?: unknown };
  try {
    body = (await request.json()) as { rows?: unknown };
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  if (!Array.isArray(body.rows)) {
    return json({ error: "expected { rows: NutritionRow[] }" }, 400);
  }
  const inputs: unknown[] = body.rows;

  if (inputs.length === 0) {
    return json({ error: "no rows" }, 400);
  }
  if (inputs.length > MAX_NAMES) {
    return json({ error: `too many rows (max ${MAX_NAMES})` }, 400);
  }

  const validated: WriteRow[] = [];
  const errors: { index: number; error: string }[] = [];
  for (let i = 0; i < inputs.length; i++) {
    const r = validateWrite(inputs[i]);
    if ("error" in r) errors.push({ index: i, error: r.error });
    else validated.push(r);
  }
  if (errors.length > 0) {
    return json({ error: "validation failed", details: errors }, 400);
  }

  const res = await fetch(`${restBase(supabaseUrl)}/nutrition?select=${SELECT_COLS}`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
      "content-type": "application/json",
      prefer: "resolution=merge-duplicates,return=representation",
    },
    body: JSON.stringify(validated),
  });

  if (!res.ok) {
    const text = await res.text();
    return json({ error: `supabase ${res.status}: ${text}` }, 502);
  }

  const returned = (await res.json()) as unknown;
  const saved: Nutrition[] = Array.isArray(returned)
    ? returned.map(coerce).filter((n): n is Nutrition => n !== null)
    : [];

  return json({ saved }, 200);
}

// -------- helpers ------------------------------------------------------------

type WriteRow = {
  name_tr: string;
  aliases: string[];
  kcal_per_100: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  fiber_g: number;
  // Left out of the upsert when not sent, so an upload without them keeps the stored values.
  sugar_g?: number | null;
  salt_g?: number | null;
  source?: string;
  preparation_state?: string;
};

function validateWrite(input: unknown): WriteRow | { error: string } {
  if (!input || typeof input !== "object") return { error: "row required" };
  const r = input as Record<string, unknown>;

  const name_tr = typeof r.name_tr === "string" ? normalize(r.name_tr) : "";
  if (!name_tr) return { error: "name_tr required" };
  for (const key of ["source", "preparation_state"]) {
    if (r[key] !== undefined && (typeof r[key] !== "string" || (r[key] as string).length > 500)) {
      return { error: `${key} must be a string of at most 500 characters` };
    }
  }

  const num = (key: string) => {
    const v = r[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
      return null;
    }
    return v;
  };
  const kcal = num("kcal_per_100");
  const protein = num("protein_g");
  const fat = num("fat_g");
  const carbs = num("carbs_g");
  const fiber = num("fiber_g");
  if (kcal === null || protein === null || fat === null || carbs === null || fiber === null) {
    return { error: "kcal_per_100, protein_g, fat_g, carbs_g, fiber_g must be non-negative numbers" };
  }

  for (const key of ["sugar_g", "salt_g"]) {
    if (r[key] !== undefined && r[key] !== null && num(key) === null) {
      return { error: `${key} must be a non-negative number or null` };
    }
  }

  const aliases: string[] = Array.isArray(r.aliases)
    ? r.aliases
        .filter((a): a is string => typeof a === "string")
        .map(normalize)
        .filter((a) => a.length > 0 && a !== name_tr)
    : [];

  return {
    name_tr,
    aliases,
    kcal_per_100: kcal,
    protein_g: protein,
    fat_g: fat,
    carbs_g: carbs,
    fiber_g: fiber,
    ...(r.sugar_g !== undefined ? { sugar_g: r.sugar_g as number | null } : {}),
    ...(r.salt_g !== undefined ? { salt_g: r.salt_g as number | null } : {}),
    ...(typeof r.source === "string" ? { source: r.source.trim() } : {}),
    ...(typeof r.preparation_state === "string" ? { preparation_state: r.preparation_state.trim() } : {}),
  };
}

function coerce(row: unknown): Nutrition | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  if (
    typeof r.name_tr !== "string" ||
    typeof r.kcal_per_100 !== "number" ||
    typeof r.protein_g !== "number" ||
    typeof r.fat_g !== "number" ||
    typeof r.carbs_g !== "number" ||
    typeof r.fiber_g !== "number"
  ) {
    return null;
  }
  const aliases: string[] = Array.isArray(r.aliases)
    ? r.aliases.filter((a): a is string => typeof a === "string")
    : [];
  // Passed through as-is from Supabase (already validated at write time by
  // the migration's seed data, not by this endpoint) rather than re-parsed
  // field-by-field — undefined/malformed shapes just don't populate the
  // catalog's allergen_classes for that row, never crash the whole read.
  const allergen_classes = Array.isArray(r.allergen_classes)
    ? (r.allergen_classes as AllergenClassMapping[])
    : undefined;
  // Absent (undefined) on a row read before supabase/16-nutrition-food-id.sql
  // has been applied — never fabricated here.
  const food_id = typeof r.food_id === "string" ? r.food_id : undefined;
  return {
    name_tr: r.name_tr,
    aliases,
    source: typeof r.source === "string" ? r.source : undefined,
    preparation_state: typeof r.preparation_state === "string" ? r.preparation_state : undefined,
    is_active: typeof r.is_active === "boolean" ? r.is_active : undefined,
    canonical_name: typeof r.canonical_name === "string" ? r.canonical_name : undefined,
    equivalent_food_ids: Array.isArray(r.equivalent_food_ids)
      ? r.equivalent_food_ids.filter((id): id is string => typeof id === "string") : undefined,
    equivalent_names: Array.isArray(r.equivalent_names)
      ? r.equivalent_names.filter((name): name is string => typeof name === "string") : undefined,
    kcal_per_100: r.kcal_per_100,
    protein_g: r.protein_g,
    fat_g: r.fat_g,
    carbs_g: r.carbs_g,
    fiber_g: r.fiber_g,
    sugar_g: typeof r.sugar_g === "number" || r.sugar_g === null ? r.sugar_g : undefined,
    salt_g: typeof r.salt_g === "number" || r.salt_g === null ? r.salt_g : undefined,
    allergen_classes,
    food_id,
  };
}

function encodePgrstLiteral(v: string): string {
  const escaped = v.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `"${encodeURIComponent(escaped)}"`;
}

function json(data: unknown, status: number) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
