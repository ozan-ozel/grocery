# Sport and Daily Life as an Energy Input — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let each personal plan describe activity either as today's five-level dropdown or as "Sporlarımı gir" (daily life without sport + sports with tempo/frequency/duration), with a Krause-16e-derived PAL and visible sources.

**Architecture:** A new pure module `src/lib/activityEnergy.ts` holds the sourced constants and the detailed-PAL math; `calculateTargets` uses it when a plan carries `activityDetail`. The detail is stored per plan (column `activity_detail` for plan 1, key inside `second_plan` for plan 2), validated by `api/personal-plan.ts`, and edited in Kişisel Plan through a Smooth Pill switch and a new `ActivityDetailFields` component.

**Tech Stack:** Preact + `preact/compat`, Tailwind v4, shadcn, Vercel Functions, Supabase (PostgREST).

**Spec:** [`docs/superpowers/specs/2026-12-26-sport-activity-energy-design.md`](../specs/2026-12-26-sport-activity-energy-design.md)

## Global Constraints

- No test framework and no standing test files (CLAUDE.md). "Test" steps below are one-off `npx tsx` scripts in the scratchpad, run once and deleted; the standing check is `npm run build`.
- Work on branch `feature/sport-activity-energy`, created from the current checkout (it carries the uncommitted reopen docs from `docs/reopen-sport-training`). No commits unless the owner asks; "Commit" steps below are checkpoints to stop at, not to run.
- User-facing copy is Turkish; numbers shown with a Turkish decimal comma (1,34).
- Option 1 values stay exactly 1.4 / 1.55 / 1.7 / 1.9 / 2.1; onboarding stays on option 1.
- Option 2: `PAL = 1.1 + ΔPAL_daily + ΔPAL_sport`, `ΔPAL_sport = Σ(ΔPAL/h × sessionsPerWeek × minutes/60) ÷ 7`, `maintenance = BMR × PAL`.
- Daily ΔPAL: `seated` 0.235, `mixed` 0.35, `on_feet` 0.57.
- Sport ΔPAL/h (light/moderate/vigorous): walk 0.14/0.17/0.24, bike 0.14/0.30/0.42, swim 0.30/0.36/0.55, run 0.42/0.55/0.70.
- Limits: sessionsPerWeek integer 1–14, minutes integer 10–300, at most 8 sport rows.
- Warning (not a block) when total PAL > 2.5.
- Migration 34 is applied by the owner in Supabase before any deploy; Claude never runs SQL against the live project.
- Function count stays 12: no new `api/*.ts` file.
- Any `<SmoothPillTabs>` inside a `bg-card` surface passes `surface="card"`.

## Review Focus

- A plan saved in detailed mode, then reloaded on another device (server round-trip) must come back in detailed mode with identical rows — not silently fall back to option 1.
- An old cached client / PUT body without `activity_detail` must leave the stored detail untouched (plan 1 column); a body with `activity_detail: null` must clear it.
- Weight-log writes (`withLogValues`, the second_plan merge in `handleWeightEntries`) must preserve `second_plan.activity_detail`.
- Switching Sporlarımı gir → Seviye seç → Kaydet must clear the detail and the targets must equal option 1 for the dropdown value shown.
- Detailed mode with zero sport rows is valid (daily life only) and must not divide by zero or show "spor 0" oddly.

Each of these is pinned in the owning task below.

---

### Task 1: Sourced constants and detailed-PAL math

**Files:**
- Create: `src/lib/activityEnergy.ts`
- Modify: `src/lib/mealPersonalization.ts` (types at 12–62, `calculateTargets` at 162–248)

**Interfaces:**
- Produces:
  - `type DailyLife = "seated" | "mixed" | "on_feet"`, `type Sport = "walk" | "bike" | "swim" | "run"`, `type SportTempo = "light" | "moderate" | "vigorous"`
  - `type SportEntry = { sport: Sport; tempo: SportTempo; sessionsPerWeek: number; minutes: number }`
  - `type ActivityDetail = { daily: DailyLife; sports: SportEntry[] }`
  - `DAILY_LIFE_OPTIONS: { value: DailyLife; label: string; deltaPal: number; assumedDay: string }[]` (labels from the spec: "Çoğunlukla oturarak", "Karışık gün", "Gün boyu ayakta / bedensel iş"; `assumedDay` is the spec's "Assumed day" in Turkish)
  - `SPORT_OPTIONS: { value: Sport; label: string; tempos: Record<SportTempo, { deltaPalPerHour: number; pace: string }> }[]` (labels Yürüyüş/Bisiklet/Yüzme/Koşu; `pace` e.g. "9,7 km/sa", "16 km/sa altı", "serbest stil, hızlı")
  - `SPORT_LIMITS = { sessionsPerWeek: [1, 14], minutes: [10, 300], maxRows: 8 } as const`, `PAL_WARN_ABOVE = 2.5`
  - `computeDetailedPal(detail: ActivityDetail): { dailyPal: number; sportPal: number; totalPal: number }` — `dailyPal = 1.1 + deltaPal`
  - `nearestActivityLevel(pal: number): ActivityLevel` — nearest of the five option-1 points; ties go to the lower level
  - `isValidActivityDetail(value: unknown): value is ActivityDetail`
  - On `PersonalProfile` (and so `PlanBody`): `activityDetail?: ActivityDetail | null`
  - On `PersonalTargets`: `activityBreakdown: { dailyPal: number; sportPal: number; totalPal: number; sportKcal: number } | null`
- Consumes: `ACTIVITY_OPTIONS` from `mealPersonalization.ts` (import direction: `activityEnergy.ts` must not import from `mealPersonalization.ts` if that creates a cycle — put `nearestActivityLevel` in `mealPersonalization.ts` instead if so).

- [ ] **Step 1: Write a one-off check script** in the scratchpad that imports from `src/lib/mealPersonalization.ts` and asserts:
  - `computeDetailedPal({ daily: "seated", sports: [] })` → `{ dailyPal: 1.335, sportPal: 0, totalPal: 1.335 }` (compare with tolerance 1e-9)
  - `computeDetailedPal({ daily: "seated", sports: [{ sport: "run", tempo: "moderate", sessionsPerWeek: 3, minutes: 45 }] }).sportPal` ≈ 0.1768 (±0.0001)
  - `nearestActivityLevel(1.335) === "sedentary"`, `nearestActivityLevel(1.51) === "light"`, `nearestActivityLevel(1.67) === "moderate"`, `nearestActivityLevel(2.6) === "very_high"`
  - For a profile (female, 30 y, 165 cm, 60 kg, goal maintain): with `activityDetail` null, `calculateTargets(...).maintenanceKcal` equals today's value for its `activity`; with the run detail above, `maintenanceKcal === Math.round(bmr × 1.5118)` and `activityBreakdown.sportKcal === Math.round(bmr × 0.1768)` (±1), and the protein/carb ranges equal those `calculateTargets` gives the same profile in option 1 with `activity: "light"`
  - `isValidActivityDetail` rejects: sessionsPerWeek 0 or 15 or 2.5, minutes 5 or 301, 9 rows, unknown sport/tempo/daily; accepts zero rows
- [ ] **Step 2: Run it** — `npx tsx <scratchpad>/check-activity.ts` — expected: fails (exports missing).
- [ ] **Step 3: Implement** the module and wire `calculateTargets`: when `profile.activityDetail` is set, `maintenance = bmr × totalPal`, the macro rules use `nearestActivityLevel(totalPal)` in place of `profile.activity`, `activityBreakdown` is filled (`sportKcal = round(bmr × sportPal)`), and a warning "Toplam aktivite katsayısı kitaptaki en yüksek bandın (2,5) üstünde; değerleri kontrol et." is pushed when `totalPal > 2.5`. In detailed mode replace the assumption "Aktivite katsayısı günlük hareket ve egzersizin yaklaşık ortalamasıdır." with "Spor ve günlük yaşam artışları Krause 16. baskıdaki tablolardan; Mifflin-St Jeor ile birlikte kullanımı bir yaklaşımdır." Comment each constant with its Krause page/table and mark the hour budgets and the 0.057 conversion as derivations.
- [ ] **Step 4: Run the script again** — expected: all assertions pass. Delete the script. Run `npm run build` — expected: exit 0.
- [ ] **Step 5: Checkpoint** (no commit).

### Task 2: Storage — migration 34, API validation, client wire

**Files:**
- Create: `supabase/34-personal-plan-activity-detail.sql`
- Modify: `api/personal-plan.ts` (`SecondPlanRow`, `PersonalPlanRow`, `SELECT_COLS`, `parseSecondPlan`, `handleWrite` body/payload)
- Modify: `src/lib/personalPlan.ts` (wire types, `bodyFromWire`, `bodyToWire`, `fromRow`, `savePersonalPlan`)

**Interfaces:**
- Consumes: `ActivityDetail`, `isValidActivityDetail` shape from Task 1 (the API keeps its own literal copy of the validation, matching the file's "no imports from src/" rule).
- Produces: wire field `activity_detail: ActivityDetailWire | null` on plan 1 row and inside `second_plan`, where `ActivityDetailWire = { daily: string; sports: { sport: string; tempo: string; sessions_per_week: number; minutes: number }[] }`.

- [ ] **Step 1: Write the migration** in the style of `30-…sql`/`31-…sql`: header comment (purpose, "Run after 33", "Apply before deploying the code that reads it", additive/idempotent, RLS nothing to add), then `alter table public.personal_plan add column if not exists activity_detail jsonb;`. Plan 2's detail needs no DDL (lives in `second_plan`).
- [ ] **Step 2: API.** Add `activity_detail` to `SELECT_COLS`, both row types, and a `parseActivityDetail(value: unknown): ActivityDetailWire | null | "invalid"` with the Global Constraints limits (unknown keys dropped). In `handleWrite`: absent key → not in payload; `null` → payload `activity_detail: null`; invalid → 400 `"invalid activity_detail"`. In `parseSecondPlan`: same parse for `p.activity_detail` (absent → `null` in the returned row is acceptable, since the client always sends full plan 2 bodies). Confirm by reading `handleWeightEntries` that both second_plan writes spread the existing object (they do today: `withLogValues` and `{ ...fresh.second_plan, ...values }`) — no change expected.
- [ ] **Step 3: Client wire.** `fromRow`/`bodyFromWire` map `activity_detail` → `activityDetail` (invalid or missing → `null`, using `isValidActivityDetail` after camel-casing); `bodyToWire`/`savePersonalPlan` always send `activity_detail` (detail or `null`).
- [ ] **Step 4: One-off check** (scratchpad, deleted after): assert `bodyFromWire(bodyToWire(b))` deep-equals `b` for a body with two sport rows and for `activityDetail: null`. Run `npm run build` and `npx tsc --noEmit -p api` — expected: both exit 0.
- [ ] **Step 5: Checkpoint** (no commit). Note for the owner: apply migration 34 before deploying.

### Task 3: Kişisel Plan UI

**Files:**
- Create: `src/components/ActivityDetailFields.tsx`
- Modify: `src/components/PersonalPlanView.tsx` (activity field ~1190–1228, "Nasıl hesaplanıyor?" list ~1675+, `KRAUSE_SOURCE`/`SOURCE_GROUPS`/`REFERRER_EXACT_BADGES` 155–229, Koruma/target summary ~1950)
- Modify (if the draft setter is typed per field): `src/hooks/useMealPersonalization.ts`

**Interfaces:**
- Consumes: Task 1 exports; `SmoothPillTabs` from `@/components/ui/smooth-pill`; `Field`/`Select` as already used in `PersonalPlanView`.
- Produces: `ActivityDetailFields({ value, disabled, onChange }: { value: ActivityDetail; disabled: boolean; onChange: (next: ActivityDetail) => void })`.

- [ ] **Step 1: Mode switch.** Above the "Günlük aktivite" control, a `SmoothPillTabs` with "Seviye seç" / "Sporlarımı gir" (check the surrounding surface; `surface="card"` if it is `bg-card`). Mode = `shown.activityDetail ? "detail" : "level"`. Switching to detail sets the draft's `activityDetail` to `{ daily: "seated", sports: [] }`; switching to level sets it to `null` (the dropdown keeps whatever `activity` it had). Disabled unless editing, like the other fields.
- [ ] **Step 2: `ActivityDetailFields`.** "Sporsuz günün" select over `DAILY_LIFE_OPTIONS`, with the chosen option's `assumedDay` as a muted line under it; sport rows (sport select, tempo select showing "Hafif · 4,8 km/sa" style labels, gün/hafta and dk/seans number inputs clamped to `SPORT_LIMITS` on blur), "Spor ekle" (hidden at 8 rows) and a remove button per row; empty state "Henüz spor eklenmedi". On every change, the parent also sets the draft's `activity` to `nearestActivityLevel(totalPal)`.
- [ ] **Step 3: Result line and sources.** Under the detail fields (and in the target summary next to "Koruma"), when `targets.activityBreakdown` is set: "Günlük yaşam 1,34 + spor 0,18 = 1,51 · Spor: günde yaklaşık 280 kcal" (PAL two decimals with comma, kcal rounded to 10; with zero rows show only "Günlük yaşam 1,34"). Add `KRAUSE_PAL_SOURCE` (p. 24, Tablo 2.3), `KRAUSE_TABLE24_SOURCE` (p. 25, Tablo 2.4), `KRAUSE_APPX10_SOURCE` (s. 1064–1066, Ek 10), badges "Krause s. 24" / "Krause s. 25" / "Krause Ek 10"; a new `SOURCE_GROUPS` entry "Günlük yaşam ve spor (ayrıntılı yol)" with the three; a `REFERRER_EXACT_BADGES` entry for the badge shown at the detail field; source badges on the detail field following the activity field's existing `sourceBadge`/referrer-ref pattern. Change `KRAUSE_SOURCE`'s year to 2023. Add a "Nasıl hesaplanıyor?" item "Ayrıntılı yol (Sporlarımı gir):" explaining 1,1 + günlük yaşam + spor, the Mifflin approximation and that the 0,057 conversion and the hour budgets are derived, with the three Krause `SourceBadgeLink`s and the Koruma target link.
- [ ] **Step 4: Verify.** `npm run build` — expected: exit 0. Then live, via `npm run agent-session -- up` and the owner's redeem URL (QATEST), in the built-in browser: switch plan 1 to Sporlarımı gir, add run/moderate 3×45, Kaydet, reload → same rows and result line; switch to plan 2 and back → plan 1 unchanged; Seviye seç → Kaydet → targets match the dropdown; total PAL > 2.5 (e.g. on_feet + run vigorous 14×300) shows the warning; zero rows shows only the daily line. Then `npm run agent-session -- down`.
- [ ] **Step 5: Checkpoint** (no commit).

### Task 4: Docs

**Files:**
- Modify: `docs/mvp-scope/sport-training-mvp.md`, `docs/roadmap_v2.md`, `docs/mvp-scope/README.md` (P row), `nutrition-curriculum/DEC_REGISTER.md` (DEC-092 row note; DEC-093 stays BLOCKED), `docs/architecture.md` (Persistence & schema map: `activity_detail`; energy section: the two formulas; persisted `PlanBody.activityDetail`), `docs/CURRENT_STATE.md` (item 11), `docs/superpowers/plans/README.md` (new row for this plan)
- Create: `docs/session-checkpoints/2026-12-26-NN-sport-activity-energy.md` + its index row (next NN for the date)

- [ ] **Step 1:** Write all of the above in one pass. Status wording: DEC-092 "energy half built (PAL refinement, DEC-019); protein/carb/fluid hooks not built, see docs/mvp-scope/sport-training-mvp.md"; plans row `IN PROGRESS` until merged and deployed (flip to `SHIPPED` in the shipping commit); CURRENT_STATE item 11 names migration 34 as pending the owner's apply.
- [ ] **Step 2:** Run the SYNC checks mentally against `git status` (trio complete, `.vercelignore` has `^api/agent-login.ts` once and no `#AGENT-SESSION-TEMP#`). `npm run build` — expected: exit 0.
- [ ] **Step 3: Checkpoint** — report to the owner; commit only on CMP/BCMP.
