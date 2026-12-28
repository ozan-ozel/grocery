// "Yapıştır" on Kilo geçmişi: turns pasted lines ("12.12 78,4") into dated
// weights. Nothing is guessed silently: every non-empty line comes back either
// read or with the reason it was not, and the sheet shows them before saving.
import { parseDecimal } from "./decimal";
import { WEIGHT_RANGE, type WeightEntry } from "./weightLog";

// One request's limit; same as WEIGHT_IMPORT_MAX in api/personal-plan.ts.
export const PASTE_MAX_ENTRIES = 500;

const EARLIEST = "2000-01-01";

export type PasteProblem = "unreadable" | "date" | "future" | "range";

export type PasteRow =
  // `current` is the weight already logged on that date, if any.
  | { kind: "new" | "same" | "replace"; date: string; weightKg: number; current: number | null }
  // A later line has the same date and is the one used.
  | { kind: "repeated"; date: string; weightKg: number }
  | { kind: "problem"; problem: PasteProblem; line: string };

const MONTHS = [
  "ocak", "subat", "mart", "nisan", "mayis", "haziran",
  "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik",
];

// "Şubat", "SUBAT" and "şub" compare equal.
function fold(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u");
}

function monthNumber(word: string): number {
  const name = fold(word);
  return name.length < 3 ? 0 : MONTHS.findIndex((month) => month.startsWith(name)) + 1;
}

// YYYY-MM-DD, or null for a day that does not exist (31.02).
function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

type DateMatch = { year: string | undefined; month: number; day: number; rest: string };

function matchDate(line: string): DateMatch | null {
  // 2026-12-12
  let m = /^(\d{4})([./-])(\d{1,2})\2(\d{1,2})(?!\d)(.*)$/.exec(line);
  if (m) return { year: m[1], month: Number(m[3]), day: Number(m[4]), rest: m[5] };
  // 12.12, 12.12.26, 12/12/2026
  m = /^(\d{1,2})([./-])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?!\d)(.*)$/.exec(line);
  if (m) return { year: m[4], month: Number(m[3]), day: Number(m[1]), rest: m[5] };
  // 12 Aralık, 12 Ara 2026
  m = /^(\d{1,2})\s+(\p{L}+)\.?(?:\s+(\d{4}))?(?!\d)(.*)$/u.exec(line);
  if (m && monthNumber(m[2]) > 0)
    return { year: m[3], month: monthNumber(m[2]), day: Number(m[1]), rest: m[4] };
  return null;
}

// A date without a year is its latest occurrence that is not in the future.
function resolveDate({ year, month, day }: DateMatch, today: string): string | null {
  if (year !== undefined) return isoDate(Number(year.length === 2 ? `20${year}` : year), month, day);
  const thisYear = Number(today.slice(0, 4));
  // 29.02 can be up to eight years back.
  for (let y = thisYear; y >= thisYear - 8; y--) {
    const date = isoDate(y, month, day);
    if (date && date <= today) return date;
  }
  return null;
}

// What may follow the date: a separator, an optional clock time, one weight.
const WEIGHT_PART =
  /^[\s:;,|–—-]+(?:\d{1,2}:\d{2}(?::\d{2})?[\s;,|–—-]+)?(\d{1,3}(?:[.,]\d+)?)\s*(?:kg|kilo)?[\s.;,|]*$/i;

function readLine(
  line: string,
  today: string
): { date: string; weightKg: number } | { problem: PasteProblem } {
  // Spreadsheet quotes and list bullets.
  const matched = matchDate(line.replace(/"/g, "").replace(/^[-•*\s]+/, ""));
  const weight = matched && WEIGHT_PART.exec(matched.rest);
  if (!matched || !weight) return { problem: "unreadable" };
  const date = resolveDate(matched, today);
  if (!date || date < EARLIEST) return { problem: "date" };
  if (date > today) return { problem: "future" };
  const weightKg = parseDecimal(weight[1]);
  if (weightKg < WEIGHT_RANGE[0] || weightKg > WEIGHT_RANGE[1]) return { problem: "range" };
  return { date, weightKg };
}

// One row per non-empty line, in the pasted order.
export function parseWeightPaste(text: string, entries: WeightEntry[], today: string): PasteRow[] {
  const logged = new Map(entries.map((entry) => [entry.measuredOn, entry.weightKg]));
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const read = lines.map((line) => ({ line, ...readLine(line, today) }));
  const lastIndex = new Map<string, number>();
  read.forEach((row, index) => {
    if ("date" in row) lastIndex.set(row.date, index);
  });
  return read.map((row, index): PasteRow => {
    if ("problem" in row) return { kind: "problem", problem: row.problem, line: row.line };
    const { date, weightKg } = row;
    if (lastIndex.get(date) !== index) return { kind: "repeated", date, weightKg };
    const current = logged.get(date) ?? null;
    const kind = current === null ? "new" : current === weightKg ? "same" : "replace";
    return { kind, date, weightKg, current };
  });
}
