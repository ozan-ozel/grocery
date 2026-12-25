# Weight Log ("Kilo takibi") — Design

Status: draft, reviewed by a builder check, 2026-12-25. Scope source: [`docs/mvp-scope/body-composition-mvp.md`](../../mvp-scope/body-composition-mvp.md)
(domain E, DEC-025–030; this builds the capture half only).

## Intent

The owner weighs daily or 2–3 times a week and wants to record it in the app and see it over time. Today the
weight is a single number in Kişisel Plan; after this it becomes a dated series per plan, and the plan's weight
always equals that plan's latest entry, so the daily targets follow the scale.

## Goals

- Log a dated measurement in a couple of taps from Kişisel Plan: weight (kg) required, waist (cm) optional.
- Each entry belongs to exactly one plan. With two plans, the entry goes to the plan selected in Kişisel Plan's
  existing plan switcher; with one plan there is nothing to choose.
- A plan's weight (the value the targets use) is always its latest entry by date.
- See the series: a small chart on the card, a full chart, a waist chart (when any waist was logged) and a history
  list in a bottom sheet, where entries can be edited and deleted.

## Non-goals (from the MVP scope, unchanged)

- No interpretation: no trend calls, no "you are losing/gaining", no suggested target change, no reminders, no
  smoothing (DEC-026/027/028 stay `BLOCKED`).
- No body-fat estimate, no import from scales, no photos, no lb/inch.
- BMI stays as today (computed from the plan's current weight), context only.

## Anti-goals

- The two plans' series must never mix: an entry logged under "Kilo verme" never moves "Koruma"'s weight.
- The plan weight and the series must not disagree after any write (add, edit, delete, or a Kaydet in the profile).
- Nothing may phrase the log as the app having learned something about the user.

## Decisions

**Placement (owner):** a "Kilo takibi" card in Kişisel Plan, under the plan switcher, above the targets.

```
Kişisel Plan   [Kilo verme | Koruma]
┌ Kilo takibi ──────────────────────┐
│ 82,4 kg · 2 gün önce               │
│ 4 earlier entries │ 30-day chart   │
│ [ Bugünkü kilonu gir ]             │
└───────────────────────────────────┘
```

- The card works outside the profile's edit lock: logging is its own action and saves at once (it is a log, not a
  profile draft). While the profile is in edit mode the card is hidden, so one screen never has two ways to change
  the weight at the same time. *(my call)*
- "Bugünkü kilonu gir" opens a small entry form (BottomSheet): date (default today, no future dates), weight,
  waist (optional). Decimal comma accepted, like the existing number inputs. Tapping the card opens the full
  sheet: large weight chart, waist chart, history list (newest first) with edit and delete.
- Empty state: "Henüz kayıt yok" plus the button, with the plan's current weight shown for reference. The
  existing profile weight is not turned into an entry automatically. *(my call)*

**Plans (owner):** one entry → one plan. The plan is the one active in the switcher when the entry is made. An
entry's plan never changes.

**One entry per plan per day** *(my call)*: entering a date that already has an entry replaces it (the form says
"Bu tarihte bir kayıt var, üzerine yazılacak", and Kaydet then asks once more — the existing value and
"Üzerine yazılsın mı?" with Vazgeç / **Üzerine yaz** — so an entry is never replaced by accident; owner request
2026-12-25). The profile Kaydet asks the same way before its entry replaces a different one for today (owner request
2026-12-25); only the leave dialog's Kaydet replaces it without asking.

**The series wins over the profile save** *(my call; the profile is saved local-first as a whole document after a
debounce, so the server cannot tell a Kaydet from any other save and a stale device could send an old weight)*:

- For a plan that has at least one entry, the profile `PUT` never sets that plan's `weight_kg` / `waist_cm` from the
  request: before writing, the server replaces them with the plan's latest entry (for plan 2, inside the
  `second_plan` object it is about to write). A plan with no entries keeps today's behaviour.
- Every entry write (add, edit, delete) then patches the plan's weight from the series: `weight_kg` = latest entry
  by date; `waist_cm` = latest entry that has a waist. Deleting the only entry leaves the plan values unchanged.
- Because both paths derive from the table, a lost race between an entry write and a debounced profile `PUT`
  is healed by the next write of either kind.
- Consequence (accepted): clearing the waist in the profile does not stick once any of that plan's entries has a
  waist — the next profile save takes the latest logged waist again. The waist is cleared in the entries.
- Plan 2's sync rewrites the whole `second_plan` object, so it is conditional on the row's `updated_at` as read
  (re-read and retried when a profile `PUT` landed in between), so it never reverts that save's other fields.
- A Kaydet entry write that fails twice stays pending on the device (one per plan) and is resent by "Tekrar dene" (the entry
  banner's and the profile banner's); otherwise the profile save would land and the log's older weight would
  replace the new one.

**Kaydet logs explicitly** *(my call)*: when Kaydet in edit mode changes the weight or the waist, the client makes a
normal entry write for that plan dated the device's today (weight, plus waist if set). A weight-only change on a day
that already has an entry keeps that entry's waist. Onboarding and the first profile creation do **not** create an
entry; the log starts with the first explicit entry.

**Deleting plan 2 empties its log** *(my call)*: "Bu planı sil" also calls `DELETE /api/weight-entries?plan=2` at
once (not through the debounced profile save), and the server refuses plan 2 entry writes while there is no second
plan. So a new plan 2 always starts with an empty log.

**Dates are the device's local date** *(my call)*: the client sends `measured_on` (YYYY-MM-DD, local). The server
accepts dates up to one day after its UTC date (the user is UTC+3) and not before 2000-01-01; the form itself blocks
dates after the device's today.

**Chart:** hand-drawn SVG like `MacroSummaryCard.tsx` and `NutritionRadarChart.tsx`; raw points joined by a line,
date on the x axis by actual time (gaps show), a light y range padded around min/max. No library.

## Data and server

- New table `weight_entries` (migration `33-weight-entries.sql`, applied by the developer in the SQL editor):
  `id text pk`, `user_id text not null references app_users(id) on delete cascade`, `plan smallint not null check
  (plan in (1,2))`, `measured_on date not null`, `weight_kg numeric not null`, `waist_cm numeric`,
  `created_at`, `updated_at`; `unique (user_id, plan, measured_on)`; RLS with
  `app_private.current_app_user_id()` exactly like `saved_meals` (28). Account deletion needs no change
  (cascade).
- Endpoint: no new function (12-function limit). `api/personal-plan.ts` gets `?_resource=weight-entries`
  (rewrite `/api/weight-entries` in `vercel.json`, like `saved-meals`): `GET ?plan=1|2` list, `PUT` upsert by
  (plan, date), `DELETE ?id=`. Each write returns the entry list for that plan and the plan's new `weight_kg`.
- Ranges reuse `PROFILE_RANGES` (weight 35–300, waist 40–250); dates as above. `DELETE ?plan=2` empties plan 2's
  log.
- Plan 2 writes are refused when the user has no second plan.

## Client

- The personal-plans store and its device cache get the new plan weight from each write response, so targets
  update without a reload.
- Offline: writes fail like other writes (`apiFetch`); the form shows the error and keeps the values.
- Copy is Turkish; tabs, if any, use `SmoothPillTabs` with `surface="card"` inside the sheet.

## Approaches considered

1. **Card in Kişisel Plan + bottom sheet — chosen.** Uses the existing plan switcher as the plan picker; next to
   the targets the weight changes.
2. A sixth bottom tab — rejected: five tabs already, 10 px labels; would need a second plan picker.
3. Top of Yemek Planı — rejected: already the busiest screen, competes with the macro card.

## Left to the builder

- Exact chart sizing/ticks and the sheet layout, within the UI patterns in `CLAUDE.md`.
- Whether the weight sync is done in the handler (as above) or by a database trigger in migration 33, if that is
  simpler and keeps RLS intact.
- At ship time: the trio update (`body-composition-mvp.md`, `roadmap_v2.md`, DEC-025 row note in
  `DEC_REGISTER.md`, `mvp-scope/README.md` status), `architecture.md` (table, endpoint) and `CURRENT_STATE.md`.
