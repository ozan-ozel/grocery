// What the "Yapıştır" readers (weightPaste.ts, workoutPaste.ts) share: Turkish
// letters folded for comparison, and day-month dates with an optional year.

export const EARLIEST = "2000-01-01";

const MONTHS = [
  "ocak", "subat", "mart", "nisan", "mayis", "haziran",
  "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik",
];

const PLAIN: Record<string, string> = { ı: "i", ş: "s", ğ: "g", ü: "u", ö: "o", ç: "c" };

// "Şubat", "SUBAT" and "şubat" compare equal. One character stays one, so a
// place in the result is the same place in the text.
export function fold(text: string): string {
  return text.toLocaleLowerCase("tr").replace(/[ışğüöç]/g, letter => PLAIN[letter]);
}

// "Aralık", "ara" -> 12; 0 when the word is no month.
export function monthNumber(word: string): number {
  const name = fold(word);
  return name.length < 3 ? 0 : MONTHS.findIndex(month => month.startsWith(name)) + 1;
}

// YYYY-MM-DD, or null for a day that does not exist (31.02).
function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

// A date without a year is its latest occurrence that is not in the future.
export function resolveDate(
  { year, month, day }: { year: string | undefined; month: number; day: number },
  today: string,
): string | null {
  if (year !== undefined)
    return isoDate(Number(year.length === 2 ? `20${year}` : year), month, day);
  const thisYear = Number(today.slice(0, 4));
  // 29.02 can be up to eight years back.
  for (let y = thisYear; y >= thisYear - 8; y--) {
    const date = isoDate(y, month, day);
    if (date && date <= today) return date;
  }
  return null;
}
