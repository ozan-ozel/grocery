# Evdekiler — "bu akşam ne yapsam?" design

Status: approved by the owner for implementation (2026-12-23); shipped (deployed 2026-12-23, with the follow-up below; tested by the owner on a phone 2026-12-24). Maps to `DEC-065` (pantry-aware selection, `BLOCKED`
as `GAP-D`: a product decision, not a science gap — `PRACTICAL_TRANSLATION_ANALYSIS.md` §3.3).

## Intent

The user stands at the fridge in the evening and wants a quick answer to "what can I make tonight from
what I have?" — pick a meal in a few taps and put it in the evening slot. Speed beats completeness.

## Goals

- Guess what is at home from what the user recently bought, let them correct it in one tap per item,
  and rank meals by how much of them that food covers.
- Reuse the existing Yemekler sheet (`MealsSheet.tsx`): adding, portions, exclusions and remaining-macro
  scoring already live there.

## Non-goals

- No pantry table, no new column, no migration, no new endpoint (12-function limit; `DEC-065`'s note warns
  against a speculative pantry schema). Everything derives from the shopping-list state already on the device.
- No multi-day plan, no "use it up before it spoils", no quantities (we never know how much is left).
- ~~No "add the missing items to the list" button in this version.~~ Added in the follow-up below.
- No assumed staples (salt, oil, water). Inventing a staple list would be a guess presented as fact.

## Anti-goals

- A suggestion must never break a food or allergen exclusion — the tab filters exactly like the others.
- A guess must never silently become "you have this": the guessed list is always shown, editable, above
  the results.

## Approaches considered

1. "Evdekilerle" switch on the meal-plan page's "Akşam için öneriler" — one tap, but that section only shows
   7 protein+carb patterns; bringing ready/saved meals there crowds the page.
2. **A new "Evdekiler" tab in the Yemekler sheet — chosen by the owner.** Ready meals, Yemeklerim and recipes
   are already together there, and a chosen meal lands straight in the slot.
3. A separate step-by-step screen — rejected: rewrites the add flow and is too heavy at the fridge.

## Design

**Guessed ingredients.** The checked items (`Item.checked`) with a `foodId` from the active list and from
every list whose `closedAt` is within the last 7 days, deduplicated by `foodId`. Items without a `foodId`
(free text that did not resolve) cannot be matched and are left out. Source: the active tenant's `State`
(App already holds it; MealPlanView needs it passed down, plus to MealsSheet).

**Tab.** A fourth Smooth Pill tab "Evdekiler" (`surface="card"`, as the sheet's other tabs) in `MealsSheet`,
shown for every slot (most useful for akşam; no reason to hide it elsewhere). Top: the guessed foods as
removable chips, plus "+ Ekle" that searches the food catalog (`foods`) to add one. Below: meals.

**Edits persist for the day.** Removals and additions are kept in localStorage under a new key
`grocery.pantryEdits.v1:<tenantId>` = `{ date, added: foodId[], removed: foodId[] }`, ignored once `date` is
not today, and cleared on sign-out (add the prefix to `bootCache.ts`'s clear list). Reason: the sheet mounts
fresh on every open, and reopening it at the fridge should not undo the corrections. (My call.)

**Candidates.** The same set the other tabs show — ready meals (already exclusion-filtered), the user's saved
meals and recipes — after the same exclusion filter. Coverage = share of a meal's distinct foods that are in
the confirmed set. Meals with zero overlap are hidden.

**Order.** Coverage first (all present before one missing before two…); within equal coverage, the existing
"Sana uygun" slot score (`mealRecommend` / `scoreInstance`) against the remaining macros. When recommendations
are hidden (out of scope, DEC-012, or targets incompatible) order by coverage then name — no macro wording.
(My call.)

**Row.** The existing `MealRow`, plus one line under the name: "Evdekilerle hazır" or "Eksik: soğan, yoğurt"
(at most three names, then "+N"). Tapping adds it exactly like the other tabs.

**Empty states (Turkish copy).** No guessed items: "Son 7 günde alındı işaretlediğin bir ürün yok. Evde olanları
+ Ekle ile seçebilirsin." Items but no meal overlaps: "Bu malzemelerle eşleşen bir yemek bulamadık."

## Left to the builder

Component split, exact chip styling within the UI patterns, and the catalog-search control (reuse what the
sheet's search already does where possible).

## Docs on ship

Trio for `DEC-065` (`food-selection-mvp.md` status, `roadmap_v2.md` line, `DEC_REGISTER.md` row note,
`mvp-scope/README.md`); `architecture.md` (persisted key row, the tab in "Saved meals"); `CURRENT_STATE.md`.

## Follow-up (2026-12-23): slot filter and "Listeye ekle"

Approved by the owner after the first version shipped.

- **Slot.** The list keeps only meals that fit the sheet's slot, by the same `fitsSlot` rule as "Sana uygun"
  (kahvaltı → breakfast-tagged, ara → snack-tagged, öğle/akşam → the rest). Saved meals have no tags and
  count as main meals, so a "Tüm yemekleri göster (+N)" link below the list turns the filter off for the
  visit ("Sadece bu öğüne uygunları göster" turns it back on). With nothing left for the slot it says so
  and still offers the link.
- **Listeye ekle.** Beside "Eksik: …", a button adds the missing foods to the active shopping list with the
  row's portion grams (summed when a food repeats), through the same `onAddShoppingItem` the day's plan uses;
  a food already on the list is skipped. When every missing food is on the list the button reads
  "Listede ✓", and a tap removes them (same as the plan's evening-meal toggle).
- **Not "at home".** Being on the list changes nothing in the guess; only checking an item off does.
