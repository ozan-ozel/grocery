# Sport and Daily Life as an Energy Input ("Sporlarımı gir") — Design

Status: draft, approved in conversation by the owner 2026-12-26 (two paths, Krause-derived values, sources shown).
Scope source: [`docs/mvp-scope/sport-training-mvp.md`](../../mvp-scope/sport-training-mvp.md) (domain P,
DEC-092/093; reopened 2026-12-26). Decision anchors: DEC-019 (TEE = REE × PAL; "the activity-specific energy cost
may refine the PAL band rather than replace this method-class") and DEC-092 ("a single intake hook, not a parallel
decision system"), `nutrition-curriculum/10_PHASE_7_DECISION_ENGINE_SPECIFICATION/DECISION_LOGIC_SPECIFICATION.md`
§3.1 and §3.13.

## Intent

Estimating sport energy is hard, so the user gets two ways to describe their activity and picks one:

1. **Seviye seç (simple, today's behaviour):** the five-level "Günlük aktivite" dropdown, BMR × PAL point. Every
   existing plan stays here unchanged.
2. **Sporlarımı gir (detailed):** the user picks how their day looks without sport, then adds their sports (walking,
   cycling, swimming, running) with tempo, sessions per week and minutes per session. The PAL is built the way
   Krause 16e builds it: 1.1 + daily-life increments + sport increments.

The point is a better calorie target for people who train, without turning the app into a workout tracker.

## Goals

- A plan can be in either mode; the choice is per plan (plan 1 and plan 2 independently).
- Detailed mode shows the result as its own line: "Günlük yaşam 1,34 + spor 0,17 = 1,51" and "Spor: günde yaklaşık
  270 kcal" (BMR × sport increment). Training is added exactly once and is visible (energy MVP architecture C2).
- Every value in detailed mode comes from Krause 16e and is cited in the app ("Kaynakları göster" and inline
  badges in "Nasıl hesaplanıyor?"), with derivations labelled as derivations.

## Non-goals

- No workout log, no dated sessions, no history, no device/step import (spec §16 item 7 stays undecided).
- No range display: Krause gives point values per activity, so the result is one number. The band question stays
  with the owner's general energy decision.
- No change to option 1's values (re-anchoring 1.4…2.1 is open item 7, separate).
- No sport-driven protein, carbohydrate timing or fluid logic (DEC-031–035, DEC-046–049, DEC-057 stay as they are).
- Onboarding stays on option 1.

## Anti-goals

- Double counting: in detailed mode the five-level dropdown is not used for energy, because its levels above
  sedentary already include exercise (Krause Table 2.3 defines them by walking equivalence). Daily-life options in
  detailed mode contain no sport.
- Invented numbers: no value without a Krause row behind it; where we derive (hour budgets, the 0.057 factor), the
  UI says so.

## The two formulas

- **Option 1:** `maintenance = BMR × PAL_level` (1.4 / 1.55 / 1.7 / 1.9 / 2.1), unchanged.
- **Option 2:** `PAL = 1.1 + ΔPAL_daily + ΔPAL_sport`, `maintenance = BMR × PAL`.
  - 1.1 = BEE plus 10% thermic effect of food (Krause 16e p. 24).
  - `ΔPAL_sport = Σ (ΔPAL/h × sessions/week × minutes/60) ÷ 7`.
  - BMR stays Mifflin-St Jeor. Krause's increments belong to the IOM EER method; using them on Mifflin is a
    documented approximation (noted in the "Nasıl hesaplanıyor?" text and in code).
  - Goal adjustment (−400 / +250), the 1200 kcal floor and fat/fibre rules apply to the result exactly as in
    option 1.

### Daily-life options (Krause 16e Table 2.4, p. 25; hour budgets are our assumption)

Per-hour increments used: light activity while sitting 0.03, household tasks (moderate) 0.14, walking 2 mph 0.09;
sleep, lying, riding in a car and quiet sitting 0.

| Key | Label | Assumed day | ΔPAL | PAL before sport | Krause band (Table 2.3, p. 24) |
|---|---|---|---|---|---|
| `seated` | Çoğunlukla oturarak | 4 h desk/screen work + 0.5 h housework + 0.5 h slow walking | 0.235 | 1.34 (1.335) | Sedentary 1.0–1.39 |
| `mixed` | Karışık gün | 4 h desk work + 1 h housework + 1 h slow walking | 0.35 | 1.45 | Low active 1.4–1.59 |
| `on_feet` | Gün boyu ayakta / bedensel iş | 2 h sitting work + 3 h on-feet moderate effort + 1 h walking | 0.57 | 1.67 | Active 1.6–1.89 |

- `mixed` is a check point: Krause's own worked example (p. 24) has a daily-living share of 0.37.
- `on_feet` maps "on-feet moderate effort" to the household-tasks row (3.5 MET); Krause has no occupation rows.
  This mapping is ours.
- Each option shows its assumed day under the choice, because the result is sensitive to the hours (8 h of desk work
  alone would move `seated` to ~1.46).

### Sport increments (ΔPAL per hour)

Source rule: Krause 16e Appendix 10 (pp. 1064–1066, kcal/h by body weight) first; Table 2.4 where Appendix 10 has no
row for that pace. Appendix 10 is converted to Table 2.4's unit in two steps: MET = kcal/h ÷ 68 kg (the 150 lb
column), then ΔPAL/h = 0.057 × (MET − 1). The 0.057 factor is fitted to Table 2.4's own nine leisure rows
(maximum error 0.004); it is a derivation, not a formula printed in the book.

| Sport | Hafif | Orta | Yoğun |
|---|---|---|---|
| Yürüyüş (`walk`) | 4.8 km/h (3 mph) → 0.14 | 5.6 km/h (3.5 mph) → 0.17 | 6.4 km/h (4 mph) → 0.24 |
| Bisiklet (`bike`) | leisurely, under 16 km/h → 0.14 (Table 2.4) | 16–19 km/h → 0.30 | 19–22 km/h → 0.42 |
| Yüzme (`swim`) | lake/ocean, general → 0.30 | freestyle laps, slow/moderate → 0.36 | freestyle laps, fast → 0.55 |
| Koşu (`run`) | 8 km/h (5 mph) → 0.42 | 9.7 km/h (6 mph) → 0.55 | 12 km/h (7.5 mph) → 0.70 |

Known inconsistency inside the book: the same pace can differ between the two tables (4 mph walking is 4.5 MET in
Table 2.4, 5.3 MET in Appendix 10). Each sport therefore uses one source for all its tempos (bike's leisurely row is
the one exception, because Appendix 10 starts at 16 km/h).

Worked example: `seated` + running at 9.7 km/h, 3 × 45 min a week → ΔPAL_sport = 0.55 × 2.25 ÷ 7 = 0.18;
PAL 1.335 + 0.18 = 1.51; with BMR 1600 the sport line reads about 280 kcal a day.

## Macros in detailed mode

Protein and carbohydrate rules key off `ActivityLevel` today. In detailed mode the plan's `activity` is set to the
level whose PAL point (1.4 / 1.55 / 1.7 / 1.9 / 2.1) is nearest to the computed total PAL, so the macro rules keep
working exactly as in option 1 with no new macro logic (my call; the owner can override it). The stored `activity`
is recomputed whenever the detail changes.

## Data

- New optional `activityDetail` on `PlanBody` (both plans):
  `{ daily: "seated" | "mixed" | "on_feet"; sports: { sport: "walk" | "bike" | "swim" | "run"; tempo: "light" | "moderate" | "vigorous"; sessionsPerWeek: number; minutes: number }[] }`.
  Absent or null = option 1.
- Limits: sessions per week 1–14 (integer), minutes 10–300 (integer), at most 8 sport rows; the same sport may appear
  more than once (e.g. an easy and a hard run).
- Server: migration `34-personal-plan-activity-detail.sql` adds `activity_detail jsonb` (nullable) to
  `personal_plan` for plan 1; plan 2 carries the same object under `second_plan.activity_detail`. Additive and
  idempotent, applied by the owner in Supabase before the deploy (GET selects the column).
- `api/personal-plan.ts` validates the object with the same limits (unknown keys dropped, invalid = 400). PUT writes
  `activity_detail` only when the body carries the key (null clears it), so an old client leaves it untouched; the
  same rule as `out_of_scope`.
- The local cache (`PersonalPlans` in localStorage v2) carries the field as part of `PlanBody`; no new key.

## UI (Kişisel Plan)

- The "Günlük aktivite" field gets a Smooth Pill switch: "Seviye seç" / "Sporlarımı gir" (`surface="card"` if the
  field sits on a card surface, per CLAUDE.md).
- Seviye seç: today's dropdown and info text, unchanged.
- Sporlarımı gir:
  - "Sporsuz günün" select with the three daily-life options; under it the assumed day for the chosen option.
  - A list of sport rows (sport, tempo, gün/hafta, dk/seans) with add and remove; tempo options show the pace
    (e.g. "Orta · 9,7 km/sa").
  - A result line: "Günlük yaşam 1,34 + spor 0,18 = 1,51 · Spor: günde yaklaşık 280 kcal".
  - A warning (not a block) when the total PAL is above 2.5, the top of Krause's very-active band.
- Switching to Sporlarımı gir starts with `seated` and no sports; switching back clears the detail and returns the
  dropdown to the level it showed before.
- Edits go through the existing draft / Kaydet flow like every other field.
- "Nasıl hesaplanıyor?" gets a detailed-mode item explaining 1.1 + daily + sport, the Mifflin approximation and the
  0.057 derivation, with Krause badges.
- "Kaynakları göster" gets a new group "Günlük yaşam ve spor (ayrıntılı yol)" with three Krause sources:
  p. 24 Table 2.3 (PAL bands and the 1.1 + increments method), p. 25 Table 2.4 (daily activities and sports),
  pp. 1064–1066 Appendix 10 (sports by pace). No href (book). The existing Krause label's year changes from 2022 to
  2023 (the copyright page says 2023).

## Docs to update with the code

The trio (sport-training-mvp.md status, roadmap_v2.md line, mvp-scope README status, DEC_REGISTER DEC-092 row note),
`docs/architecture.md` (the column, the `PlanBody` field, the two formulas), `docs/CURRENT_STATE.md` item 11, the
plans index row, and a session checkpoint.

## Left to the builder

- Exact component split (a new `ActivityDetailFields` component is expected), copy wording beyond the labels above,
  and how the sport rows lay out on a phone.
- Rounding: PAL shown to two decimals, kcal to the nearest 10.
