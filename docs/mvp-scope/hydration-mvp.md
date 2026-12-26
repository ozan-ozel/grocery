# Hydration — MVP Scope

Domain H is `DEC-046` through `DEC-050`. Two are implemented (`DEC-047` partly), three are blocked on
data the app does not collect.

| DEC | What | Readiness | Reality |
|---|---|---|---|
| `DEC-046` | Baseline fluid need | `PROVISIONAL` | Implemented |
| `DEC-047` | Exercise adjustment | `PARTIAL` | Implemented 2026-12-26 as a during-session line (see below) |
| `DEC-048` | Heat and altitude | `BLOCKED` | Ratified at Gate 6, mostly as a prohibition |
| `DEC-049` | Sweat and electrolyte loss | `BLOCKED` | Needs sweat-rate data |
| `DEC-050` | Safety escalation | `BLOCKED` | Needs a real, sourced threshold |

## "How much to drink" is not missing

The roadmap marks it MISSING. It ships today: `waterMl = weightKg * 33` in
`src/lib/mealPersonalization.ts`.

Two things about it are worth fixing, neither of which is new work on the number itself:

- **It is a collapsed range. — FIXED (2026-09-17).** `waterMl` in `mealPersonalization.ts` now returns
  the 30-35 mL/kg/day band itself (`{ min, max }`), and `PersonalPlanView.tsx`'s "Su" card shows it as a
  range (e.g. "2.1-2.5 L"), the same pattern as the Protein/Yağ/Karbonhidrat/Lif cards. Its citation badge
  was also corrected to its own group ("Su ihtiyacı (temel sıvı)") rather than the AMDR macro-range
  group it was previously (incorrectly) folded into.
- **Its source was wrong. — FIXED (2026-10-28).** The app cited the DRI for the 30-35 mL/kg range, but the
  DRI Adequate Intake for total water is a fixed figure (3.7 L/day men, 2.7 L/day women, food water
  included), not a per-kg rule. The range is a clinical estimate stated verbatim in Krause 16e (ch. 12,
  p. 218: "Adult fluid needs often are estimated at 1 mL of water per kilocalorie consumed, or 30 to
  35 mL/kg of usual body weight"). The "Su" card now cites Krause first and DRI second.
- **One question needed settling first. — RESOLVED (2026-10-28, owner decision): total fluid.** The "Su" card now reads "toplam sıvı, yiyecekler dahil", matching Krause's wording (all fluid sources). Original note: The DRI Adequate Intake the spec cites, roughly 2.7 L/day for
  women and 3.7 L/day for men, explicitly **includes water from food**. The app presents its figure as
  a drinking target. Whether the 30-35 mL/kg approximation means total water or beverages only is not
  stated in the spec, and the number should not be labelled "drink this much" until it is.

## "When to drink" has no owning decision

Domain H covers amount, exercise, environment, electrolytes and safety escalation. **None of the five
covers timing**, either relative to meals or across the day. So this item is not blocked, it is
unowned, and creating a new `DEC` is not something to do casually.

It is also the highest-risk item in this section. Advice about drinking around meals is precisely where
unsourced folk claims live, and the corpus bars unsupported guidance. Nothing in the corpus supports a
specific gap before or after eating.

**Recommendation: ship nothing here for MVP unless a source is produced.** Spreading intake across the
day is defensible. A specific number of minutes before or after a meal is not, on anything currently in
the corpus.

## Why the rest stays blocked

- `DEC-047` — **PARTIAL, implemented 2026-12-26** (branch `feature/sport-fluid-and-fixes`). The
  exercise-duration data now exists: "Sporlarımı gir" (see [`sport-training-mvp.md`](sport-training-mvp.md))
  stores minutes per session. When a plan has sports, a note under the target cards says "Spor günlerinde ek
  sıvı: antrenman sırasında saatte 0,4-0,8 L" with the longest session scaled (rounded to 50 mL), plus the
  advice to weigh before/after a session and not to drink more than is lost. Sources: ACSM 2007 (Sawka et
  al., PubMed 17277604) and SN4 ch. 9 p. 330, its own "Spor sırasında sıvı" source group. The daily Su range
  (DEC-046) is unchanged: the extra is shown per session, not folded into the daily figure. Not done: sweat
  rate input (DEC-049), heat (DEC-048), sodium for >1 h sessions.
- `DEC-048` was ratified at Gate 6 and the ratification is mainly a **prohibition**: no population heat
  multiplier, because sweat rate varies from about 0.5 to over 3 L/h between individuals, so a single
  multiplier would be a misspecification rather than a rough approximation. Altitude gets an additive
  1-1.5 L/day increment, scoped to altitude training and competition only.
- `DEC-050` is the one with real harm potential. Over-drinking guidance is not harmless, and
  hyponatremia escalation needs a sourced threshold nobody has supplied.

## MVP scope

In:

- Show the baseline as a 30-35 mL/kg range rather than a single midpoint. — DONE (2026-09-17).
- Settle and then state what the figure covers, total water or beverages. — still open.
- Keep it a context figure, consistent with how BMI and waist are treated.

Out:

- Heat, altitude, sweat rate and electrolytes. All blocked on absent data (exercise: see DEC-047 above).
- Timing guidance, unless sourced.
- Fluid logging or tracking against a target.
