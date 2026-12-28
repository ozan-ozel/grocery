// "Yapıştır" on Antrenman defteri: typed or dictated sets ("21 Aralık şınav 10
// artı 8") turned into dated sets. What cannot be read comes back as text with
// the reason, so the sheet shows it before anything is saved.
//
//  - One date, then the sets of that day: "21.12 18-12", "17-8x3" (17 and three
//    times 8), "10 tekrar 20 kg", "3 set 8", and "1 dk 30 sn" for timed moves.
//  - A move or day name holds until the next one, on its own line or in place.
//  - Sets with no date are one week after the ones before them; "boş" skips the
//    date or week it stands for.
import { parseDecimal } from "./decimal";
import { EARLIEST, fold, monthNumber, resolveDate } from "./pastedText";
import {
  sessionsOf,
  WORKOUT_LIMITS,
  type WorkoutExercise,
  type WorkoutNotebook,
  type WorkoutSet,
} from "./workoutLog";

export type PastedSet = Pick<WorkoutSet, "reps" | "weightKg" | "durationSec">;

export type WorkoutPasteProblem =
  | "unreadable" // not a date, a name or a set
  | "date" // a day that does not exist, or before 2000
  | "future"
  | "noDate" // sets before any date
  | "noSets" // a date with nothing on it
  | "noMove" // sets before any move name
  | "unknownMove" // a name that is not in the notebook
  | "whichDay" // the move is on several days and nothing says which
  | "range";

export type WorkoutPasteRow = {
  kind: "new" | "same" | "replace";
  exercise: WorkoutExercise;
  date: string;
  sets: PastedSet[];
  // The sets already logged for the move on that date.
  current: WorkoutSet[];
};

export type WorkoutPasteResult = {
  rows: WorkoutPasteRow[];
  problems: { problem: WorkoutPasteProblem; text: string }[];
};

// ---------------------------------------------------------------------------
// Words

const UNITS = ["bir", "iki", "uc", "dort", "bes", "alti", "yedi", "sekiz", "dokuz"];
const TENS = ["on", "yirmi", "otuz", "kirk", "elli", "altmis", "yetmis", "seksen", "doksan"];
const NUMBER_WORDS = new RegExp(
  `(?<![\\p{L}\\d])(?:(${TENS.join("|")})(?:\\s+(${UNITS.join("|")}))?|(${UNITS.join("|")}))(?![\\p{L}\\d])`,
  "gu",
);

// "on iki" -> "12": dictation may write a number as words. Move names go
// through it too, so one with a number word in it still matches.
function normalize(text: string): string {
  const clean = text.normalize("NFC").replace(/["*#\\]/g, " ");
  let out = "";
  let from = 0;
  for (const m of fold(clean).matchAll(NUMBER_WORDS)) {
    const value =
      (m[1] ? (TENS.indexOf(m[1]) + 1) * 10 : 0) + UNITS.indexOf(m[2] ?? m[3] ?? "") + 1;
    out += clean.slice(from, m.index) + String(value);
    from = m.index + m[0].length;
  }
  return out + clean.slice(from);
}

const WEEKDAYS = [
  ["pazartesi", "pzt"],
  ["sali", "sal"],
  ["carsamba", "cars", "car"],
  ["persembe", "pers", "per"],
  ["cuma", "cum"],
  ["cumartesi", "ctesi", "cmt"],
  ["pazar", "paz"],
];
const weekdayOf = (name: string) => WEEKDAYS.findIndex(names => names.includes(fold(name.trim())));
// 0 = Monday.
const weekdayOfDate = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

function addWeek(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Readers. Each looks at the start of the folded text and returns the length it
// used, or null.

type DateRead = { length: number; year: string | undefined; month: number; day: number };

// A dash only makes a date with a full year: "18-12" is two sets here.
function readDate(text: string, lineStart: boolean): DateRead | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(text);
  if (m) return { length: m[0].length, year: m[1], month: Number(m[2]), day: Number(m[3]) };
  m =
    /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})(?!\d)/.exec(text) ??
    /^(\d{1,2})(\.)(\d{1,2})(?:\.(\d{2}))?(?!\d)(?!\s*(?:kg|kilo|dk|dakika|sn|saniye))/.exec(text) ??
    (lineStart ? /^(\d{1,2})(\/)(\d{1,2})(?!\d)/.exec(text) : null);
  if (m) return { length: m[0].length, year: m[4], month: Number(m[3]), day: Number(m[1]) };
  m = /^(\d{1,2})\s*(\p{L}{3,})(?:'\p{L}+)?(?:\s+(\d{4})(?!\d))?/u.exec(text);
  const month = m ? monthNumber(m[2]) : 0;
  return m && month > 0 ? { length: m[0].length, year: m[3], month, day: Number(m[1]) } : null;
}

const SEPARATOR = /^(?:[\s+,;:.()–—/-]|(?:arti|ve|tekrar)(?![\p{L}\d]))+/u;
const separatorLength = (text: string) => SEPARATOR.exec(text)?.[0].length ?? 0;

const KG = String.raw`(\d+(?:[.,]\d+)?)\s*(?:kg|kilogram|kilo)(?!\p{L})`;
const TIMES = String.raw`\s*(?:x|×|kere|carpi)\s*`;
const NOT_A_COUNT = String.raw`(?![\d]|[.]\d|\s*(?:kg|kilo|dk|dakika|sn|saniye|set)(?!\p{L}))`;
const re = (source: string) => new RegExp(`^${source}`, "u");

const REPS_AT_KG = re(String.raw`(\d+)${TIMES}${KG}`);
const REPS_TIMES = re(String.raw`(\d+)${TIMES}(\d+)${NOT_A_COUNT}`);
const REPS_SETS = re(String.raw`(\d+)\s*set${String.raw`\s*(?:x|×)?\s*`}(\d+)${NOT_A_COUNT}`);
const REPS_THEN_SETS = re(String.raw`(\d+)\s*tekrar\s*(\d+)\s*set(?!\p{L})`);
// Not "26ya": a number with a suffix is part of a sentence.
const REPS_ONE = re(String.raw`(\d+)${NOT_A_COUNT}(?!(?!tekrar)\p{L})`);
const WEIGHT = re(String.raw`@?\s*${KG}`);
const DURATION = String.raw`(?:(\d+)\s*(?:dk|dakika)(?!\p{L})(?:\s*(\d+)(?!\d)\s*(?:sn|saniye)?(?!\p{L}))?|(\d+):(\d{2})(?!\d)|(\d+)(?!\d)\s*(?:sn|saniye)?(?!\s*\p{L}))`;
const TIME_TIMES = re(String.raw`(\d+)(?:${TIMES}|\s*set\s*)${DURATION}`);
const TIME_ONE = re(DURATION);

function seconds(groups: (string | undefined)[]): number {
  const [minutes, rest, clockMinutes, clockSeconds, only] = groups;
  if (minutes !== undefined) return Number(minutes) * 60 + Number(rest ?? 0);
  if (clockMinutes !== undefined) return Number(clockMinutes) * 60 + Number(clockSeconds);
  return Number(only);
}

const MAX_REPEAT = 20;

// The sets at the start of the text, as far as they go. A date ends them.
function readSets(text: string, timed: boolean): { sets: PastedSet[]; length: number } {
  const sets: PastedSet[] = [];
  let at = 0;
  let unweighted = 0; // index of the first set the next "20 kg" belongs to
  let ahead: number | null = null; // a weight said before its sets
  const add = (count: number, set: PastedSet) => {
    for (let i = 0; i < count; i++) sets.push({ ...set, weightKg: set.weightKg ?? ahead });
  };
  for (;;) {
    const from = at + separatorLength(text.slice(at));
    const rest = text.slice(from);
    if (readDate(rest, false)) break;
    let m: RegExpExecArray | null;
    if (timed) {
      if ((m = TIME_TIMES.exec(rest)) && Number(m[1]) >= 1 && Number(m[1]) <= MAX_REPEAT)
        add(Number(m[1]), { reps: null, weightKg: null, durationSec: seconds(m.slice(2)) });
      else if ((m = TIME_ONE.exec(rest)))
        add(1, { reps: null, weightKg: null, durationSec: seconds(m.slice(1)) });
      else break;
    } else if ((m = REPS_AT_KG.exec(rest))) {
      add(1, { reps: Number(m[1]), weightKg: parseDecimal(m[2]), durationSec: null });
      unweighted = sets.length;
    } else if ((m = WEIGHT.exec(rest))) {
      const weightKg = parseDecimal(m[1]);
      if (unweighted === sets.length) ahead = weightKg;
      for (let i = unweighted; i < sets.length; i++) sets[i].weightKg = weightKg;
      unweighted = sets.length;
    } else if ((m = REPS_THEN_SETS.exec(rest)) && Number(m[2]) >= 1 && Number(m[2]) <= MAX_REPEAT) {
      add(Number(m[2]), { reps: Number(m[1]), weightKg: null, durationSec: null });
    } else if ((m = REPS_SETS.exec(rest)) && Number(m[1]) >= 1 && Number(m[1]) <= MAX_REPEAT) {
      add(Number(m[1]), { reps: Number(m[2]), weightKg: null, durationSec: null });
    } else if ((m = REPS_TIMES.exec(rest))) {
      // "8x3" and "3x8" both mean three sets of eight: the smaller is the count.
      const [low, high] = [Number(m[1]), Number(m[2])].sort((a, b) => a - b);
      if (low < 1 || low > MAX_REPEAT) break;
      add(low, { reps: high, weightKg: null, durationSec: null });
    } else if ((m = REPS_ONE.exec(rest))) {
      add(1, { reps: Number(m[1]), weightKg: null, durationSec: null });
    } else break;
    at = from + m[0].length;
  }
  // 0 kg is a set without a weight, as in the form.
  for (const set of sets) if (set.weightKg === 0) set.weightKg = null;
  return { sets, length: at };
}

function setInRange(set: PastedSet): boolean {
  const within = (value: number | null, [low, high]: readonly [number, number]) =>
    value === null || (value >= low && value <= high);
  return (
    within(set.reps, WORKOUT_LIMITS.reps) &&
    within(set.weightKg, WORKOUT_LIMITS.weightKg) &&
    within(set.durationSec, WORKOUT_LIMITS.durationSec)
  );
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A name at the start of the text, spaces counting as one.
function readName(text: string, name: string): number | null {
  const words = fold(normalize(name)).trim().split(/\s+/).map(escaped);
  if (words[0] === "") return null;
  return new RegExp(`^${words.join("\\s+")}(?![\\p{L}\\d])`, "u").exec(text)?.[0].length ?? null;
}

// ---------------------------------------------------------------------------

const sameSets = (a: PastedSet[], b: PastedSet[]) =>
  a.length === b.length &&
  a.every(
    (set, i) =>
      set.reps === b[i].reps &&
      set.weightKg === b[i].weightKg &&
      set.durationSec === b[i].durationSec,
  );

// With `only` the text is about that move, and no name is needed.
export function parseWorkoutPaste(
  text: string,
  notebook: WorkoutNotebook,
  today: string,
  only: WorkoutExercise | null = null,
): WorkoutPasteResult {
  const problems: WorkoutPasteResult["problems"] = [];
  const found = new Map<string, { exercise: WorkoutExercise; date: string; sets: PastedSet[] }>();
  const exercises = only ? [only] : notebook.exercises;
  const byLength = [...exercises].sort((a, b) => b.name.length - a.name.length);

  let dayId: string | null = null;
  // The moves the last name fits (the same name can be on several days).
  let moves: WorkoutExercise[] | "unknown" = only ? [only] : [];
  let date: string | null = null;
  let dateIsFresh = false; // given, and no sets on it yet
  let moveIsFresh = false; // named since the last sets
  let freshDateText = "";

  function nameAt(rest: string): { length: number; moves: WorkoutExercise[] } | null {
    for (const exercise of byLength) {
      const length = readName(rest, exercise.name);
      if (length !== null) {
        const name = fold(normalize(exercise.name)).trim();
        return {
          length,
          moves: exercises.filter(item => fold(normalize(item.name)).trim() === name),
        };
      }
    }
    // The start of a name ("lateral") when only one name begins with it.
    const said = /^\p{L}{3,}(?:\s+\p{L}+)*/u.exec(rest)?.[0];
    if (!said) return null;
    const words = said.split(/\s+/);
    for (let count = words.length; count > 0; count--) {
      const part = words.slice(0, count).join(" ");
      if (["bos", "sonraki", "tekrar"].includes(part)) continue;
      const fits = exercises.filter(item => fold(normalize(item.name)).trim().startsWith(part));
      if (fits.length > 0 && new Set(fits.map(item => fold(item.name).trim())).size === 1) {
        const length = new RegExp(`^${words.slice(0, count).map(escaped).join("\\s+")}`, "u").exec(rest);
        return { length: length?.[0].length ?? part.length, moves: fits };
      }
    }
    return null;
  }

  function dayAt(rest: string): { length: number; id: string | null } | null {
    for (const day of [...notebook.days].sort((a, b) => b.name.length - a.name.length)) {
      const length = readName(rest, day.name);
      if (length !== null) return { length, id: day.id };
    }
    const word = /^\p{L}+/u.exec(rest)?.[0] ?? "";
    const weekday = weekdayOf(word);
    if (weekday < 0) return null;
    return {
      length: word.length,
      id: notebook.days.find(day => weekdayOf(day.name) === weekday)?.id ?? null,
    };
  }

  function pickMove(onDate: string): WorkoutExercise | WorkoutPasteProblem {
    if (moves === "unknown") return "unknownMove";
    if (moves.length === 0) return "noMove";
    if (moves.length === 1) return moves[0];
    const inDay = moves.filter(move => move.dayId === dayId);
    if (inDay.length === 1) return inDay[0];
    const weekday = weekdayOfDate(onDate);
    const onWeekday = moves.filter(move => {
      const day = notebook.days.find(item => item.id === move.dayId);
      return day !== undefined && weekdayOf(day.name) === weekday;
    });
    return onWeekday.length === 1 ? onWeekday[0] : "whichDay";
  }

  function leaveDate() {
    if (dateIsFresh) problems.push({ problem: "noSets", text: freshDateText });
    dateIsFresh = false;
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const raw = normalize(rawLine).trimEnd();
    const line = fold(raw);
    let at = 0;
    let onlyNames = true;

    // What is left of the line up to its next date.
    const chunkEnd = (from: number) => {
      for (let i = from + 1; i < line.length; i++)
        if (/\d/.test(line[i]) && !/[\p{L}\d.,/-]/u.test(line[i - 1]) && readDate(line.slice(i), false))
          return i;
      return line.length;
    };
    const skip = (problem: WorkoutPasteProblem, from: number) => {
      const end = chunkEnd(from);
      problems.push({ problem, text: raw.slice(from, end).trim() });
      at = end;
    };

    while (at < line.length) {
      const gap = separatorLength(line.slice(at));
      if (gap > 0) {
        at += gap;
        continue;
      }
      const rest = line.slice(at);
      const start = at;

      const dated = readDate(rest, raw.slice(0, at).trim() === "");
      if (dated) {
        onlyNames = false;
        leaveDate();
        const day = resolveDate(dated, today);
        if (!day || day < EARLIEST || day > today) {
          date = null;
          skip(day && day > today ? "future" : "date", start);
          continue;
        }
        date = day;
        dateIsFresh = true;
        freshDateText = raw.slice(start, start + dated.length);
        at += dated.length;
        continue;
      }

      const blank = /^bos(?![\p{L}\d])/u.exec(rest);
      if (blank) {
        onlyNames = false;
        if (dateIsFresh) dateIsFresh = false;
        else if (date) date = addWeek(date);
        // Blank counts as that week's entry for the move.
        moveIsFresh = false;
        at += blank[0].length;
        continue;
      }
      const next = /^sonraki(?:\s+hafta)?(?![\p{L}\d])/u.exec(rest);
      if (next) {
        at += next[0].length;
        continue;
      }

      const named = nameAt(rest);
      if (named) {
        moves = named.moves;
        moveIsFresh = true;
        at += named.length;
        continue;
      }
      const day = dayAt(rest);
      if (day) {
        dayId = day.id;
        at += day.length;
        continue;
      }

      const timed = moves !== "unknown" && moves.length > 0 && moves[0].measure === "time";
      const { sets, length } = readSets(rest, timed);
      if (sets.length > 0) {
        onlyNames = false;
        const chunk = raw.slice(start, start + length).trim();
        at += length;
        // A new move without a date of its own was done on the same day.
        if (date && !dateIsFresh && !moveIsFresh) date = addWeek(date);
        dateIsFresh = false;
        moveIsFresh = false;
        if (!date) {
          problems.push({ problem: moves === "unknown" ? "unknownMove" : "noDate", text: chunk });
          continue;
        }
        if (date > today) {
          problems.push({ problem: "future", text: chunk });
          continue;
        }
        const move = pickMove(date);
        if (typeof move === "string") {
          problems.push({ problem: move, text: `${freshDateText} ${chunk}`.trim() });
          continue;
        }
        if (!sets.every(setInRange)) {
          problems.push({ problem: "range", text: chunk });
          continue;
        }
        // The same move and date again: more sets of that day.
        const key = `${move.id} ${date}`;
        const entry = found.get(key);
        if (entry) entry.sets.push(...sets);
        else found.set(key, { exercise: move, date, sets });
        // Words after the sets are a note; the notebook has no place for one.
        const more = line.slice(at + separatorLength(line.slice(at)));
        if (
          more !== "" &&
          !readDate(more, false) &&
          !/^(?:bos|sonraki)(?![\p{L}\d])/u.test(more) &&
          !nameAt(more) &&
          !dayAt(more)
        )
          skip("unreadable", line.length - more.length);
        continue;
      }

      // A word before the sets that names nothing here. The sets after it are
      // not the previous move's.
      const word = /^\p{L}[\p{L}\s]*/u.exec(rest);
      const after = word ? rest.slice(word[0].length) : "";
      if (word && (after === "" || /^\d/.test(after) || separatorLength(after) > 0)) {
        dateIsFresh = false;
        if (!only) moves = "unknown";
        skip("unknownMove", start);
        continue;
      }
      dateIsFresh = false;
      skip("unreadable", start);
    }
    // A name alone on its line starts a new block with its own dates.
    if (onlyNames && line.trim() !== "" && !dateIsFresh) date = null;
  }
  leaveDate();

  const rows = [...found.values()].map(({ exercise, date: day, sets }): WorkoutPasteRow => {
    const current = sessionsOf(notebook, exercise.id).find(s => s.date === day)?.sets ?? [];
    const kind = current.length === 0 ? "new" : sameSets(sets, current) ? "same" : "replace";
    return { kind, exercise, date: day, sets, current };
  });
  return { rows, problems };
}
