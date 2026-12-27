# Sport and Training Data — MVP Scope

Domain P is `DEC-092` through `DEC-095`. All four are `BLOCKED`, and all four give the same reason: no
structured training-data capture surface exists.

**Status (2026-12-26):** reopened by the owner — the 2026-09-15 decision deferring this domain to V3 is lifted.
The owner's framing matches this file: activity enters as calories (the PAL term), not as a separate
sport section. **Energy half built (shipped and deployed 2026-12-26 (merge `67ae18c`), live QATEST not run;
`supabase/34-personal-plan-activity-detail.sql` applied to Supabase 2026-12-26):** Kişisel Plan's "Sporlarımı gir" path — daily life without
sport (three options) plus walking/cycling/swimming/running with tempo, days/week and minutes — builds the PAL as
Krause 16e does (1.1 + daily + sport increments, Tables 2.3/2.4 and Appendix 10; registry in
`src/lib/activityEnergy.ts`). The five-level dropdown stays as the simple path. Not built: sport-driven protein,
carb timing and fluid (DEC-031–035, DEC-046–049, DEC-057) and DEC-093's classification. Design:
[`../superpowers/specs/2026-12-26-sport-activity-energy-design.md`](../superpowers/specs/2026-12-26-sport-activity-energy-design.md).

**Training notebook (2026-12-27, built on `feature/workout-notebook`, not shipped):** the owner lifted "Per-session
logging" from *Out of scope* for "Antrenman defteri", a record of moves, sets, weights and durations per training
day on Kişisel Plan. It implements no DEC and feeds nothing into energy, PAL or macros; the typical week above stays
the only activity input. Design:
[`../superpowers/specs/2026-12-27-workout-notebook-design.md`](../superpowers/specs/2026-12-27-workout-notebook-design.md).

So this section has the same shape as body composition. **Build the capture surface and the whole
domain unblocks.** Do not build the interpretation on top of it yet.

## One correction to the framing

The roadmap describes "mapping activities to macro values." Route it through energy instead:

```
activity  ->  activity energy cost  ->  PAL refinement (DEC-019)  ->  energy  ->  macros
```

`DEC-092`'s specification is explicit that training data is "a single intake hook, not a parallel
decision system," and that it **refines** the activity term rather than replacing the method. Mapping
an activity straight onto macros would skip the energy layer and recreate the independent macro loop
that Gate 5 barred.

## The expandable structure

Seven activities is not too many, but hardcoding them is the wrong shape regardless. Use a registry so
activities are added as **data, not code**:

```
{ id, label,
  category:      steady | interval | resistance | mixed,
  unit:          minutes | sessions,
  energy_cost:   { low, high },   // a band, never a point
  source }                        // required; the row is inert without it
```

Then: sessions per week, times minutes per session, times the cost band, gives a weekly increment and
from it a daily contribution to the PAL band.

Two rules that keep this honest:

- **A row without a source does nothing.** It can exist in the UI as a label, but it contributes no
  energy until someone transcribes a value from a real reference.
- **Bands, not points**, for the same reason as everywhere else in the energy work.

## On the seven

`walking`, `cycling`, `swimming`, `running` are steady-state and reasonably characterized in the
standard references. `HIIT`, `fitness` and `crossfit` are labels whose intensity varies enormously
between two people using the same word, so their bands will be wide and should stay wide.

Start with the four that source cleanly. The registry makes adding the rest a data task.

## Also cheap, also useful

`DEC-093`, recreational versus structured athlete, is described in the specification as
"classification logic, no numeric threshold." It needs no invented numbers, only the capture surface
above, so it is a low-cost addition once the registry exists.

## Out of scope

- `DEC-094`, competition and event-date windows. Needs a disclosed event date.
- `DEC-095`, relative energy deficiency and overtraining detection. It is a safety decision resting on
  a contested threshold, and it stays out until that is ratified.
- Per-session logging **as an energy or macro input**. The energy side captures a typical week; the training
  notebook (see the status above) is a separate record that nothing reads.
- Wearable or device import, which is a separate open question.
