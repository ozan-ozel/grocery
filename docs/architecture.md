# Architecture

How the app is put together: data flow and invariants, the frontend, the API surface, auth and sessions, state
and persistence, tenants and RLS, the schema map, sync, boot loading, categorization, the nutrition backend, daily
rollover, the design/theming system and security boundaries. `CLAUDE.md` and [knowledge-map.md](knowledge-map.md)
only route here — this file is the canonical source for the subsystems below. Running, env vars, agent sessions and
deploys are in [operations.md](operations.md).

**For ordinary tasks, read only the relevant section(s), not the whole file** — `knowledge-map.md` says which
(list the headings with `grep -n '^## ' docs/architecture.md`). **For an explicit repository or architecture
analysis, read the whole file in Contents order.** A section carrying a *Verified against
code* line was checked against the source at the commit it names; the code is final on any volatile detail. An
unstamped section is accurate in structure but has not been re-verified.

For the React/Preact interop notes (why shadcn/ui's React source runs unmodified), see
README.md's "How shadcn/ui runs on Preact" section — not repeated here.

`src/lib/` groups multi-file domains into folders (`sync/`, `categorization/`) — the ones that
actually gained from it. `households.ts`, `nutrition.ts`, and `preferences.ts` stay flat at the
`src/lib/` root alongside `store.ts` and `utils.ts`: each is a single-file domain today, so a
folder would only add navigation depth with nothing to group. Promote one to a folder if it ever
grows a second file.

**Contents:** [Overview & data flow](#overview--data-flow) · [Core invariants](#core-invariants) ·
[Frontend](#frontend) · [API surface](#api-surface) · [Auth & session](#auth--session) ·
[State & persistence](#state--persistence) · [Tenants](#tenants) · [Supabase RLS](#supabase-rls) ·
[Persistence & schema map](#persistence--schema-map) · [Sync](#sync) · [Boot & data loading](#boot--data-loading) ·
[Categorization](#categorization) · [Nutrition](#nutrition) · [Personal meal planning](#personal-meal-planning) ·
[Deployment & environment](#deployment--environment) · [Daily rollover](#daily-rollover) ·
[Design tokens & theming](#design-tokens--theming) · [Security boundaries](#security-boundaries) ·
[Related docs](#related-docs)

## Overview & data flow

_Verified against code: 2026-09-21 @ 6f93963._

A Preact + shadcn/ui (Radix) + Tailwind v4 client (Vite) talks only to same-origin `/api/*` Vercel Functions
(`api/*.ts`, shared helpers in `lib/auth.ts`); those talk to Supabase (Postgres via PostgREST, plus Auth). The
browser never holds Supabase or Google credentials and runs no Supabase client: sign-in is a server-side Google
OAuth handshake that leaves an httpOnly session cookie (see "Auth & session").

```
browser (App.tsx + hooks, localStorage caches)
  └─ fetch /api/*  (cookie session)
       └─ Vercel Function (requireUser / requireHouseholdAccess = first layer)
            └─ PostgREST as the caller's own session  →  Postgres (RLS = second layer)
```

Data domains: **per-tenant list state** (one JSON blob per household, polling sync); **item-category memory**;
**households and invites**; **meal entries** and **preparation batches** (per household); **personal plan** and
**saved meals** (per user); **nutrition** (one global table); **auth**. localStorage holds device prefs and
per-tenant/per-user caches — see "State & persistence".

## Core invariants

Each is explained in the section named; break one only deliberately.

1. **No credentials in the client.** All data goes through `api/*`; the client bundle never receives Supabase or
   Google secrets, and localStorage never holds a token (only an identity hint) — "Auth & session", "Boot & data
   loading".
2. **Two authorization layers, neither replaces the other:** the function-layer checks (`requireUser`,
   `requireHouseholdAccess`) and Postgres RLS under the caller's own session — "Supabase RLS".
3. **A table's own SELECT policy must never re-query that same table** — "Supabase RLS".
4. **Enabling RLS on a table the app reads as the caller needs its policies in the same migration** — RLS with zero
   policies means "service role only", which broke production twice when a table was switched on too early
   (`supabase/11`, `18`). Zero policies is deliberate for `app_users`, `auth_user_map`, `agent_login_tokens` and
   `account_deletion_feedback`.
5. **`public.nutrition` is one global table**: writes are admin-only and fail closed, reads are open to signed-in
   users — "Nutrition".
6. **Sync is optimistic concurrency, last-write-wins by design** (stale `version` → 409, client adopts the server
   state) — "Sync".
7. **Sessions refresh server-side**: `requireUser()` refreshes an expired access token and every function that calls
   it exports through `withSessionCookies()` so the rotated cookies reach the browser on that same response —
   "Auth & session".
8. **Boot caches are cleared together** (sign-out, account deletion, confirmed 401, user change) — "Boot & data
   loading". User-scoped hooks mount only after `/api/auth-session` confirms the cookie's user; the shell is
   keyed by that user so account changes cannot reuse another account's in-memory profile.
9. **The project is at the 12-function Hobby limit**; new endpoints must fit an existing function or displace one —
   [operations.md](operations.md) § Deployment.
10. **`agent-login` is local-only, by its own checks and by deployment**, and is never merged into a deployed function —
    [operations.md](operations.md) § Environment.
11. **The secrets boundary** (what Claude may never touch) lives in `CLAUDE.md`.

## Frontend

_Verified against code: 2026-09-21 @ 6f93963._

`src/main.tsx` mounts `<App/>` inside an error boundary and a TanStack Query `QueryClientProvider`. `App.tsx`
composes the hooks in `src/hooks/` (see "State & persistence") and routes between five sections —
`Section = "alisveris" | "besin" | "yemek" | "kisisel" | "ayarlar"` in `src/hooks/useUiPrefs.ts` (shopping,
nutrition, meal plan, personal plan, settings). The Nutrition, Meal Plan, Personal Plan and Settings views are
`lazy()`-loaded behind per-section `Suspense` fallbacks, and the Turkish categorization engine is loaded lazily
(`src/lib/categorization/categorizeLazy.ts`). Some components are unreachable from the UI and some were archived
to `archive/` (see its README), so **trace `App.tsx`'s section routing to find the live component** before
editing screen-specific UI. `README.md` explains why shadcn/ui's React source runs unmodified on Preact.

## API surface

_Verified against code: 2026-09-21 @ 6f93963. Re-check a row against the function's header comment before relying
on a detail._

Twelve routable functions (the Hobby limit). "Caller session" means PostgREST is called with the caller's own
Supabase token (`userRestHeaders`), so RLS applies; `requireUser` and `requireHouseholdAccess` are the first
layer and themselves use the service role for their lookups.

| Function | Routes / methods | Data | Access |
| --- | --- | --- | --- |
| `households.ts` | `/api/households` GET (list, or `?id=`), POST, PATCH (rename), DELETE (owner) | `households` | caller session; `requireHouseholdAccess` on writes |
| `household-shares.ts` | `/api/household-shares` GET, POST, DELETE — owner only | `household_shares` | caller session; `requireHouseholdAccess({ ownerOnly })` |
| `state.ts` | `/api/state?tenant=` GET, PUT | `sync_state` (falls back to `lists`/`items` hydration) | caller session; a 405 answers without an access lookup |
| `item-category-memory.ts` | GET, PUT | `item_category_memory` | caller session |
| `meal-entries.ts` | GET (range), POST, PATCH (`quantity_g`, `position`, `eaten_at`), DELETE | `meal_entries` | caller session; service role only for `mealEntryHouseholdId` (finds an entry's household from its id) |
| `preparation-batches.ts` | GET, POST only (immutable snapshots) | `preparation_batches` | caller session |
| `personal-plan.ts` | `/api/personal-plan` GET, PUT (incl. optional `out_of_scope`); `/api/saved-meals` GET, POST, PATCH, DELETE via `vercel.json` rewrite (`?_resource=saved-meals`); `/api/weight-entries` GET, PUT, DELETE via rewrite (`?_resource=weight-entries`); `/api/workouts` GET, PUT, DELETE via rewrite (`?_resource=workouts`) | `personal_plan`, `saved_meals`, `weight_entries`, `workout_days`, `workout_exercises`, `workout_sets` | caller session, **per user** (`requireUser`, no household) |
| `nutrition.ts` | GET (browse), POST (by names), PUT (bulk upsert, **admin only**) | `nutrition` | reads: anon key server-side; PUT: `requireAdmin` then service role |
| `auth-google.ts` | public `/api/auth-google-start` and `/api/auth-callback` via rewrites (`?_action=start\|callback`) | Google OAuth + Supabase Auth | public; callback links identity with the service role |
| `auth-session.ts` | GET → identity hint `{ email, userId }`, 401 if none | — | `requireUser` |
| `auth-logout.ts` | POST → clears session cookies | — | no data access |
| `auth-delete-account.ts` | DELETE `{ reason?, otherText? }` | owned households, invites, `app_users`, the Auth user, optional reason | `requireUser`, then service role |

`/api/keep-alive` (rewrite onto `nutrition.ts`, `?_resource=keep-alive`) is public: GET reads one `nutrition` row
for the Vercel crons that keep the Supabase project from pausing ([operations.md](operations.md) § Deployment).

Not counted: `agent-login.ts` (excluded by `.vercelignore`, local-only). Rewrites live in `vercel.json`.

## Auth & session

_Verified against code: 2026-12-14 @ 8cf9f2b + `fix/session-refresh`._

**Sign-in** is a server-side Google OAuth handshake — no browser-side Supabase client. `auth-google.ts` talks to
Google's own `/o/oauth2/v2/auth` and `oauth2.googleapis.com/token` endpoints directly with `GOOGLE_CLIENT_ID` /
`GOOGLE_CLIENT_SECRET` (this app's own OAuth client, so Google's consent screen shows this app's own domain rather
than `*.supabase.co`) and hands the resulting Google ID token to Supabase via `signInWithIdToken()` to mint the
session — it does not go through Supabase's hosted `/auth/v1/authorize` relay. Both public paths
(`/api/auth-google-start` → `/api/auth-callback`) are one file, dispatched by the `_action` query param that
`vercel.json`'s rewrites inject (a deliberate merge to stay under the function limit). Short-lived return-to and
OAuth-state cookies carry the flow. External redirect-URI settings: [operations.md](operations.md) § External
configuration.

**Identity.** A Supabase Auth uuid is mapped to this app's pre-existing Google-`sub`-as-text identity
(`app_users.id`) through `auth_user_map`; `requireUser()` (`lib/auth.ts`) returns `{ userId, email, accessToken }`.

**Session cookies.** httpOnly Supabase cookies (`sb-<project-ref>-auth-token`, chunked into `.0`, `.1`, … when
large), written with `Path=/; HttpOnly; SameSite=Lax`, `Secure` when the request is https (`x-forwarded-proto`
honoured), and `@supabase/ssr`'s `Max-Age` of 400 days — so the cookie outlives the one-hour access token and the
refresh token inside it decides how long a session lasts (Supabase's session settings). One builder
(`sessionCookieHeader` in `lib/auth.ts`) produces every such header. The OAuth callback and sign-out write them
directly (`writableCookies`).

**Session refresh.** `requireUser()`'s `getSession()` refreshes the session when the access token has expired or is
within auth-js's 90-second margin; `getUser()` then reuses the new session (one `/auth/v1/token` call per request).
Its cookie adapter (`requestCookies`) queues the rotated cookies per `Request` and `withSessionCookies()` — which
wraps the default export of every function that calls `requireUser()` — appends them to whatever response the
handler returns, success or error, and marks that response `cache-control: no-store`. Two deliberate exceptions:
a batch made only of removals (the sign-out auth-js emits when a refresh is rejected) is dropped, so a request
holding an already-rotated refresh token cannot wipe the fresh cookies a parallel request just set (a dead session
keeps answering 401 until the next sign-in overwrites it); and a handler that writes its own `Set-Cookie`
(`auth-delete-account.ts`) owns the cookie state, so refreshed cookies are not added on top. Parallel refreshes
with the same refresh token are tolerated by Supabase's refresh-token reuse interval (default 10 s); at boot the
shell's single `/api/auth-session` call refreshes before user-scoped hooks fire their parallel requests anyway.
(Refresh was originally out of scope — `docs/superpowers/specs/2026-09-09-supabase-auth-migration-design.md`.)

**Client side.** Data calls in `src/lib/*` go through `apiFetch` (`src/lib/apiFetch.ts`): on a 401 it asks
`/api/auth-session` once (one shared check for simultaneous 401s) and, if that answers 200, retries the request
once; otherwise the caller sees the original 401. `useAuth` asks `/api/auth-session`, keeps an identity *hint* in `grocery.session.v1` to detect
account changes, and calls `clearBootCaches()` on sign-out, on a confirmed 401, and when the answer names a
different user ("Boot & data loading"). The shell waits for the confirmed identity before mounting user-scoped
hooks. **Account deletion** (`DELETE /api/auth-delete-account`, "Hesabı Sil") deletes the
caller's owned households (cascading their data), their invites into others' households, the `app_users` row
(cascading `personal_plan`, `saved_meals`, `auth_user_map`) and the Supabase Auth user, records an optional
anonymous reason last (`supabase/27`), and expires the cookies; households owned by someone else are left alone.
**Admin** writes use `requireAdmin` and `ADMIN_EMAILS` ("Nutrition"). The local-only agent login is described in
[operations.md](operations.md).

## State & persistence

**`App.tsx` owns the app's state by composing hooks** from `src/hooks/` (`useAuth`, `useTenants`,
`useListSync`, `useRollover`, `useUiPrefs`, …) and passing the results down through props — there is no
global store. List state is one object per tenant, held by `useListSync`. Server-backed meal-plan data
(`useMealPlan`, `useBatches`, `useSavedMeals`, `useFoodCatalog`) goes through TanStack Query
(`QueryClientProvider` in `src/main.tsx`). `src/lib/*.ts` holds pure logic and localStorage I/O;
components stay mostly presentational. To find which component is actually live for a screen, trace
`App.tsx`'s section routing rather than guessing from a component's name. Persistence is split across
several independent layers with different scopes:

| Layer                                          | Key(s) / store                                                                         | Scope             | Synced to server?                                    |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------- |
| Tenants (households)                           | Supabase `households` table, via `/api/households`                                     | shared (Supabase) | yes                                                  |
| List state (`{ lists, activeId, version }`)    | `grocery.state.v1:<tenantId>` (local cache) + Supabase `sync_state` table              | per tenant        | yes, via `api/state.ts`                              |
| Category overlay (renames/hide/reorder/custom) | `grocery.categories.v1`                                                                | device            | no                                                   |
| Item name → category memory                    | `grocery.itemCategories.v1:<tenantId>` (local cache) + Supabase `item_category_memory` | per tenant        | yes, via `api/item-category-memory.ts`               |
| UI prefs (theme, swipe mode)                   | `grocery.theme.v1`, `grocery.swipeMode.v1`                                             | device            | no                                                   |
| Onboarding quick-setup seen?                   | `grocery.onboarding.v1:<userId>`                                                        | device             | no                                                    |
| Personal plan profile (up to two plans) | `grocery.personalPlan.v2:<userId>` (local cache; `v1:<userId>` still written, primary plan only) + Supabase `personal_plan` table | per user | yes, via `api/personal-plan.ts` |
| Weight log ("Kilo takibi") | Supabase `weight_entries` table; no local copy of the series (the plan's synced weight/waist go into the personal plan cache) | per user, per plan | yes, via `api/personal-plan.ts` (`/api/weight-entries`) |
| Training notebook ("Antrenman defteri") | Supabase `workout_days` / `workout_exercises` / `workout_sets`; device copy `grocery.workoutCache.v1:<userId>:<plan>` (removed on sign-out) and unsent writes `grocery.workoutQueue.v1:<userId>:<plan>` (kept through sign-out, removed on account deletion) | per user, per plan | yes, via `api/personal-plan.ts` (`/api/workouts`) |
| Unsaved Kişisel Plan edit | `grocery.personalPlanDraft.v1:<userId>` = `{ plan, body, scope }` (`src/lib/planDraft.ts`) | per user, per browser | no — written while the edit differs from the saved plan, removed on save/discard/sign-out |
| Evdekiler corrections | `grocery.pantryEdits.v1:<tenantId>` = `{ date, added, removed }` (canonical `name_tr`s; `src/lib/pantryEdits.ts`) | per tenant, per browser | no — ignored once `date` is not today, removed on sign-out |
| Out-of-scope self-attestation (DEC-012) | `grocery.scopeAttestation.v1:<userId>` = `"out"` (absent = in scope) + `personal_plan.out_of_scope` (null = never answered) | per user | yes, with the profile's PUT (`src/lib/scopeAttestation.ts`); before a profile exists it stays in the browser until the first profile save |
| Boot cache (session hint, active tenant, sync base) | `grocery.session.v1`, `grocery.activeTenant.v1`, `grocery.syncBase.v1:<tenantId>` (`src/lib/bootCache.ts`, alongside the `grocery.state.v1:` mirror) | device | no |
| Nutrition catalog cache | `grocery.nutrition.v2` (`src/lib/nutrition.ts`): `{ row, ts }` per name, entries expire after 5 min; replaced wholesale by `rememberNutrition` after an upload | device | no (cache of `/api/nutrition`) |
| Nutrition browse cache | `grocery.nutrition.browse.v2` (`src/lib/nutrition.ts`, `browseNutritionCached`): first page only, one entry per query, expires after `BROWSE_CACHE_TTL_MS` (5 min); dropped whenever nutrition rows are saved | device | no (cache of `GET /api/nutrition`) |
| Meal-plan / nutrition UI prefs | `grocery.showNutritionValues.v1`, `grocery.shoppingTab.v1`, `grocery.mealPortion.v1`, `grocery.eveningIdeasOpen.v1` (`src/lib/preferences.ts`) | device | no |

Category customization stays device-local even though it's keyed by tenant. Item category memory
now syncs across devices for the same tenant (NUT-13): the local cache paints instantly, then a
background fetch merges in the server copy (server wins on conflict), and every explicit category
correction pushes to Supabase in addition to localStorage. Starting a new list stamps the old one with
`closedAt` and files it into History rather than deleting it; a list only goes away if the user
explicitly deletes it from History (`deleteList()` in `src/lib/listActions.ts`, undoable like any other
removal). `buildCatalog()` (`src/lib/store.ts`) collapses every item ever added across all *remaining*
lists into a name/count/last-bought table that backs the "Ürün ekle" autocomplete (`AddItem.tsx`) —
so deleting a History entry also drops its items' contribution to that aggregate. There is no
separate "Bul" tab/search view anymore: it was a near-duplicate of the same catalog-backed
suggestion list, so it was folded into `AddItem.tsx` (shows "en çok alınan" on focus even before
typing, with a "Tümünü göster" expand) rather than kept as its own tab.

**Several items in one line** (`src/lib/entryParser.ts`): made for phone dictation. `parseEntries()` splits the
"Ürün ekle" field at "+", the spoken word "artı", a comma, "virgül", ";" or a line break; "ve" and spaces never
split, and a comma between digits is a decimal. With two or more items the panel previews them instead of showing
suggestions. `parseEntry()` reads the amount of one item, including spoken numbers ("iki litre süt", "yarım kilo").

## Tenants

**Tenants** (`src/lib/store.ts` + `src/lib/households.ts`, driven by the `useTenants` hook) model separate
households. The tenant list isn't device-local: it's rows in Supabase's `households` table,
fetched/created/renamed/deleted through `/api/households` (`api/households.ts`, the caller's own Supabase
session for every verb, including reads). On boot `useTenants` (`src/hooks/useTenants.ts`, composed by
`App.tsx`) calls `listHouseholds()`; only a successful but *empty* answer seeds a first household — "Evim",
with a generated id — via `createHousehold()`, so a fresh project still boots. A `null` answer means the request
itself failed (expired cookie, 502, offline): the hook keeps the optimistic tenant and never seeds.
Deleting a household
(`DELETE /api/households?id=`) cascades `lists`/`items`/`item_category_memory`/`sync_state` via Supabase FK
constraints — no manual cleanup needed. Switching tenants tears down and recreates the sync channel: the effect
in `useListSync` (`src/hooks/useListSync.ts`) is keyed on `activeTenantId` and calls `sync.stop()` in its
cleanup, so a push from tenant A can never land on tenant B.

## Supabase RLS

`api/*.ts` (see `docs/superpowers/specs/2026-09-09-supabase-auth-migration-design.md` for the full
migration design) authenticates to PostgREST as **the caller's own Supabase session**
(`lib/auth.ts`'s `userRestHeaders`), not `anon`/`service_role`, so Postgres row-level security policies
on `households`/`lists`/`items`/`item_category_memory`/`meal_entries`/`preparation_batches`/
`sync_state`/`personal_plan`/`household_shares` (`supabase/19-auth-user-map-and-
rls.sql`) and `saved_meals` (`supabase/28-saved-meals.sql`, one per-user policy like `personal_plan`; `weight_entries`, `supabase/33-weight-entries.sql`, and the three `workout_*` tables, `supabase/35-workout-notebook.sql`, the same) are a real, independent second authorization layer behind the existing function-layer checks
(`requireUser`/`requireHouseholdAccess`) — not a replacement for them. Three
`security definer` helper functions do the real work so policies don't have to re-implement the same
logic: `current_app_user_id()` maps `auth.uid()` (a Supabase Auth uuid) to this app's pre-existing
Google-`sub`-as-text identity via `auth_user_map`, `has_household_access(hh_id)` checks
owner-or-invited access to a household, and `has_household_share(hh_id)` isolates the invite-lookup
half of that (see the recursion note below). They live in `app_private`, not `public`
(`supabase/22-security-definer-functions-to-private-schema.sql`) — `public` is the only schema
PostgREST exposes as `/rest/v1/rpc/*`, so a schema not on that list is unreachable by anon/authenticated
callers directly while remaining fully callable from RLS policies, which invoke functions via plain
schema-qualified SQL untouched by that setting. (An earlier attempt just revoked `EXECUTE` on the
`public`-schema versions per role — `supabase/21-security-definer-execute-grants.sql` — but Supabase's
linter flags a security-definer function as a warning for *any* role able to reach it via RPC, and
`authenticated` can't lose that grant without breaking every policy that calls it; moving schemas
instead of narrowing grants is what actually clears the warning.)

**Hard rule: a table's own SELECT policy must never re-query that same table.** `households_select` once
delegated to `has_household_access(id)`, whose sub-query back into `households` cannot see a row the same
`INSERT ... RETURNING *` is still creating (`api/households.ts` sends `Prefer: return=representation` on every
write), so every household creation failed with the exact same "new row violates row-level security policy"
message as a genuine `WITH CHECK` failure — even though the insert's own check was correct. The fix
(`supabase/20-households-select-returning-recursion-fix.sql`) compares `owner_id` on the row directly. The naive
alternative, inlining the `household_shares` lookup, recurses (`42P17: infinite recursion detected in policy`,
because `household_shares`'s own policy queries `households`), so that half stays in its own `security definer`
function, `has_household_share()`, which bypasses RLS instead of re-entering it. `households` is the only table
where this applies — every other table's policy checks *upward* into `households`, never its own table — unless a
future policy is written to re-query its own table. The full root-cause writeup is the header comment of migration
`20` (and NUT-53).

## Persistence & schema map

_Verified against code: 2026-09-21 @ 6f93963 (grep of `supabase/*.sql`); confirm a table's current shape in the
migration itself._

**Schema authority.** The schema is the numbered migration files `supabase/01`–`36`, applied by hand in order
(see [operations.md](operations.md) § External configuration). There is **no single canonical schema file**:
`01-schema.sql` holds only the early tables (`lists` and `items` are unused today), and the repo has **no
`CREATE TABLE` for `nutrition`** (only `ALTER`s and RLS in `14`, `16`, `24`, `29`, `36`), so the database cannot be rebuilt from
the repo alone. (`meal_entries` is created in both `01` and `07`, on purpose: `07` does `drop table if exists`
first and redefines it, so a fresh install in order still works — but re-running `07` on a database that holds
meal entries deletes them.) The columns `nutrition` is read with are visible in `api/nutrition.ts` (`SELECT_COLS`),
but their types and constraints are not recorded anywhere in the repo; capture them from the live database (a
schema-only dump of the table) before writing its `CREATE TABLE`. A change is a **new numbered file**, not an edit to an
applied one — `20` fixes `19`'s policy, `18` fixes `17`'s, `22` moves `21`'s functions. For column names and types,
read the migration that creates or alters the table.

| Table | Created / changed in | RLS policies | Served by |
| --- | --- | --- | --- |
| `households` | `01`; policy fix `20` | `19` | `households.ts` |
| `household_shares` (invites) | `05` | `19` | `household-shares.ts` |
| `sync_state` (list blob per tenant) | `06` | `19` | `state.ts` |
| `lists`, `items` | `01` | `19` | none (dead; only `state.ts` hydration reads them) |
| `item_category_memory` | `01` | `19` | `item-category-memory.ts` |
| `meal_entries` | `01` and `07`; `combo_id` `12`; `eaten_at` `32` | `19` | `meal-entries.ts` |
| `preparation_batches` | `17`; RLS drift fix `18` | `19` | `preparation-batches.ts` |
| `personal_plan` (per user) | `08`, `09`; exclusions `10`, `13`, `15`; second plan `30`; `out_of_scope` `31`; `activity_detail` `34` | `19` | `personal-plan.ts` |
| `saved_meals` (per user) | `28` | `28` | `personal-plan.ts` (`/api/saved-meals`) |
| `weight_entries` (per user and plan) | `33` | `33` | `personal-plan.ts` (`/api/weight-entries`) |
| `workout_days` (per user and plan), `workout_exercises`, `workout_sets` | `35` | `35` | `personal-plan.ts` (`/api/workouts`) |
| `nutrition` (global) | no CREATE in repo; `14`, `16`, `29`, `36` alter | `24` (SELECT only) | `nutrition.ts` |
| `app_private.nutrition_polish_20261029_backup` | `29` | RLS on, no policy; all grants revoked | none (rollback snapshot + applied marker) |
| `app_users` | `03` | RLS on, no policy (service role only) | `lib/auth.ts`, `auth-google.ts` |
| `auth_user_map` | `19` | RLS on, no policy (service role only) | `lib/auth.ts` |
| `agent_login_tokens` | `25` | RLS on, no policy (service role only) | none since 2026-12-27 (`agent-login` no longer uses tokens) |
| `account_deletion_feedback` | `27` | RLS on, no policy (service role only) | `auth-delete-account.ts` |
| `hidden_households` | `04`; FK index `23`; **dropped in `26`** | — | none |

RLS helper functions (`current_app_user_id()`, `has_household_access()`, `has_household_share()`) live in the
`app_private` schema (`19`, `21`, `22`); "Supabase RLS" explains why.

## Sync

**Sync** (`src/lib/sync/sync.ts` + `api/state.ts`) is a polling + optimistic-concurrency
scheme, not a websocket: the client polls `GET /api/state?tenant=<id>` every `POLL_MS` and on tab focus,
and pushes `PUT` `PUSH_DEBOUNCE_MS` after any local change (both constants sit at the top of
`src/lib/sync/sync.ts` — read them there, not from a number written here); a `PUT` with a stale `version` gets rejected with 409
and the current server state. The client keeps the last state both sides agreed on (`grocery.syncBase.v1:<tenantId>`)
and, whenever the server has moved on, replays its own unsent changes onto the server's copy
(`mergeStates()` in `src/lib/syncMerge.ts`: per item and per field, this device wins a same-field conflict,
deleted items stay deleted). Good enough for a household of 2-4, not a CRDT. States are compared with sorted keys
because `jsonb` reorders them. The backing store is the Supabase `sync_state` table
(one row per tenant — `household_id`, `version`, `state jsonb`; see `supabase/06-sync-state.sql`),
with the version check done via a conditional PostgREST `PATCH`. If `sync_state` has nothing for a
tenant yet, `state.ts` tries a one-time hydration from the Supabase `lists`/`items` tables
(`hydrateFromSupabase()`) before falling back to `state: null` — this only fires for a household that
exists via `/api/households` but has never had a first `/api/state` PUT.

A per-row Supabase CRUD path for `lists`/`items` (`supabase/01-schema.sql`) was scaffolded early on
(client wrappers in `src/lib/sync/`, function counterparts) as groundwork for eventually replacing
the single-blob-per-tenant sync with normalized per-row persistence, but nothing ever called it —
it was removed as dead code (the old, now-historical `docs/archive/roadmap.md` #1 sketched this direction; no live roadmap tracks it). `item_category_memory`
(also in `01-schema.sql`) is wired up — see the Categorization section below.

## Offline & PWA

- **Installable:** `public/manifest.webmanifest` and `public/icons/`.
- **Logo and boot splash:** a handwritten lowercase g (drawn with ChatGPT, then redrawn in the exact theme colours):
  red on white for the light theme (matching the home-screen icon), blue on slate for Arduvaz. `public/brand/mark-{light,dark}.png` feed `BrandMark`
  in `src/components/BrandMark.tsx`; CSS on `data-theme` picks the image. The boot splash (`BootSplash`, repeated inside
  `#app` in `index.html` so it paints before the script runs) shows the logo tile, the
  name and a loading bar. Android's own launch splash shows the icon first, at a size and position that vary per phone, so
  the two can never line up: ours starts blank white (the manifest's `background_color`), settles into the page colour over
  0.6 s and fades its content in after 0.25 s, instead of a second logo jumping into place. A quick start is over before it
  shows. Each later `BootSplash` is put on the static copy's animation clock, so a remount does not start it over. `mark-light.png` is the 1024 icon resized to 640 px. The service worker's version hash includes these
  files' bytes (`PUBLIC_PRECACHE` in `vite.config.ts`), so redrawing one updates installed phones. The home-screen icons in
  `public/icons/` are a red g on white (it stands out on dark and light wallpapers): Android does not switch a web app's icon by theme. The inline theme script in
  `index.html` applies the saved theme before that first paint; editing it changes the `sha256-` hash the CSP in
  `vercel.json` must carry.
- **Opening without a connection:** `pwa/sw.js` is a template that `vite.config.ts` fills with the built file list and
  emits as `/sw.js` (registered in production builds only). Pages are network-first with a 4 s limit, built files
  come from the cache, and `/api/*` is never touched. A new worker waits (no automatic `skipWaiting`), so an open page
  keeps its own chunks; `src/lib/swUpdate.ts` notices the waiting worker (it checks once at launch and again whenever
  the app returns to the foreground) and `UpdateBar` shows "Yeni sürüm hazır" above the bottom nav. **Yenile** posts `SKIP_WAITING`,
  and the page reloads on `controllerchange`; **Sonra** hides the bar until the next load. A first install on a
  device shows no bar. Settings' **Güncellemeleri denetle** (`checkForUpdate`) asks for a new `sw.js` at once and
  says what it found; with a version already waiting it reloads into it. While a version waits, the bottom nav's Ayarlar icon carries a
  signal-colour dot and that row reads "Yeni sürüm hazır" with a **Şimdi güncelle** button.
- **Who is signed in while offline:** when `/api/auth-session` can't be reached (or takes over 6 s) and a cached list
  exists, `useAuth` returns the remembered user as `offline`. Until the server confirms that identity, `apiFetch` holds
  reads and fails writes, only the shopping list is shown, and nothing is sent. A different user or a 401 drops the
  caches, **including unsent edits**; a 5xx does not.

## Boot & data loading

_Verified against code: 2026-09-21 @ 6f93963. Design record and measurements:
[the 2026-09-17-02 checkpoint](session-checkpoints/2026-09-17-02-boot-performance-waterfall.md)._

A reload first confirms `/api/auth-session`, showing a section-shaped skeleton while it waits. After that,
`/api/households`, `/api/personal-plan`, `/api/nutrition`, `/api/state` and `/api/item-category-memory` can start
from the shell's cached tenant and profile state without waiting for household reconciliation. The auth wait
was restored on 2026-10-29 after live QA reproduced an old cached profile being saved into a newly signed-in
account before identity confirmation.

- **`useTenants`** resolves `activeTenantId` synchronously from `?tenant=` or `grocery.activeTenant.v1`; the
  households fetch then *reconciles*. If the optimistic id is real it hands back the identical string, so no update
  fires — load-bearing, because `useListSync` keys its effect on `[activeTenantId]` and a new value tears down the
  in-flight sync channel. A `null` from `listHouseholds()` (401/502/network) is *not* "empty account": it must never
  trigger the seed-a-household branch.
- **`useAuth`** keeps a session hint (`grocery.session.v1`, `{ email, userId }`) to detect identity changes
  and invalidate caches. **`App.tsx`** mounts the shell only after the session check confirms a non-null `userId`,
  and keys the shell by that id. A remembered identity must never start user-scoped reads or writes under a
  different account's current cookie.
- **`useListSync`** paints from the `grocery.state.v1:<tenantId>` mirror; the first pull still decides via the
  version gate. `createSync` takes `initialState` (presetting `lastSentSerialized`, so a restored cache is not PUT
  straight back) and `onFirstPullSettled` (`useRollover` waits for it). `pull()` rebaselines when the version matches
  but the content differs — the local copy is newer, so it re-pushes rather than stranding an offline edit.
- **`src/lib/bootCache.ts` owns all boot-path keys** so `clearBootCaches()` can wipe them together: on sign-out, on
  account deletion, on a confirmed 401, and when `/api/auth-session` names a different `userId` than the hint.
- **Server side:** `requireUser()` runs its two remote hops concurrently, and `requireHouseholdAccess()` races the
  data read **on GET paths only**; `/api/nutrition` GET answers with `cache-control: private, max-age=300,
  stale-while-revalidate=3600`.

**Invariants — no authorization decision moved.** (1) The `sub` decoded locally (`claimedUid` in `lib/auth.ts`) is
only a speculative key for the `auth_user_map` lookup; its result is discarded unless `getUser()` independently
succeeds *and* returns the identical uuid. (2) The speculative GET reads run under the caller's own token, so RLS
already returns nothing for an unreachable household; `requireHouseholdAccess` was *not* replaced by RLS, and
PUT/POST/PATCH/DELETE still check access strictly first. (3) The session hint is an identity hint, never a token,
and authorizes nothing — every handler still validates the real cookie.

`clearBootCaches` also clears every account's cached personal plan and unsaved plan edit (`grocery.personalPlan.v1:*` / `v2:*`, `grocery.personalPlanDraft.v1:*`; the key
names live in `bootCache.ts`, and the server copy reloads on the next sign-in). It does not clear the older keys
(`grocery.nutrition.v2`, onboarding, theme/prefs) or the browser copy of the scope attestation
(`grocery.scopeAttestation.v1:*`, kept so an opt-out from calorie targets is not silently lost); those remain
isolated by the confirmed user id. **Not done:**
`getClaims()` / custom JWT claims (Phase 4d) and the asset work (self-hosted fonts). Open items:
[CURRENT_STATE.md](CURRENT_STATE.md).

## Categorization

**Categorization** is three layered pieces, in order of precedence when an item is added:

1. `src/lib/categorization/itemCategories.ts` — if this item name was ever manually assigned a category before
   (in this tenant), reuse it. `useItemCategories()` (`src/hooks/`) paints from the local cache
   immediately on tenant switch, then merges in `item_category_memory` from Supabase in the
   background (server wins on conflict); `rememberCategory()` writes both the local cache and a
   best-effort `PUT /api/item-category-memory` on every explicit correction, so a fix on one device
   reaches the others (NUT-13). Auto-guessed categories (layer 2 below) are never pushed — only
   explicit corrections are remembered.
2. `src/lib/categorization/categories.ts` — otherwise, `categorize(name)` guesses from the built-in Turkish grocery
   taxonomy (aisle layout modeled on Migros/CarrefourSA) using Snowball Turkish stemming, curated
   per-category keyword lists, and a head-noun fallback table for compound names like "chia tohumu"
   or "karabuğday ekmeği" that aren't worth enumerating explicitly.
3. `src/lib/categorization/userCategories.ts` — the built-in taxonomy plus per-device renames/hide/reorder/custom
   categories are merged via `mergeCategories()` into the list actually shown in the UI; `diger`
   ("Other") is treated as "uncategorized" everywhere and re-guessed on demand so classifier
   improvements retroactively apply without a data migration.

## Nutrition

**Nutrition is a separate backend**, not part of the synced list state. `src/lib/nutrition.ts` calls
`/api/nutrition` (`api/nutrition.ts`), which
proxies to a Supabase `nutrition` table via PostgREST: reads use the anon key, writes use the
service_role key, both kept server-side so the client never sees them.

**`public.nutrition` is one global table shared by every household — a write changes what every user
sees — so writes are admin-only.** `PUT /api/nutrition` (bulk `{ rows }` upsert, merge-duplicates on
`name_tr`) runs `requireAdmin()` from `lib/auth.ts` after `requireUser()`: the caller's
server-verified email must be in the comma-separated **`ADMIN_EMAILS`** env var, otherwise 403. The
check fails closed — an unset or empty `ADMIN_EMAILS` means nobody can write. Reads (`GET` browse,
`POST` by names) stay open to any signed-in user. RLS on the table also allows `SELECT` only
(`supabase/24-nutrition-rls.sql`), so a direct PostgREST write with the anon/user key is refused too.

There is no per-user edit of nutrition values in the app. Ways to change the data:

- **Hidden maintenance modal** — Settings → tap the page heading in the pause-separated rhythm
  1 · 3 · 2 · 7 (see `src/hooks/useTapSequence.ts`), which opens
  `src/components/dev/NutritionUploadModal.tsx` to paste a JSON array. The tap rhythm only hides the
  UI; it is *not* the security boundary — the endpoint's admin check is.
- **`scripts/upload-nutrition.ts`** — seeds `data/nutrition.json` straight to Supabase with the
  service-role key (no HTTP, no `ADMIN_EMAILS`).

**Catalog identity and retirement (`supabase/29-nutrition-catalog-polish.sql`).** Migration 29 adds optional
read columns `source`, `preparation_state`, `is_active`, `canonical_name`, `equivalent_food_ids` and
`equivalent_names`. Rows are never deleted: a duplicate or ambiguous food is retired with `is_active = false`,
keeps its `food_id`, and may point at an active twin via `canonical_name`. Pickers, browse/compare views and
recommendations hide inactive rows, while old meal entries, saved meals and batches still resolve them at
their original grams. `buildNutritionMap` (`src/lib/nutrition.ts`) follows only an explicit `canonical_name`,
never fuzzy matching. The equivalence arrays let a food-level exclusion recorded against either twin block
both (`matchesFoodIdentity` in `src/lib/foodExclusions.ts`); they are set by the migration against real
database ids, so a plain seed upload is not a substitute for it. Allergen-class mappings are added only as
known `present`; absence is never inferred. Until 36 or 29 is applied, `api/nutrition.ts` retries with the
older column lists on a missing-column error only. Data decisions and sources: `data/catalog-review-2026-10-29.md`.

**Sugar and salt (`supabase/36-nutrition-sugar-salt.sql`).** `sugar_g` (total sugar) and `salt_g` (salt, not sodium)
per 100 g are nullable: `null` is unknown and reads "bilinmiyor", never 0; `undefined` means the database has no such
column yet, and nothing is shown. Besin Değerleri's list and Karşılaştır show them. They are not in day totals,
targets or the comparison charts, because an unknown value would count as zero there. Sources: `data/README.md`.

`docs/nutrition-prompt.md` is a copy-paste LLM prompt for turning free-form nutrition text into the
row JSON both expect.

## Personal meal planning

The `Kişisel Plan` section is an additive personalization surface. It stores one adult profile per
signed-in *user*, not per household (a household can have several invited members): a row in the
`personal_plan` table (`supabase/08-personal-plan.sql`, `09-personal-plan-user-scoped.sql`) served by
`api/personal-plan.ts` (`GET`/`PUT`), mirrored in a local cache under `grocery.personalPlan.v2:<userId>`
(both plans; `v1` is still written with the primary plan's body plus the shared exclusions, for older bundles)
that paints first while the server copy wins (same pattern as item-category memory); before a session
exists it falls back to a bare device-local `v1` key with one plan only.

`PersonalPlanView` holds the page's state: edit mode and its draft, saving, plan switching, the weight-entry retries and
the jumps between values and sources. The parts it renders are their own files: `PlanProfileFields` (the Profil fields),
`PlanExclusions` ("Önerilmesin" and the allergen groups, with their own state), `PlanTargets` ("Günlük hedeflerin"),
`PlanCalculationNotes`, `PlanSources` (the citations and their badges) and `PlanDisclosure` (the folding card shell).

An account keeps up to **two named plans** (`supabase/30-personal-plan-second-plan.sql`): the top-level columns
are plan 1, `second_plan` (jsonb, null = none) holds plan 2's body and `active_plan` (1 or 2) says which one
drives the meal plan's targets. Food and allergen exclusions stay top-level and are shared by both plans.
Each plan's activity is either the five-level dropdown (`activity`, BMR × PAL point) or **"Sporlarımı gir"**
(`activity_detail` jsonb for plan 1, `second_plan.activity_detail` for plan 2, `supabase/34-personal-plan-activity-detail.sql`;
null = dropdown; `PlanBody.activityDetail` on the client): `PAL = 1.1 + daily-life increment + Σ sport increments`
with Krause 16e values (`src/lib/activityEnergy.ts`), and the macro rules use the dropdown level nearest that PAL
(`nearestActivityLevel`, also written to `activity`). `PUT` validates the detail (`parseActivityDetail`, a copy of
`isValidActivityDetail`'s limits) and writes the column only when the body carries the key (null clears it).
`PUT` writes `second_plan`/`active_plan` only when the body carries both, so an old client leaves them
untouched. On the client one shared store per user (`useMealPersonalization`, pure helpers in
`src/lib/personalPlans.ts`) serves every mount; `profile` is the active plan plus the shared exclusions. Only user
actions save, and a device that has not loaded the server copy this session sends no plan structure. In Kişisel
Plan the profile card opens folded to a one-line summary (plan name unless the plan switcher shows it, weight, goal;
the switcher stays visible) and unfolds with its chevron, with **Düzenle** (editing always shows it) or for a
source jump into it; it is locked until **Düzenle**: edits (plan name, profile fields, the scope attestation) sit
in a component draft, with the target summary previewing it, and are saved in one go by **Kaydet**
(`savePlanBody`) or dropped by **Vazgeç**. **Kaydet** is disabled while `validateProfile` reports an error (a cleared
number box reads as 0), with the errors listed above it; without valid age/height/weight the meal plan shows
`INVALID_PROFILE_MESSAGE` instead of the macro card. `api/personal-plan.ts` enforces the same ranges on PUT
(`PROFILE_RANGES`, a copy of `validateProfile`'s — keep them in sync) for plan 1 and `second_plan`, answering 400
rather than clamping; the client keeps the change locally and shows its "sunucuya kaydedilemedi" note. Leaving with unsaved changes — another bottom-nav section (App's
`selectSection` goes through `src/lib/leaveGuard.ts`) or the other plan — asks first (`UnsavedChangesDialog`:
Kaydet / Değişiklikleri at / Düzenlemeye dön). Edit mode also pushes a same-URL history entry
(`src/hooks/useHistoryEntry.ts`), so the phone's back button closes edit mode — asking first when something
changed — instead of leaving the app; every other way out pops that entry before moving on. A reload or tab
close with unsaved changes gets the browser's own `beforeunload` prompt (desktop; phones mostly skip it). Since a
phone can close the app silently, the open edit is also kept in `grocery.personalPlanDraft.v1:<userId>` while it
differs from the saved plan; on the next visit to that plan the card offers it back ("Kaydedilmemiş değişikliklerin
var": **At** / **Düzenlemeye devam et**) in place of **Düzenle**. The "Önerilmesin" exclusions are not part of the lock and still
save as they change; onboarding still writes through `update()`. It does not write meal plans, shopping lists, or the
legacy `meal_entries` API. The profile collects weight, height, age, an explicit sex-specific
equation convention, activity level, goal, and optional waist measurement. Gender identity is not
inferred from the equation convention.

Targets are estimates: Mifflin-St Jeor estimates resting energy, an activity multiplier estimates
maintenance energy, and maintenance/loss/gain targets apply conservative adjustments. BMI and waist
are context signals only, not diagnoses or direct calorie formulas. The first version is limited to
adults and does not provide automated targets for pregnancy, breastfeeding, minors, eating-disorder
recovery, medical conditions, therapeutic diets, or micronutrient adequacy.

The `Kaynakları göster` switch exposes a feature-to-source map. It links profile and energy
planning to the [NIDDK Body Weight Planner](https://www.niddk.nih.gov/bwp) and
[NCBI Endotext](https://www.ncbi.nlm.nih.gov/books/NBK278991/), activity (PAL) to
[FAO/WHO/UNU 2004 Table 5.3](https://www.fao.org/4/y5686e/y5686e07.htm),
macro/fiber ranges to the [National Academies DRI tables](https://www.ncbi.nlm.nih.gov/books/NBK545442/),
Endotext, Hector 2018, ACSM 2016 and *Sport Nutrition* 4e, per-meal protein to *Advanced Sports
Nutrition* 3e (p. 44) and Schoenfeld & Aragon 2018, baseline water to Krause 16e (p. 218) with the DRI
total-water AI as context, BMI/waist context to Endotext, and food values to
[USDA FoodData Central](https://fdc.nal.usda.gov/) plus Turkish product labels. Textbooks are cited by
name and page only; their text is never reproduced. These references support the formulas and
boundaries but do not turn the feature into medical advice.

### Weight log (Kilo takibi)

A dated weight (required) and waist (optional) series, one per named plan, in `weight_entries`
(`supabase/33-weight-entries.sql`): `id`, `user_id`, `plan` (1 or 2), `measured_on` (the device's local date),
`weight_kg`, `waist_cm`, unique on `(user_id, plan, measured_on)`, RLS per user. Account deletion cascades.
`api/personal-plan.ts` serves it (`?_resource=weight-entries`):

- `GET ?plan=1|2` lists a plan's entries, newest first.
- `PUT` creates or replaces the entry for `(plan, measured_on)`; with `id` it edits that entry (an entry never
  changes plan; moving it onto a taken date replaces the entry there). `waist_cm` left out keeps the stored
  value, `null` clears it.
- `PUT { plan, entries: [{ measured_on, weight_kg }] }` stores up to 500 dated weights in one upsert (all or none),
  each date once; a logged date gets the new weight and keeps its id and waist.
- `DELETE ?id=` removes one entry; `DELETE ?plan=2` empties plan 2's log.
- Writes are refused with 409 when there is no stored profile, or for plan 2 when there is no second plan.
  Dates run from 2000-01-01 to one day after the server's UTC date; ranges are `PROFILE_RANGES`.

**The series wins.** A plan's `weight_kg` is its latest entry by date and its `waist_cm` the latest entry that
has a waist. `PUT` and `DELETE ?id=` copy these onto `personal_plan` (plan 1: columns, plan 2: `second_plan`)
and return the plan's entries and values; deleting the only entry leaves the plan's values as they are. The
profile `PUT` also overrides the request's weight and waist from the log for a plan that has entries, so a
stale device cannot write an old weight back; if the log cannot be read, the profile save answers 502. Because
of this, clearing the waist in the profile does not stick once any of that plan's entries has a waist: the next
save takes the latest logged waist again (clear it in the entries instead). Plan 2's copy is a PATCH of the
whole `second_plan` object, so it is conditional on the row's `updated_at` as read (re-read and retried up to
three times); a profile `PUT` landing in between is never reverted. Plan 1 patches its two columns directly.

Client: `src/lib/weightLog.ts`; `applyPlanMeasurement` in `useMealPersonalization` updates the store and device
cache from a write response without scheduling a profile save. UI: `WeightLogCard` in Kişisel Plan (hidden
while editing or signed out; the latest entry, the four before it listed beside a 30-day chart, or "Son 30 günde kayıt yok" when that window is empty), `WeightEntrySheet`, `WeightHistorySheet`, `WeightChart` (a thin wrapper over `SeriesChart`, the hand-drawn SVG the training notebook shares). A
**Kaydet** that changes the weight, or sets a new waist, also writes today's entry (retried once after 1.5 s,
because the profile or plan 2 may not be stored yet). When the log, as the Kilo takibi card last loaded it, already
has a different entry for today, Kaydet first asks "Üzerine yazılsın mı?" (Vazgeç / Üzerine yaz); the leave
dialog's Kaydet keeps edit mode open and asks the same question. If both tries fail the entry stays pending (in memory, one slot
per plan, so a Kaydet on the other plan never drops it) and is resent by the entry banner's "Tekrar dene" and by
the profile banner's "Tekrar dene"; a later Kaydet on the same plan supersedes it, carrying over an unsent waist
for the same day. "Bu planı sil" stops a pending plan-2 retry, clears plan 2's log, and drops the pending plan-2
entry only once the plan is gone; if the clear fails the plan and its pending entry stay. **Eski kayıtları yapıştır**
(`WeightPasteSheet`, from the history sheet or the empty card) reads pasted lines such as `12.12 78,4` with
`src/lib/weightPaste.ts` and previews every line before saving: unread lines are listed with the reason, a date
without a year is its latest past occurrence, the last line wins on a repeated date, days already logged are
replaced only when their box is ticked, and the sheet says when the plan's weight will change.
The log is displayed only: no trend reading or target adjustment (`DEC-025`–`030` blocked;
scope: `docs/mvp-scope/body-composition-mvp.md`).

### Training notebook (Antrenman defteri)

Training days, the moves in them, and dated sets, one notebook per named plan (`supabase/35-workout-notebook.sql`).
A record only: nothing reads it for energy, PAL or macros. `plan` sits on the day; moves and sets cascade from their
parent. A move's `measure` (`reps` or `time`) never changes; a set has either `reps` with an optional `weight_kg`, or
`duration_sec`. `api/personal-plan.ts` serves it (`?_resource=workouts`):

- `GET ?plan=1|2` returns the whole notebook, nested. PostgREST's row cap (1000 by default) applies per move, so a
  move past that many sets would lose its oldest ones.
- `PUT` with `kind` `day` / `exercise` / `set` is an upsert by the client's id, so it can be repeated; `kind: "order"`
  takes the ordered ids of the days or of one day's moves. `DELETE ?kind=&id=` removes one row; `DELETE ?plan=2`
  empties plan 2's notebook ("Bu planı sil" calls it before removing the plan, and stops if it fails).
- Every write returns the changed container: the plan's days, the plan's moves, or one move's sets.

**Unsent writes.** `src/lib/workoutStore.ts` puts each write in a stored queue and sends it from there, in order; the
screens show the server's notebook with the queue applied over it. Only a 400 or 404 carrying this API's own error
text drops a write (with a notice), typically because its parent was deleted elsewhere; anything else keeps it.
`startWorkoutSync` (App shell) runs only while the server has confirmed the user, and resends on load, reconnect,
return to the app and every 30 s. The app opens only the shopping list when started offline, so the notebook itself
is reachable without a connection only if the app was already open.

UI: `WorkoutNotebookCard` (shown when `WeightLogCard` is), `WorkoutBoardSheet`, `WorkoutExerciseSheet`. Sets are
entered on the board itself (`WorkoutSetForm` inside a card, `WorkoutMoveForm` for a new move with its first set) or
in the move's sheet; the list with an open form or menu is wider than the others. The chart's
point for a date is its best single set, never a total. Pure helpers are in `src/lib/workoutLog.ts`. A day's colour is
its place in the order (`penColor` in `PenMark.tsx`, set as `--pen` on each list for `.notebook-list` / `.notebook-card`, the `--pen-1…7` tokens in `src/index.css`), never stored; the squared paper is the
`.graph-paper` class, passed to the sheet through `BottomSheet`'s `className`.

**Eski kayıtları yapıştır** (`WorkoutPasteSheet`, from the board or a move's sheet) reads typed or dictated sets with
`src/lib/workoutPaste.ts`: `21.12 18-12`, `17-8x3` (the smaller number is the count), `10 tekrar 20 kg`,
`21 Aralık şınav 10 artı 8`. Sets without a date are a week after the ones before them, `boş` skips a week, and a move on
several days is settled by a named day or the date's weekday. Unread text is listed with its reason; moves are never
created. A date that already has sets changes only when its box is ticked. Saving puts ordinary writes in the queue (no
endpoint of its own). It shares its layout (`PasteSheet`) and date reading (`src/lib/pastedText.ts`) with the weight log.

### Saved meals (Yemeklerim)

A user's own reusable meals live in the `saved_meals` table (`supabase/28-saved-meals.sql`): `id`,
`user_id`, `name`, `items` (jsonb, `[{ food_id, quantity_g }]`, where `food_id` is `nutrition.name_tr`
like `meal_entries.food_id`) and an optional `steps` (jsonb, free text). It is per user, not per
household, like `personal_plan`: RLS is one policy on `user_id =
app_private.current_app_user_id()`, and deleting the `app_users` row cascades, so account deletion
needed no change. A saved meal stores only foods and grams; totals are always derived from the live
nutrition catalog, and one with `steps` counts as a recipe (Tarifler) — there is no recipe table.

There is no `api/saved-meals.ts`. The project is at the 12-function Hobby limit, so `api/personal-plan.ts`
serves a second resource: `vercel.json` rewrites `/api/saved-meals` to
`/api/personal-plan?_resource=saved-meals` (GET list, POST create with a client id, PATCH `?id=`,
DELETE `?id=`; a per-user cap answers 409). The client side is `src/lib/savedMeals.ts` (type,
validation, the `savedMealToMeal` adapter that lets saved meals reuse every `Meal` helper, and the
fetch wrappers) and `src/hooks/useSavedMeals.ts`. The Yemekler sheet is `src/components/MealsSheet.tsx`
(tabs Yemeklerim / Hazır Yemekler / Tarifler / Evdekiler).

**Evdekiler** (`src/components/PantryTab.tsx`, pure logic in `src/lib/pantry.ts`, `DEC-065`) guesses what is at
home: the checked items of the active list and of lists closed in the last 7 days, mapped to a catalog
`name_tr` by exact identity only (the item's `foodId` = `Nutrition.food_id`, else `resolveFood` on its name —
never the shopping catalog's fuzzy matcher). The user removes or adds foods for the day (`pantryEdits.ts`).
Ready and saved meals that share at least one food are ranked by fewest missing foods, then preference tier,
soft conflicts, and — when targets apply — the same per-meal slot score as "Sana uygun"
(`scoreMealForSlot` in `mealRecommend.ts`); each row says "Evdekilerle hazır" or "Eksik: …". Like "Sana
uygun", the list keeps only meals that fit the sheet's slot (`fitsSlot`), with a "Tüm yemekleri göster" way out
(saved meals carry no tags and count as main meals). "Listeye ekle" beside "Eksik: …" adds the missing foods,
at the row's portion grams, to the active shopping list through MealPlanView's `onAddShoppingItem`; once all
are on the list it reads "Listede ✓" and a second tap removes them. Being on the list does not make a food
"at home" — only checking it off does. No table or endpoint: lists reach the sheet as props from App via
MealPlanView.

The limits (name length, item and step counts, characters per step, grams per item, and a per-user cap) are
enforced server-side in `api/personal-plan.ts` and partly mirrored in `SAVED_MEAL_LIMITS` in
`src/lib/savedMeals.ts` — read them there, not from a number written here. A client-side rejection or a server
400/409 shows one neutral Turkish failure message.

"Sana uygun" is `src/lib/mealRecommend.ts`: a pure function (no network, no AI) that filters the meals a
slot accepts, gives the slot a share of the day's remaining macros, picks the best portion tier per
meal with `scoreInstance`, and returns the top few. The per-slot weights (`SLOT_WEIGHT`) are MVP tuning
constants, not derived from a source. The `ara` slot accepts only meals tagged `ara-ogun`/`atistirmalik` (breakfast meals no
longer double as snacks), so its results are only as good as those tags in `data/ready-meals.json`.

**Planning macros (`src/lib/planningMacros.ts`).** Meal Plan, "Sana uygun" and the evening suggestions no
longer use each range's midpoint. `planningMacros(targets)` picks one point inside the existing protein/fat/
carb ranges whose 4/4/9 energy equals the calorie target (protein, then fat, nearest their midpoints; carbs
take the rest). If the ranges cannot meet the calorie target together it returns `null`: the summary card,
per-slot protein bands and recommendations are hidden and `INCOMPATIBLE_TARGETS_MESSAGE` is shown, while
logging still works. It prescribes nothing new; Kişisel Plan still shows the ranges. Product scope: `docs/mvp-scope/meal-construction-mvp.md`.

### Meal-plan undo history and meal cards

`src/lib/mealPlanHistory.ts` is a module-level, in-memory store (last 5 steps, cleared on reload, no redo)
that every `useMealPlan` mutator records into. It is a store rather than component state because Yemek
Planı's `useMealPlan` instance and `useRemainingToday`'s (which backs "Yedim") share the query cache but
not React state. `useMealPlan` splits each mutator into an unrecorded `apply*` core (optimistic cache write
plus the per-entry API call) and a recording wrapper; `undoLast` replays the inverses of the newest step in
reverse order through the cores, so undo never records itself. A removal records the entry's cache index so
a restored entry returns to its place. One user action is one step (`runAsOneStep`): adding a meal, "Yedim",
clearing a slot or the day. Components subscribe with `useMealPlanHistory`. Nothing here touches an
endpoint, table or persisted key; bulk clear is N parallel `DELETE /api/meal-entries?id=` calls.

**Planned vs eaten.** `meal_entries.eaten_at` (null = planned; `32`, which marked entries dated before the
day it ran as eaten) splits the day. "Yedim" on a meal slot (`MealContainer`) PATCHes every entry in it to
eaten, or back to planned when all are eaten — one undo step (`Change` kind `eaten`). "Yedim" on an evening
suggestion creates its entries already eaten. `MacroSummaryCard` ("GÜNÜN MAKROLARI") rings and colors the
eaten totals and shows the rest as "N plan" on each tile's own last line; the per-slot headers and the remaining budget behind the
evening suggestions still count the whole plan (`useMealPlan.eatenNutrition(eaten)` vs `dailyNutrition()`).

**Allergy warnings.** The "Ürünler" sheet lists every food, excluded ones too. `allergyWarning` (`src/lib/foodExclusions.ts`)
marks a food excluded as `allergy`, or `present` in a class excluded as `allergy`, in words, and Ekle then asks once more.
A class status of UNKNOWN is said once above the list and again on the picked food, never as a warning per food: most of
the catalog is unmapped, so that would bury the real ones. No warning is never presented as safe.
Planned foods that match carry an `AllergyBadge`, as does a folded meal holding one, by the viewer's own marks.

**Meals hidden by exclusions.** A hard allergen-class exclusion drops foods whose status is UNKNOWN as well as PRESENT, so
one group can hide every ready meal (no food is confirmed free of peanuts, for example). "Sevmiyorum" for a group is a taste, so it
drops PRESENT foods only (`hasHardAllergenClassExclusion`). The Yemekler sheet says how many meals are hidden and why
(`countHiddenMeals`, `src/lib/mealMatch.ts`).

**Frequent foods.** The "Ürünler" sheet (`FoodSearchModal`) opens with up to eight foods the household picked one by
one in the last 30 days, recent and often first, each with its last amount filled in (`src/hooks/useFrequentFoods.ts`).
It is derived from `meal_entries` (no table or key of its own); entries that came with a meal or a batch do not count,
and hard-excluded foods and allergen classes are left out of the section.

New entries get `position` = one past the slot's highest position, read from the live cache — the server
orders by `(date, slot, position)` only, so entries sharing a position come back in arbitrary order.

Meal cards are derived, not stored: `src/lib/mealGroups.ts` groups a slot's contiguous items that share a
`mealId` (the `combo_id` column; a repeated food starts a new group); a group of one renders plain. Names come
from the ready meals, the user's saved meals and the evening patterns.

## Deployment & environment

Running, configuring and deploying the app is in [operations.md](operations.md): the env-var inventory, how
`vercel dev` loads `.env`, agent sessions, `.vercelignore`, manual deploys and the function-count limit. The
boundaries that shape the architecture:

- **Vercel is the sole deploy target, and deploys are manual and developer-run** — pushing or merging to `master`
  never deploys.
- **The project is at the 12-function Hobby limit**, which is why `auth-google.ts` serves two public paths and
  `personal-plan.ts` serves `/api/saved-meals`, `/api/weight-entries` and `/api/workouts` (rewrites in `vercel.json`).
- **`agent-login.ts` is excluded from every deployment** by `.vercelignore`.
- **All Supabase and Google credentials are server-side env vars**; the frontend bundle reads none.

## Daily rollover

**Daily rollover** (`rolloverIfNeeded` in `store.ts`) is client-triggered, not a cron: it runs on
mount, on tenant switch, and on `visibilitychange`. If the active list was created on a previous
calendar day and has items, it's archived (`closedAt`) and a fresh list opens with unchecked items
carried over under new ids. Offered as an undo via the same `Undo` mechanism as item removal.

## Design tokens & theming

**Design tokens** live in `src/index.css` under `@theme` (Tailwind v4, no `tailwind.config`). Themes use
exactly one accent color (`--color-signal`) for both the progress fill and destructive actions —
`--color-destructive` is set equal to `--color-signal`. That single-accent look was never meant to be a
rule the rest of the palette has to follow, though: a theme is free to give destructive its own hue where
it reads better, so check a theme's own block rather than assuming. Quantities, counts, and dates use the
`.ledger` utility (`tabular-nums`, right-aligned, app's normal sans font) so they read as a stacked ledger
column — deliberately not a monospace font: most monospace stacks render a slashed zero to disambiguate it
from "O" in source code, which reads as a stray mark in a consumer nutrition/shopping context.

**Theming** is a picker, not a light/dark toggle. The available themes are `THEME_OPTIONS` in
`src/lib/preferences.ts` (read the list there; at the time of writing `light`/"Nane" and
`arduvaz`/"Arduvaz"). The picker once offered 9 and was cut back by an explicit product decision;
`loadTheme()` resets a stored retired theme to `light`. The default theme's tokens live on `:root` and
every other theme is a full `:root[data-theme="<id>"]` block in `index.css`. `ThemeSwitcher.tsx` renders the
picker, writes the chosen id to `data-theme` on `<html>`, and persists it via `grocery.theme.v1` in
`localStorage`. `THEME_META_COLOR` (also in `preferences.ts`) mirrors each theme's `--color-background` as
a literal hex for the PWA `theme-color` meta tag, since that can't read a CSS custom property; the inline
boot script in `index.html` repeats the Arduvaz hex, so changing it also changes that script's `sha256`
in `vercel.json`'s CSP (hash the script body from the built `dist/index.html`).

### UI patterns (Smooth Pill, bottom sheets)

The two shared UI patterns every new screen must reuse (`CLAUDE.md`'s `## UI patterns` stub points here).

- **Smooth Pill (SP)** — the standard tab style across the app: a light `bg-accent/50` container
  (`rounded-lg p-1`), with the active tab rendered as its own `bg-background` pill
  (`rounded-md`) and inactive tabs as plain `text-muted-foreground hover:text-foreground` text, no
  visible border. The active pill's depth comes from the global `.sp-trigger[data-state="active"]` /
  `[data-active="true"]` rule in [src/index.css](../src/index.css): a 1px inset ring all round plus a
  soft drop shadow, both tinted with `--color-signal` via `color-mix` (red on Nane, blue on Arduvaz,
  where the ring alone is used), so it stays theme-aware. The same rule marks the AppHeader title
  pencil chip and the active bottom-nav tab — there a single pill element slides between the tabs
  instead of each tab switching its own background.
- **Bottom-nav section changes** — `selectSection` (App.tsx) runs the switch and then
  `playPageEnter` ([src/lib/pageTransition.ts](../src/lib/pageTransition.ts)) fades `<main>` in with a small shift from
  the new tab's side. Not a View Transition on purpose: that freezes every frame while the new page renders, which
  made the nav's sliding pill stop halfway and jump on phones. With reduced motion the switch is instant. Each section keeps its own scroll position for the session (a
  ref in App), restored in a layout effect; a first visit starts at the top.
  Implemented once in [src/components/ui/smooth-pill.tsx](../src/components/ui/smooth-pill.tsx):
  `<SmoothPillTabs value={...} onChange={...} items={[{ value, label }]} />` for the common case
  (a plain button group not already wired to a Radix `Tabs` root — see its usage in
  [src/components/NutritionView.tsx](../src/components/NutritionView.tsx)), plus exported class
  constants (`SP_CONTAINER_CLASS`, `SP_TRIGGER_CLASS`) for a Radix `TabsTrigger` that must also
  drive a `Tabs` root elsewhere in the tree — see the Liste/Geçmiş/Kategoriler tabs in
  [src/components/AppHeader.tsx](../src/components/AppHeader.tsx). `SP_TRIGGER_CLASS` already cancels
  the base `TabsTrigger`'s default `border-b-2`/`data-[state=active]:border-foreground` underline
  (from [src/components/ui/tabs.tsx](../src/components/ui/tabs.tsx)), which otherwise draws a dark
  bottom border through the pill background — if you ever build a new Radix-based SP trigger by
  hand instead of using the constant, remember to cancel that underline yourself.

- **Bottom sheets** — build new ones on
  [src/components/ui/bottom-sheet.tsx](../src/components/ui/bottom-sheet.tsx) (backdrop, dialog, grabber,
  title + close header), not a hand-rolled overlay. It gives you swipe-down-to-dismiss from anywhere on
  the sheet (`useSwipeToDismiss`; mark a region `data-sheet-no-drag` to opt it out) and keyboard-aware
  sizing (the container tracks the visual viewport via the `--visual-vh`/`--visual-top`/`--kb-inset`
  vars that `useVisualViewportVars` publishes from `AppShell`). Give the sheet's scrolling list
  `min-h-0 overflow-y-auto overscroll-contain` so it — not the search field — shrinks under the
  keyboard. For a search whose results render inline below a field, call `useRevealAboveKeyboard`.
  The sheet is portaled to `<body>`: `<main>` becomes its own stacking context while the page change
  animates it, so an overlay rendered inside it could sit under the bottom nav. The same holds for
  `ConfirmModal`, `InfoModal` and `UnsavedChangesDialog`, which portal too. Every close path (X, backdrop,
  Escape, swipe) slides the sheet out before it unmounts; the modals fade on their cancel paths through
  `useExitTransition`.
  Pass `twoStage` for a tall sheet whose content can shrink: a swipe down first rests it at about half the screen,
  a second closes it, a swipe up restores it, and one long drag closes it at once. Focusing a field or a resize
  (the keyboard) restores full height. Such a sheet always opens at one fixed height (`85vh`), so its main area must be
  `min-h-0 flex-1`. Used by the training notebook, Kilo geçmişi, and the Meal Plan's Ürünler, Yemekler and batch sheets.
  Form fields inside a sheet: use `Field` (`PersonalPlanFields.tsx`), not `useId`; Preact restarts `useId`'s ids in a
  portaled sheet, so its labels would point at fields on the page behind it.

- **Press feedback on collapsible cards** — `flashPress` / `cancelPress` in
  [src/lib/pressFlash.ts](../src/lib/pressFlash.ts) play the `[data-press-flash]` glow (index.css) on
  pointerdown and drop it on pointercancel (the press became a scroll). Closed, the whole card glows; open,
  only its header row. Used by Kişisel Plan's Profil, "Varsayılan olarak dolduruldu", "Nasıl hesaplanıyor?",
  "Kaynaklar" and Kilo takibi.

- **Toasts** — use [src/components/ui/swipe-toast.tsx](../src/components/ui/swipe-toast.tsx) rather than a
  hand-rolled toast. It is the shared undo-toast shell (message, "Geri al", close) and dismisses on a
  horizontal swipe (`useSwipeToDismissX`, pointer events, `touch-action: pan-y`); a swipe dismisses only the
  toast and never triggers its action. `bottomRem` stacks a second toast above another.

## Security boundaries

_Verified against code: 2026-09-21 @ 6f93963 (grep of service-role use)._

- **Browser ↔ `/api/*`:** an httpOnly cookie session. Only `auth-google.ts` (start/callback) is public; every
  other function calls `requireUser()` first, except `auth-logout.ts` (it only clears cookies). Session cookies are
  written by the OAuth callback, sign-out, and — for a token refresh only — any `requireUser()` function through
  `withSessionCookies()`; all share one attribute builder (HttpOnly, SameSite=Lax, Secure on https).
- **Function ↔ PostgREST:** data requests use the caller's own Supabase token so RLS applies. The **service role**
  is used only where RLS cannot express the check: `requireUser`'s `auth_user_map` lookup and
  `requireHouseholdAccess` (`lib/auth.ts`), `meal-entries.ts`'s `mealEntryHouseholdId`, `nutrition.ts` PUT (after
  `requireAdmin`), `auth-google.ts`'s callback (identity linking), `auth-delete-account.ts`, and the two local-only
  login endpoints. Adding a service-role call is a security-relevant change — say why in the function's header.
- **Admin surface:** only `PUT /api/nutrition`, gated by `ADMIN_EMAILS` (fail-closed). The hidden Settings modal that
  calls it is a convenience, not the boundary.
- **Local-only login:** `agent-login` needs no secret, so its limits are the protection: `*@local.dev` accounts only,
  loopback requests only, never on a deployment; procedures and the never-merge rule are in [operations.md](operations.md).
- **Response headers:** `vercel.json` `headers` sets, on every route, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, a `Permissions-Policy` denying
  camera/microphone/geolocation/payment/usb, and HSTS (`max-age=63072000; includeSubDomains`). The CSP is
  **enforced** (`Content-Security-Policy`, since 2026-12-22, after a signed-in walk through every section showed no
  violations): `script-src` allows `'self'` plus the
  sha256 of the inline theme script in `index.html` (**recompute the hash if that script changes**), styles allow
  `'unsafe-inline'` and Google Fonts, `connect-src 'self'` plus the two Google Fonts hosts, which the service worker fetches (the app only calls same-origin `/api/*`; it never
  talks to Supabase directly). A new external origin (an image host, an analytics script, a direct Supabase call)
  is blocked until it is added to the matching directive, and a stale inline-script hash leaves the saved theme
  unapplied before first paint.
- **What Claude may never touch** (env files, secret values, and every route to them) is `CLAUDE.md`'s secrets
  boundary, not restated here.

## Related docs

[operations.md](operations.md) (run, env, deploy) · [knowledge-map.md](knowledge-map.md) (what to read for a task) ·
[superpowers/specs/](superpowers/specs/) and [superpowers/plans/](superpowers/plans/README.md) (why features were
designed as they were — SNAPSHOTs) · [CURRENT_STATE.md](CURRENT_STATE.md) (current state and open items) ·
`supabase/` (the schema, as ordered migrations).
