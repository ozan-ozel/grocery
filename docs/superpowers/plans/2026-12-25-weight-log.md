# Weight Log ("Kilo takibi") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Work on branch `feature/weight-log` in the shared checkout (no worktrees). **Do not commit, merge, push or
> deploy** — the developer commits after testing (CLAUDE.md § Git shorthand).

**Goal:** A dated weight (and optional waist) log per personal plan, entered from a "Kilo takibi" card in Kişisel
Plan, where each plan's weight always equals its latest entry.

**Architecture:** A new `weight_entries` table (migration 33) served as `?_resource=weight-entries` inside
`api/personal-plan.ts` (rewrite `/api/weight-entries`). Every entry write re-derives the plan's `weight_kg` /
`waist_cm` from the series, and the profile `PUT` overrides those fields from the series for any plan that has
entries. The client adds a small API/helpers module, a store hook to apply the new plan values, an SVG chart and
two bottom sheets.

**Tech Stack:** Preact + TypeScript (Vite, Tailwind v4, shadcn via `preact/compat`), Vercel Function, Supabase
PostgREST + RLS.

**Spec:** [`docs/superpowers/specs/2026-12-25-weight-log-design.md`](../specs/2026-12-25-weight-log-design.md)

## Global Constraints

- No new `api/*.ts` file (12-function Hobby limit); everything server-side goes in `api/personal-plan.ts`.
- No test framework or test files. Checks: `npm run build`, `npx --no-install tsc -p api/tsconfig.json`, throwaway
  scripts in the session scratchpad (deleted after), and a final QATEST.
- Never read or touch `.env*` or secret values; never run `agent-mint`, `node --env-file`, `vercel env pull`.
- Migration 33 is applied by the developer in the Supabase SQL editor; do not try to run it.
- Ranges (same as `PROFILE_RANGES` / `validateProfile`): weight 35–300 kg, waist 40–250 cm. kg and cm only.
- Dates: `measured_on` is the device's local date `YYYY-MM-DD`; server accepts ≤ (UTC today + 1 day) and
  ≥ `2000-01-01`. One entry per (user, plan, date).
- No interpretation copy: no trend words, no advice, no smoothing.
- User-facing copy is Turkish; new sheets use `BottomSheet` (`src/components/ui/bottom-sheet.tsx`), lists inside
  get `min-h-0 overflow-y-auto overscroll-contain`; any tabs inside a sheet use `SmoothPillTabs surface="card"`.

## Review Focus

1. An entry made between 00:00 and 03:00 Turkish time is accepted and dated the local day (server is UTC).
2. A stale profile `PUT` (old weight from another device) does not move a plan's weight away from its latest entry.
3. Deleting the latest entry moves the plan weight to the previous entry; deleting the only entry leaves it as is.
4. Removing plan 2 and adding a new plan 2 gives an empty log, even if done within the 600 ms save debounce.
5. "82,4" in the weight box saves 82.4; 30 kg or a future date is refused in the form with a message, not sent.

Each line has a check in the owning task (Tasks 1–2 by script against the handler logic, Task 4 and Task 5 live).

---

### Task 1: Table and the weight-entries resource

**Files:**
- Create: `supabase/33-weight-entries.sql`
- Modify: `api/personal-plan.ts` (routing at the `_resource` check; new section at the bottom, like saved meals)
- Modify: `vercel.json` (`rewrites`)

**Interfaces:**
- Produces (HTTP, all `requireUser`, scoped by session `userId`, `userRestHeaders(user)`):
  - `GET /api/weight-entries?plan=1|2` → `WeightEntryRow[]`, `measured_on` desc.
  - `PUT /api/weight-entries` body `{ id?: string; plan: 1|2; measured_on: string; weight_kg: number; waist_cm?: number | null }`
    → `WeightWriteResponse`. `waist_cm` absent = keep the existing row's waist; `null` = clear.
  - `DELETE /api/weight-entries?id=<id>` → `WeightWriteResponse`.
  - `DELETE /api/weight-entries?plan=2` → `{ ok: true }` (empties plan 2's log; no plan patch).
  - Errors: 400 invalid input (message names the field), 404 unknown `id`, 409 `"no profile"` (no
    `personal_plan` row) or `"no second plan"` (plan 2 write while `second_plan` is null).
- Types (in `api/personal-plan.ts`):
  ```ts
  type WeightEntryRow = { id: string; plan: 1 | 2; measured_on: string; weight_kg: number; waist_cm: number | null };
  type WeightWriteResponse = { entries: WeightEntryRow[]; plan_weight_kg: number; plan_waist_cm: number | null };
  ```
  `entries` = the plan's full list after the write (desc); `plan_*` = the plan's values after the sync.
- Produces for Task 2: `latestPlanValues(rows: WeightEntryRow[]): { weight_kg: number; waist_cm: number | null } | null`
  (rows in any order; `weight_kg` from the latest `measured_on`, `waist_cm` from the latest row with a waist, `null`
  when `rows` is empty) and `parseMeasuredOn(v: unknown, nowUtc: Date): string | null`.

- [ ] **Step 1: Write `supabase/33-weight-entries.sql`** — table exactly as the spec's Data section
  (`id text pk`, `user_id text not null references public.app_users(id) on delete cascade`, `plan smallint not null
  check (plan in (1,2))`, `measured_on date not null`, `weight_kg numeric not null check (weight_kg between 35 and
  300)`, `waist_cm numeric check (waist_cm between 40 and 250)`, `created_at`/`updated_at timestamptz not null
  default now()`), `unique (user_id, plan, measured_on)`, index `(user_id, plan, measured_on desc)`, RLS policy
  `weight_entries_all` copied from `saved_meals_all` in 28. Header comment in 28's style; idempotent.
- [ ] **Step 2: Add the rewrite** `{ "source": "/api/weight-entries", "destination": "/api/personal-plan?_resource=weight-entries" }`
  next to the saved-meals one.
- [ ] **Step 3: Implement the resource** — `handleWeightEntries(request, user, url)` routed beside
  `handleSavedMeals`; update the file's top comment block with the four routes.
  - `PUT` algorithm (determines the one-per-day rule): look up row X at (plan, measured_on). With `id` (editing
    row E, 404 if E is not the caller's): if X exists and X.id ≠ E.id, delete X; patch E. Without `id`: if X exists,
    patch X (keep X's waist when `waist_cm` is absent); else insert with `crypto.randomUUID()`.
  - After every `PUT`/`DELETE ?id`: `syncPlanFromEntries(user, plan)` — read the plan's rows, `latestPlanValues`;
    if non-null, patch `personal_plan`: plan 1 → `weight_kg`/`waist_cm` columns (waist only when non-null); plan 2 →
    read `second_plan`, merge the two fields, write it back. Return the plan's resulting values in the response.
  - Validation: `plan` 1|2; numbers finite and in range; `parseMeasuredOn` accepts only a real calendar date
    `YYYY-MM-DD`, ≥ `2000-01-01`, ≤ UTC date of `nowUtc` + 1 day.
- [ ] **Step 4: Verify the pure helpers with a throwaway script** in the scratchpad that copies
  `latestPlanValues` and `parseMeasuredOn` and asserts:
  ```ts
  latestPlanValues([]) === null
  latestPlanValues([{measured_on:"2026-12-20",weight_kg:83,waist_cm:90},{measured_on:"2026-12-24",weight_kg:82.4,waist_cm:null}])
    // → { weight_kg: 82.4, waist_cm: 90 }
  parseMeasuredOn("2026-12-26", new Date("2026-12-25T22:30:00Z")) === "2026-12-26"   // 01:30 in Türkiye
  parseMeasuredOn("2026-12-27", new Date("2026-12-25T22:30:00Z")) === null
  parseMeasuredOn("2026-02-30", new Date()) === null
  parseMeasuredOn("1999-12-31", new Date()) === null
  ```
  Run it (`node <file>.ts` — Node 26 strips types natively; no `tsx` install), expect all pass, delete it.
- [ ] **Step 5: Typecheck** — `npx --no-install tsc -p api/tsconfig.json` → no errors.

### Task 2: The profile save respects the series

**Files:**
- Modify: `api/personal-plan.ts` (`handleWrite`, before building `payload`)

**Interfaces:**
- Consumes: `latestPlanValues` from Task 1.
- Produces: no new route; `PUT /api/personal-plan` behaviour change only.

- [ ] **Step 1: Implement** — in `handleWrite`, after validation, read the caller's `weight_entries` (`plan,
  measured_on, weight_kg, waist_cm`), split by plan, and for each plan where `latestPlanValues` is non-null replace
  the outgoing values: plan 1 → `payload.weight_kg` and (if its waist is non-null) `payload.waist_cm`; plan 2 → the
  same fields inside `structure.second_plan` when that is non-null. Plans without entries keep the request's values.
  A failed entries read returns 502 (never silently writes the stale weight). Add a short comment on why (local-first
  whole-document saves, see the spec).
- [ ] **Step 2: Verify with a throwaway script** that copies the override function (pure: rows + payload →
  payload) and asserts: plan 1 with entries `[82.4 on 12-24, 83 on 12-20]` and request weight `85` → payload
  weight `82.4`; plan 2 with no entries keeps its request weight; waist from request kept when no entry has a waist.
  Run, expect pass, delete.
- [ ] **Step 3: Typecheck** — `npx --no-install tsc -p api/tsconfig.json` → no errors.

### Task 3: Client API module and store hook

**Files:**
- Create: `src/lib/weightLog.ts`
- Modify: `src/hooks/useMealPersonalization.ts`

**Interfaces:**
- Consumes: the HTTP contract from Task 1; `apiFetch` (`src/lib/apiFetch.ts`).
- Produces:
  ```ts
  export type WeightEntry = { id: string; plan: PlanSlot; measuredOn: string; weightKg: number; waistCm: number | null };
  export type WeightWriteResult = { entries: WeightEntry[]; planWeightKg: number; planWaistCm: number | null };
  export const WEIGHT_RANGE = [35, 300] as const;
  export const WAIST_RANGE = [40, 250] as const;
  export function fetchWeightEntries(plan: PlanSlot): Promise<WeightEntry[]>;           // throws on failure
  export function saveWeightEntry(input: { id?: string; plan: PlanSlot; measuredOn: string; weightKg: number; waistCm?: number | null }): Promise<WeightWriteResult>;
  export function deleteWeightEntry(id: string): Promise<WeightWriteResult>;
  export function clearPlanTwoEntries(): Promise<void>;
  export function localToday(now?: Date): string;                                       // device-local YYYY-MM-DD
  export function relativeDay(measuredOn: string, today: string): string;               // "bugün" | "dün" | "N gün önce"
  export function chartPoints(entries: WeightEntry[], measure: "weight" | "waist", box: { width: number; height: number; pad: number }):
    { points: { x: number; y: number; entry: WeightEntry }[]; min: number; max: number };
  ```
  `chartPoints`: only entries with a value for `measure`; x by actual date (gaps show), oldest left; y range =
  data min/max padded by 1 unit (kg or cm) each side, inverted for SVG.
  In the hook's return: `applyPlanMeasurement(slot: PlanSlot, weightKg: number, waistCm: number | null): void` — sets
  that slot's `weightKg` (and `waistCm` when non-null) in the shared store, persists the device cache, notifies
  listeners, and does **not** schedule a profile save (the server already holds the values).
- [ ] **Step 1: Implement `src/lib/weightLog.ts`** — snake_case ↔ camelCase mapping in one place; error responses
  throw `Error` with the server's `error` text.
- [ ] **Step 2: Add `applyPlanMeasurement`** to `useMealPersonalization` via `setEntry` + `persist` (not `mutate`).
- [ ] **Step 3: Verify `localToday`, `relativeDay`, `chartPoints` with a throwaway script**: `localToday(new
  Date(2026, 11, 26, 1, 30))` → `"2026-12-26"`; `relativeDay("2026-12-23","2026-12-25")` → `"2 gün önce"`;
  `chartPoints` of entries 12-20 (83) and 12-24 (82.4) in a 100×40 box with pad 4 → first point x = 4, last x = 96,
  the 83 point above (smaller y than) the 82.4 point; waist measure with no waist values → `points` empty. Delete.
- [ ] **Step 4: Build** — `npm run build` → passes.

### Task 4: Chart, card, sheets and Kişisel Plan wiring

**Files:**
- Create: `src/components/WeightChart.tsx`, `src/components/WeightLogCard.tsx`, `src/components/WeightEntrySheet.tsx`,
  `src/components/WeightHistorySheet.tsx`
- Modify: `src/components/PersonalPlanView.tsx` (`saveDraft`, the "Bu planı sil" handler, the card placement)

**Interfaces:**
- Consumes: everything Task 3 produces; `BottomSheet`; `sanitizeDecimal` / `parseDecimal` (`src/lib/decimal.ts`).
- Produces:
  - `WeightChart({ entries: WeightEntry[]; measure: "weight" | "waist"; height: number; compact?: boolean })` —
    hand-drawn SVG (style of `MacroSummaryCard.tsx` / `NutritionRadarChart.tsx`): a line through raw points plus
    dots; `compact` = no labels; full = min/max value labels and first/last date. Width fills the parent.
  - `WeightLogCard({ plan: PlanSlot; planWeightKg: number; onMeasured: (weightKg: number, waistCm: number | null) => void })`
    — loads `fetchWeightEntries(plan)` on mount and when `plan` changes.
  - `WeightEntrySheet({ plan; entries; editing?: WeightEntry; onSaved: (r: WeightWriteResult) => void; onClose })`
  - `WeightHistorySheet({ plan; entries; onChanged: (r: WeightWriteResult) => void; onClose })`
- [ ] **Step 1: `WeightChart`** per the interface; fewer than 2 points → a single dot or nothing, no crash.
- [ ] **Step 2: `WeightEntrySheet`** — title "Kilo kaydı"; fields "Tarih" (`type="date"`, default `localToday()`,
  `max` = `localToday()`), "Kilo (kg)", "Bel (cm, isteğe bağlı)" with `inputMode="decimal"` and
  `sanitizeDecimal`/`parseDecimal`. Client checks before sending: weight in `WEIGHT_RANGE`, waist empty or in
  `WAIST_RANGE`, date not after today — messages "Kilo 35–300 kg arasında olmalı.", "Bel 40–250 cm arasında
  olmalı.", "Gelecek bir tarih seçilemez.". When the chosen date has another entry (and it is not the one being
  edited): notice "Bu tarihte bir kayıt var, üzerine yazılacak". Button "Kaydet"; on failure keep the values and
  show "Kaydedilemedi. Bağlantını kontrol edip tekrar dene.". When editing, an emptied waist sends `null`; a new
  entry with an empty waist omits `waistCm`.
- [ ] **Step 3: `WeightHistorySheet`** — title "Kilo geçmişi"; full weight chart; a "Bel" chart only when any entry
  has a waist; list newest first ("24 Ara · 82,4 kg · bel 90 cm", Turkish decimal comma), each row "Düzenle" (opens
  `WeightEntrySheet` with `editing`) and "Sil" → "Silmek için tekrar dokun" (two taps, resets after 3 s like "Bu
  planı sil").
- [ ] **Step 4: `WeightLogCard`** — heading "Kilo takibi"; with entries: latest weight ("82,4 kg") and
  `relativeDay`, compact chart of the last 30 days; without: "Henüz kayıt yok" and the plan's current weight for
  reference; button "Bugünkü kilonu gir" opens `WeightEntrySheet`; tapping the card body opens
  `WeightHistorySheet`. Every write result replaces the card's list and calls `onMeasured(planWeightKg, planWaistCm)`.
  Load failure: "Kayıtlar yüklenemedi." with a "Tekrar dene" link.
- [ ] **Step 5: Wire into `PersonalPlanView`** — render the card after the "Profil" section, before "Günlük
  hedeflerin", only when `userId` is set and not `editing`; `plan` = `activePlan`; `onMeasured` →
  `applyPlanMeasurement(activePlan, …)`. In `saveDraft`: if the draft changed `weightKg`, or changed `waistCm` to a
  number, also call `saveWeightEntry({ plan: activePlan, measuredOn: localToday(), weightKg: draft weight, waistCm:
  draft waist only if it changed to a number })` and apply its result; a failure sets the existing save-error
  banner path. In the "Bu planı sil" handler: call `clearPlanTwoEntries()` before `removeSecondPlan()`.
- [ ] **Step 6: Build** — `npm run build` → passes.

### Task 5: Docs, then live verification

**Files:**
- Modify: `docs/mvp-scope/body-composition-mvp.md` (status note), `docs/mvp-scope/README.md` (row E → `PARTIAL`
  with the capture half shipped; also fix rows F and R that still say "on a branch"), `docs/roadmap_v2.md` (domain E
  line), `nutrition-curriculum/DEC_REGISTER.md` (DEC-025 row note → "capture shipped, interpretation still blocked;
  see docs/mvp-scope/body-composition-mvp.md"; DEC-025–030 stay `BLOCKED`), `docs/architecture.md` (table, endpoint,
  the series-wins rule), `docs/CURRENT_STATE.md`, `docs/superpowers/plans/README.md` (add this plan's row).

- [ ] **Step 1: Update the docs above** as one unit (trio rule).
- [ ] **Step 2: Developer applies `supabase/33-weight-entries.sql`** in the SQL editor (ask; do not run it).
- [ ] **Step 3: QATEST** (`npm run agent-session -- up`, developer pastes the redeem URL) and check, in order:
  add today's entry → card and targets show it; add an older entry → plan weight unchanged; delete the latest →
  weight falls back (Review 3); "82,4" saves 82.4 and 30 kg is refused (Review 5); Kaydet with a new weight creates
  today's entry; with two plans, an entry on plan 2 leaves plan 1's weight alone; remove plan 2 and add it again →
  empty log (Review 4); a profile `PUT` with an old weight (read-only `evaluate` calling `fetch`) leaves the weight
  at the latest entry (Review 2). Review 1 is covered by Task 1's script. Leave the account as found (delete test
  entries; use a throwaway account for plan deletion). Then `browser_close` + `agent-session down`.
- [ ] **Step 4: Final checks** — `npm run build`, `npx --no-install tsc -p api/tsconfig.json`, `.vercelignore`
  has `api/agent-login.ts` live and no `#AGENT-SESSION-TEMP#`.
