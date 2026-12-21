// Turns what someone typed or dictated into the "Ürün ekle" field into items.
// Dictation is why this is lenient: a phone keyboard may write the spoken
// separator as "artı" or "+", and a spoken amount as "2" or "iki".

export type ParsedEntry = { name: string; qty: string };

const NUMBER_WORDS: Record<string, number> = {
  bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9,
  on: 10, yirmi: 20, otuz: 30, kırk: 40, elli: 50, altmış: 60, yetmiş: 70,
  seksen: 80, doksan: 90, yüz: 100,
};

const UNITS = new Set([
  "kg", "kilo", "kilogram", "g", "gr", "gram", "l", "lt", "litre", "ml", "cl",
  "adet", "tane", "paket", "pkt", "pk", "kutu", "şişe", "kavanoz", "teneke",
  "poşet", "koli", "demet", "bağ", "dilim", "düzine",
]);

const lower = (s: string) => s.toLocaleLowerCase("tr-TR");

export function titleCase(s: string) {
  return s.charAt(0).toLocaleUpperCase("tr-TR") + s.slice(1);
}

type Amount = { text: string; length: number; spoken: boolean; fraction: boolean };

// Reads an amount starting at words[start]: "2", "1,5", "iki", "iki yüz elli",
// "bir buçuk", "yarım". Returns null if there is none there.
function readAmount(words: string[], start: number): Amount | null {
  const first = lower(words[start] ?? "");
  if (/^\d+([.,]\d+)?$/.test(first)) {
    const half = /^\d+$/.test(first) && lower(words[start + 1] ?? "") === "buçuk";
    return { text: half ? `${first},5` : first, length: half ? 2 : 1, spoken: false, fraction: false };
  }
  if (first === "yarım" || first === "çeyrek") {
    return { text: first, length: 1, spoken: true, fraction: true };
  }
  let total = 0;
  let length = 0;
  let previous = Infinity;
  for (let n; (n = NUMBER_WORDS[lower(words[start + length] ?? "")]) !== undefined; length++) {
    // "iki yüz" multiplies; otherwise each word must be smaller than the last
    // ("yirmi beş"), so "iki üç" isn't read as one number.
    if (n === 100 && length === 1 && total > 1 && total < 10) total *= 100;
    else if (n < previous && (previous === Infinity || previous >= 10)) total += n;
    else break;
    previous = n;
  }
  if (length === 0) return null;
  const half = lower(words[start + length] ?? "") === "buçuk";
  return {
    text: half ? `${total},5` : String(total),
    length: length + (half ? 1 : 0),
    spoken: true,
    fraction: false,
  };
}

const isUnit = (word: string | undefined) => word !== undefined && UNITS.has(lower(word));

/**
 * Splits one item into a name and a quantity so people can write or speak
 * naturally: "2 süt", "domates 500g", "yarım kilo kıyma", "süt iki litre".
 */
export function parseEntry(raw: string): ParsedEntry {
  const text = raw.trim().replace(/\s+/g, " ");
  if (!text) return { name: "", qty: "" };
  const words = text.split(" ");
  const last = words.length - 1;
  const result = (nameWords: string[], qty: string) => ({ name: titleCase(nameWords.join(" ")), qty });
  // "500g" / "2kg": number and unit written together, any short unit.
  const joined = /^\d+([.,]\d+)?[a-zçğıöşü]{1,4}$/i;

  if (last > 0) {
    if (joined.test(words[last])) return result(words.slice(0, last), words[last]);
    if (joined.test(words[0])) return result(words.slice(1), words[0]);
  }

  // Trailing amount. A spoken number counts only with a unit after it.
  for (let start = 1; start <= last; start++) {
    const amount = readAmount(words, start);
    if (!amount) continue;
    const end = start + amount.length;
    if (end === last && isUnit(words[last])) {
      return result(words.slice(0, start), `${amount.text} ${words[last]}`);
    }
    if (end === last + 1 && !amount.spoken) return result(words.slice(0, start), amount.text);
  }

  const amount = readAmount(words, 0);
  if (amount) {
    const rest = words.slice(amount.length);
    if (rest.length > 1 && isUnit(rest[0])) return result(rest.slice(1), `${amount.text} ${rest[0]}`);
    // Without a unit, "yarım yağlı süt" and "yüz havlusu" are product names,
    // not amounts; only plain counts up to ten are read as one.
    const isCount = !amount.spoken || (!amount.fraction && parseFloat(amount.text) <= 10);
    if (rest.length > 0 && isCount) return result(rest, amount.text);
  }

  return { name: titleCase(text), qty: "" };
}

/**
 * Splits a line into items at "+", "artı", a comma, "virgül", ";" or a new
 * line. A comma between two digits is a decimal ("1,5 kg") and never splits.
 * The same name twice in one line is kept once.
 */
export function parseEntries(raw: string): ParsedEntry[] {
  const seen = new Set<string>();
  return raw
    .replace(/(\d),(?=\d)/g, "$1\u0000")
    .replace(/(^|[\s,;+])(?:art[ıiIİ]|virgül)(?=[\s,;+]|$)/gi, "$1+")
    .split(/[+,;\n]/)
    .map((part) => parseEntry(part.replace(/\u0000/g, ",")))
    .filter(({ name }) => {
      const key = lower(name);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
