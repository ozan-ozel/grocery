# Antrenman defteri (workout notebook) — design

**Date:** 2026-12-27
**Status:** approved 2026-12-27; shipped and deployed 2026-12-27 (merge `93248f1`)
**Domain:** sport and training (`docs/mvp-scope/sport-training-mvp.md`). That file lists "Per-session logging"
under *Out of scope*; the owner lifted that line on 2026-12-27 for this notebook. It stays outside the nutrition
chain: no DEC is implemented by it, and nothing it records feeds energy, PAL or macros.

## Intent

The owner wants to see their own progress in training: which moves they do on which training day, and how many
reps, how much weight or how long, session after session ("geçen hafta 12 squat, bu hafta 15"). The shape they
asked for is Trello's: **lists are training days, cards are moves.**

## Goals

- Lists = training days the user names ("Göğüs günü", "Bacak günü", "Kardiyo"), in an order they choose.
- Cards = moves inside a list ("Squat", "Şınav", "Plank"), in an order they choose, movable to another list.
- A card holds the move's sets, grouped by date. A set is either **reps (+ optional kg)** or **duration**; the card
  picks one of the two when it is created.
- Each card shows its progress: a small chart and the past sessions, newest first.
- Synced per account across devices, like Kilo takibi.

## Non-goals

- Any link to nutrition: no calories burned, no PAL, no macro change. The "Sporlarımı gir" typical-week input
  stays the only activity input to energy.
- Distance (km) as a set measure. Easy to add later as a third measure.
- Workout programs, timers, rest clocks, start/finish-session flow, reminders, wearable import.
- Sharing a notebook with household members.

## Anti-goals

- Reading as a nutrition feature (calorie numbers next to sets would mislead).
- A form-heavy flow: logging a set mid-workout must take a couple of taps on a phone.

## Placement and look

Kişisel Plan, directly under the **Kilo takibi** card (owner decision). On the page only a compact summary card:

```
┌ Antrenman defteri ─────────────┐
│ ≋ PZT  ŞIN · BEN               │  ← three-letter day and move names (owner feedback, 2026-12-27)
│ ≋ ÇAR  SQU · LUN               │
│ Son antrenman: dün (Çarşamba)  │
└────────────────────────────────┘
```

**Look (owner choice, 2026-12-27):** a dumbbell icon on the card, squared notebook paper behind the board (faded on the
card), and a colour per day drawn as a pencil scribble: above the day's list on the board, left of its name on the card.
Since 2026-12-28 each list is also framed in its colour with a tint fading downwards, with an ink mark in the scribble's colour inside its cards, and the closed card
shows up to seven days.

Empty state: "Henüz antrenman günü yok" and a "Gün ekle" button. The whole card is tappable (press flash from
`src/lib/pressFlash.ts`, like Kilo takibi) and opens the board in a tall `BottomSheet`:

```
[Göğüs günü]   [Bacak günü]   [+ Liste]      ← lists side by side, horizontal scroll (snap per list)
 Şınav          Squat
  son: 3×15      son: 4×12 @60kg
 Bench          Lunge
 [+ Hareket]    [+ Hareket]
```

**Set entry on the board (owner feedback, 2026-12-27, after the first release).** Every card has its own "+ Set",
which opens the set form inside the card, and "+ Hareket" also asks for today's first set (it may stay empty). Lists
are narrow, so two days fit side by side on a phone; the list with an open form or menu widens. The board sheet
closes in two stages: a swipe down rests it at about half the screen, a second one closes it, and one long drag to
the bottom closes it at once.

A list header has rename / delete (delete asks a second tap, like weight entries' "Sil"). A card shows its name
and its latest session in one line ("son: 3×15", "son: 4×12 @60kg", "son: 3 × 45 sn").

Tapping a card opens the move's own sheet (since 2026-12-28 with a back arrow to the board, while X closes the notebook; replacing the board sheet, as `WeightHistorySheet` swaps to
`WeightEntrySheet`; closing it returns to the board):

```
┌ Squat ─────────────── Bacak günü ┐
│ Bugün   [+ Set]                  │
│  1. 12 tekrar · 60 kg            │
│  2. 10 tekrar · 60 kg            │
│ Gelişim  (en iyi set)            │
│  chart                            │
│ Geçmiş                           │
│  24 Ara · 3 set · en iyi 10×55   │
└──────────────────────────────────┘
```

- **+ Set** pre-fills the previous set's values (or the last session's first set), so a repeat set is one tap on
  Kaydet. Sets of today can be edited or deleted; past sessions too, from Geçmiş.
- **Gelişim** (owner decision, 2026-12-27): the point is long-term growth, not a race on weight ("barfix'imi 1
  arttırmak"). The chart reuses `WeightChart`'s look (gridlines, fading area, highlighted latest point); one point
  per session date = that day's **best single set**: most reps in one set (not total or average, which move with the
  number of sets), or the longest set for a time move. Default series is **Tekrar**; a move that has any kg also
  offers **Ağırlık** (heaviest kg that day) through a two-item `SmoothPillTabs` (`surface="card"`). Above the chart
  two lines: **Rekor** — the all-time best of the shown series and its date — and **Başlangıçtan beri** — first
  session's value → latest session's value with the difference ("6 → 10 (+4)"). Fewer than two sessions → no chart,
  a one-line hint. A history row's "en iyi" uses the same best-set rule.
- Card menu: rename, move to another list, change nothing else (the measure is fixed once sets exist), delete.
- **Past dates (call):** the set form has a date field, default today, so a forgotten session can be backfilled;
  "+ Set" inside a Geçmiş session adds to that date. Pre-fill and "Son antrenman" follow `performed_on`, not entry
  time.
- **Deleting (call):** deleting a move or a day says what is lost ("Squat ve 42 set silinecek") and needs a second
  tap; no archive in v1.
- **Visibility (call):** the card shows under the same conditions as Kilo takibi (signed in, saved profile, not
  while the profile is being edited).

## Ordering and moving (Trello behaviour)

- Reorder lists, reorder cards within a list, move a card to another list.
- On a phone, long-press drag inside a horizontally scrolling sheet fights the scroll and swipe-to-dismiss. **Call:**
  ship explicit controls first — "Yukarı / Aşağı" and "Başka güne taşı" in the card menu, "Sola / Sağa" in the
  list menu — and treat drag-and-drop as a follow-up once the basics are used. (Builder: no drag library is to be
  added for v1.)

## Data

Three tables, per **user and plan slot** (plan 1 / 2), like `weight_entries` (`supabase/33-weight-entries.sql`):
same `text` ids, `app_users` cascade, RLS through `app_private.current_app_user_id()`. **Call:** per plan slot for
consistency with Kilo takibi; deleting plan 2 empties its notebook the same way it empties plan 2's weight log.

New migration `supabase/35-workout-notebook.sql`:

- `workout_days` — `id`, `user_id`, `plan`, `name` (1–40 chars), `position` int, timestamps.
- `workout_exercises` — `id`, `user_id`, `day_id` → `workout_days` on delete cascade, `name` (1–60), `measure`
  `'reps' | 'time'`, `position` int, timestamps.
- `workout_sets` — `id`, `user_id`, `exercise_id` → `workout_exercises` on delete cascade, `performed_on` date
  (device-local, like `measured_on`), `position` int (order within the day), `reps` int 1–500 null,
  `weight_kg` numeric 0–500 null, `duration_sec` int 1–36000 null, timestamps. Check: reps measure → `reps` set,
  `duration_sec` null; time measure → `duration_sec` set, `reps` and `weight_kg` null (enforced in the API, which
  knows the exercise's measure).

Indexes on (user_id, plan) for days, (day_id, position) for exercises, (exercise_id, performed_on desc) for sets.
Account deletion needs no change (cascade from `app_users`).

## API

No new function (12-function Hobby limit). A new `?_resource=workouts` branch in `api/personal-plan.ts`, with a
`vercel.json` rewrite `/api/workouts` → `/api/personal-plan?_resource=workouts`:

- `GET /api/workouts?plan=1|2` → the whole notebook: days with their exercises, each exercise with its sets
  (all of them; the notebook is small — revisit if it grows past a few thousand sets).
- `PUT` / `DELETE` per entity kind (`day`, `exercise`, `set`) with an id; a reorder call takes the ordered id list
  for one container. Each write returns the changed container so the client replaces it without a refetch.
- Same auth, validation style and ranges as weight entries.

## Client

- `src/lib/workoutLog.ts` — types, fetch/write helpers, the "latest session" and "progress points" helpers.
- `src/components/WorkoutNotebookCard.tsx` (summary card), `WorkoutBoardSheet.tsx` (lists), `WorkoutExerciseSheet.tsx`
  (sets, chart, history). Chart: generalise `WeightChart` over a value series rather than copying it.
- **Weak signal at the gym (call):** a set must not be lost when the network drops or the app is closed. Ids are
  generated on the device, PUTs are idempotent by id, and unsent writes sit in a persisted local queue that is
  replayed in order on the next load or reconnect (parents before children). The board shows unsent items with a
  small "gönderilmedi" mark and a "Tekrar dene" line, as Kilo takibi does for its pending entries.
- All copy Turkish. Sheets on `BottomSheet`; any `SmoothPillTabs` inside pass `surface="card"`.

## Docs to update when it ships

`sport-training-mvp.md` (lift the out-of-scope line, add a status note), `docs/mvp-scope/README.md` sport row
(also fix its stale "QATEST not run / fluid not built" text), `docs/roadmap_v2.md` sport line,
`docs/architecture.md` (tables, endpoint), `docs/CURRENT_STATE.md`, a plan row in
`docs/superpowers/plans/README.md`, and a session checkpoint. `DEC_REGISTER.md` is untouched: no DEC changes
state (note that in the checkpoint so the trio rule's gap is explained, not silent).

## Approaches considered

1. **Separate tables + `_resource` in `personal-plan`** — chosen by the owner. Synced, per-row writes, history
   queries cheap; costs a migration and endpoint code.
2. One JSON document on the personal-plan row — fastest, but rewrites everything per set, grows without bound and
   two devices can overwrite each other.
3. Device-only storage — fastest, but lost on a phone change and invisible on other devices.

## Left to the builder

Exact component split, sheet heights, id generation (follow weight entries), and the menu control's form (a small
sheet or an inline row of buttons) within the patterns above.
