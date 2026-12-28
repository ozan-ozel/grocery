# Food Selection — MVP Scope

Domain K is `DEC-060` through `DEC-065`. Your roadmap note is right: for MVP this is covered by the
exclude function. The MISSING label is not.

| DEC | What | Readiness | Reality |
|---|---|---|---|
| `DEC-060` | Per-occasion target to candidate foods | `SHIPPED` | `scoreAllMeals` implements the translation; `matchEveningMeals` (`src/lib/eveningRecommend.ts`, shipped 2026-09-16) extends it with a quantity-solving evening path — see below |
| `DEC-061` | Restrictions, allergies and preferences filter | `PARTIAL` | Code done and safety-tested, data incomplete |
| `DEC-062` | Prioritize candidates by nutrient density | `BLOCKED` | Needs micronutrient-density data |
| `DEC-063` | Generate substitutions | `BLOCKED` | No substitution mechanism |
| `DEC-064` | Weight by cost, convenience, culture | `BLOCKED` | No cost or cultural data model |
| `DEC-065` | Use existing grocery and pantry data | `IN PROGRESS` | A product decision, not a science gap (`PRACTICAL_TRANSLATION_ANALYSIS.md` §3.3) — see "Evdekiler" below |

## Evening-meal quantity-aware recommendation (2026-09-16)

`DEC-060` was already `SHIPPED` via `scoreAllMeals` (`src/lib/mealMatch.ts`; `scoreAllCombos`/`comboMatch.ts` before the 2026-10-27 rename), which
rank fixed-gram authored combos by protein within a kcal budget. `src/lib/eveningRecommend.ts` adds a
second, additive path — `matchEveningCombos` — that solves grams per candidate protein+carb pattern
against the caller's actual remaining macros (bounded discrete search over realistic gram grids, not a
sequential protein-then-kcal formula, so a higher-fat protein source doesn't blow the remaining fat
budget the way a sequential solver would). `mealMatch.ts` itself is unchanged.

Candidates are limited to foods confirmed in the checked-in `data/nutrition.json` seed (`tavuk göğsü`,
`dana kıyma`, `hindi göğsü` × `pirinç`, `bulgur`, `makarna`, 7 patterns) — antrikot/bonfile/kontrfile/
chicken thigh were not added because live-catalog access (the `nutrition` table can differ from the
seed) wasn't available in the implementing session. Add them once their exact live `name_tr` is
confirmed, e.g. via the Besin tab.

Shown as the "Akşam için öneriler" section of `MealPlanView.tsx` (it was first wired into the "Bugün"
tab of `TodayView.tsx`, which has since been retired to `archive/` — see `archive/README.md`), reusing
the existing `SuggestionCard`/"Listeye ekle"/"Hazırlanıyor"/"Yedim" UI and the existing gram-edit flow
after logging — no new UI component, no backend/schema change.

Since 2026-12-25 the section is "Akşam için fikirler": a dashed, closed-by-default header showing "N öneri ·
N yenildi", with a one-line note that the ideas follow the remaining calories and "Yedim" writes to the Akşam
slot (owner request: the open cards read as meals already in the plan). The open state is remembered per
device (`grocery.eveningIdeasOpen.v1`).

## Evdekiler — pantry-aware evening pick (2026-12-23, shipped and owner-tested 2026-12-24)

A fourth "Evdekiler" tab in the Yemekler sheet guesses what is at home from the checked items of the active
list and of lists closed in the last 7 days (exact food identity only), lets the user remove or add foods for
the day, and ranks ready and saved meals by how many of their foods are covered, with "Eksik: …" for the
rest. No pantry table or schema: it derives from the shopping-list state. Design:
`docs/superpowers/specs/2026-12-23-evdekiler-design.md`; plan: `docs/superpowers/plans/2026-12-23-evdekiler.md`.
Merged to `master` and deployed 2026-12-23, tested by the owner on a phone 2026-12-24, together with the
follow-up: the list follows the sheet's slot like "Sana uygun" (with "Tüm yemekleri
göster"), and "Listeye ekle" puts a meal's missing foods on the active shopping list.

## The one work item

`DEC-061` is `PARTIAL` for a single reason: allergen-class enforcement is implemented and
safety-tested, but only **35 of 103 catalog rows** have curated allergen-class mappings (19/89 before
the 2026-10-29 catalog polish, `supabase/29-nutrition-catalog-polish.sql`, which added known `present`
mappings only — absence is never inferred, so unmapped classes stay UNKNOWN). That is a data-coverage
gap, not a code gap.

The same polish also made food-level exclusions follow reviewed duplicate identities: an exclusion
recorded against a retired duplicate (e.g. `ceviz içi`) still blocks its active twin (`ceviz`), and
vice versa. See `data/catalog-review-2026-10-29.md`.

The Meal Plan's "Ürünler" sheet, which lists every food, warns about foods excluded as an allergy and asks before adding
one (2026-12-27); foods with an UNKNOWN class are covered by a general note, so the data gap above still matters there.

Because UNKNOWN blocks, marking e.g. "Yer fıstığı" as an allergy hides all 32 ready meals. Since 2026-12-28 the "Yemekler" sheet
says how many are hidden and why, and a group marked "Sevmiyorum" blocks known-PRESENT foods only (allergy and "Emin
değilim" still block UNKNOWN).

It is the same item tracked in `gi-tolerance-mvp.md`, listed here because this is the decision it
actually belongs to. Do it once.

## Out of scope

- Nutrient-density ranking, `DEC-062`. Blocked behind the micronutrient data, which is itself V2.
- Substitutions, `DEC-063`.
- Cost, convenience and cultural weighting, `DEC-064`. Inventing prices would be fabricated data.
- The shopping reconciliation against pantry data, `DEC-072` (the Evdekiler guess above is not reused for it yet).
