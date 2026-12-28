## GOAL

	Status note (2026-12-22): a second, switchable named plan per account (2026-12-22, shipped 2026-12-22, migration 30 applied; see docs/superpowers/plans/2026-12-22-two-personal-plans.md); see docs/mvp-scope/goal-mvp-roadmap.md.

	Determine the user’s primary goal category (maintenance, weight loss, weight gain, muscle/lean-mass ... ?
	
	Determine whether a vague or purely qualitative goal statement (“get healthier,” “feel better”) can be… ?

## BASELINE PROFILE

	MVP, done in individualization

## Clinical Safety Boundary 

	Add disclaimer - DONE 2026-10-28: self-attestation checkbox withholds targets (DEC-012) + red-flag note (DEC-013); saved on the account 2026-12-23 (branch), see docs/mvp-scope/life-stage-mvp.md

## Body composition
	
	Create a single mvp scope feature for this. - SCOPED, see docs/mvp-scope/body-composition-mvp.md; capture half (weight log) shipped and deployed 2026-12-25 (migration 33 applied live); pasting many past weights at once shipped and deployed 2026-12-28
	Until weight tracking exists, targets carry a "starting estimate" note (DEC-020 posture, 2026-10-28)

## Macros - MVP, done in individualization - SCOPED, see docs/mvp-scope/macros-mvp.md

	Determine how the protein requirement is distributed across the day’s eating occasions !IMPORTANT - provisional consumer shipped 2026-09-23; source cited in the app 2026-10-28; planned/eaten split ("Yedim" per meal) on a branch 2026-12-23, see docs/mvp-scope/macros-mvp.md

	Determine an appropriate total daily carbohydrate requirement given goal, energy prescription, and tra… - DONE, CHECKED (2026-09-15: very_high band corrected from 10-12 to 6-10 g/kg/day, 130g DRI floor and sedentary/light AMDR added, see docs/mvp-scope/macros-mvp.md)

	Max - min macros in a meal guidance - MISSING

	Determine how a disclosed dietary pattern or restriction (for mvp only => vegan, vegetarian, pescatarians) constrains… - TO BE IMPLEMENTED

## Micronutrient

	Will be done in v2, backlog

## Hydration - SCOPED, see docs/mvp-scope/hydration-mvp.md (baseline-fluid source corrected to Krause 2026-10-28; during-exercise fluid line from "Sporlarımı gir", DEC-047, 2026-12-26)

	Small and useful tips on when to drink (how long before or after meal, during which periods of day, etc.) - MISSING

	How much to drink - MISSING

## GI Tolerance - SCOPED, see docs/mvp-scope/gi-tolerance-mvp.md

	Create a restricted scope for this feature (only the most common ones) - MISSING

	Exclude foods and meals functionality should be present - TO BE CHECKED

## Meal Structure - SCOPED, see docs/mvp-scope/meal-structure-mvp.md

	Determine how many eating occasions a plan structures around and what inputs drive that choice - MISSING

	Determine how pre-exercise, during-exercise, and post-exercise/recovery nutrient timing needs are - V2, Backlog

	Determine how daily macro/energy targets are distributed across the chosen eating occasions - MISSING (covered by per-slot totals; 2026-10-29 the planning target became one energy-consistent point inside the macro ranges and the ara slot snack-tagged meals only, see docs/mvp-scope/meal-structure-mvp.md)

	What is the best combination of macros in a meal that would be healty for digestion and gut? - MISSING


## Food Selection - SCOPED, see docs/mvp-scope/food-selection-mvp.md

	For mvp, covered with exclude function. - MISSING

	Evening ideas (DEC-060): "Akşam için fikirler" on Meal Plan, closed by default as a secondary section - SHIPPED, folded 2026-12-25, see docs/mvp-scope/food-selection-mvp.md

	Restrictions and allergies (DEC-061): PARTIAL, only 35/103 foods have allergen-group data; the "Ürünler" list warns about allergy exclusions and asks before adding, built 2026-12-27; "Yemekler" says how many meals exclusions hide and why, built 2026-12-28, see docs/mvp-scope/food-selection-mvp.md
	Using what is at home (DEC-065): "Evdekiler" tab in the Yemekler sheet guesses the pantry from recently checked shopping items and ranks meals by coverage - SHIPPED 2026-12-23 with slot filter and "Listeye ekle" for the missing foods, owner-tested 2026-12-24, see docs/mvp-scope/food-selection-mvp.md

## Meal Construction/Prep - SCOPED, see docs/mvp-scope/meal-construction-mvp.md

	Determine how a set of selected foods and portions is translated into constructed meals - MISSING (curated combos cover the meals; portion tiers Küçük/Normal/Büyük + custom multiplier shipped 2026-09-19; authored dry-weight portions lowered and 10 canned + 2 snack meals added 2026-10-29, see docs/mvp-scope/meal-construction-mvp.md)

	Batch cooking / leftovers (DEC-069): backend shipped earlier; Yemek Planı UI ("Toplu Hazırlıklar" sheet + per-meal "Partiden" allocation) shipped 2026-09-19, UI hidden again since 2026-09-20 pending re-wiring to the renamed Yemekler sheet (BATCH_PREP_VISIBLE in MealPlanView.tsx), see docs/mvp-scope/meal-construction-mvp.md

	Adjusting the plan when the user deviates (DEC-070): meal cards for meals added from Yemekler, slot/day clear and a 5-step undo of every meal-plan change - SHIPPED 2026-09-21, see docs/mvp-scope/meal-construction-mvp.md

	We also want to be able to interfere (add, update, delete) these recipes. - SHIPPED 2026-09-20 (user-authored saved meals with optional steps; see docs/mvp-scope/meal-construction-mvp.md)

	Create different section like ingredients, preparation, cooking, serve, storing for later days (freezer, how to cool and heat in later days) - MISSING (only a free-text list of preparation steps exists, on the user's own saved meals; no structured sections, no food-safety guidance - see docs/mvp-scope/meal-construction-mvp.md)

## Shopping - SCOPED, see docs/mvp-scope/shopping-mvp.md

	Create a very simple mvp scope, check whether it is implemented already

## Monitoring - SCOPED, see docs/mvp-scope/monitoring-mvp.md

	Create a very simple mvp scope

	Determine what data the application asks the user to log routinely, and at what cadence, across weight - MISSING

## Adaptive Loop

	Move this to V2, Backlog

## Sport/Training Data - PARTIAL (energy half shipped and deployed 2026-12-26: "Sporlarımı gir" refines PAL from Krause 16e; sport fluid line DEC-047 shipped; macro hooks not built; training notebook "Antrenman defteri" shipped and deployed 2026-12-27, feeds nothing into energy), see docs/mvp-scope/sport-training-mvp.md

	We are planning to get activity a bit more detailed in the onboarding process during energy individualization. So we need a mvp scope (not very detailed) for this one. Include HIIT, Fitness, cross fit, walking, cycling, swimmming, running for now, if these are too much, propose an expandable structure to add these info (mapping activities to macro values) iteratively.

## Clinical Scope

	Skip for now, V3, backlog

## Life Stage - DONE, see docs/mvp-scope/life-stage-mvp.md

	Create a very simple, limited scope for mvp (age only maybe?) — shipped: 18-100 age gate plus
	an explicit excluded-populations note on both the onboarding and Personal Plan profile screens.

## Access/Affordability - SCOPED, see docs/mvp-scope/access-affordability-mvp.md
	
	Determine whether the application aligns its default guidance to a named external food-guide/standard

## Governance/Confidence - SCOPED, see docs/mvp-scope/governance-confidence-mvp.md

	Determine how data-quality/confidence levels are communicated consistently across all decisions - MISSING

	Limit the scope of this, keep it simple.

	More detailed in V2.
