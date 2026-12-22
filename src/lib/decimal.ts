// Number fields are plain text inputs with inputMode="decimal": a type="number"
// input drops a comma (the Turkish decimal mark) and reports "" for a half-typed
// value such as "71.", which made a controlled field reset while typing.

// Keeps digits and the first decimal mark; a comma and a dot both count.
export function sanitizeDecimal(text: string): string {
  let seenMark = false;
  let out = "";
  for (const ch of text) {
    if (ch >= "0" && ch <= "9") out += ch;
    else if ((ch === "," || ch === ".") && !seenMark) {
      seenMark = true;
      out += ch;
    }
  }
  return out;
}

// "71,6" and "71.6" → 71.6; empty or a lone mark → NaN.
export function parseDecimal(text: string): number {
  const normalized = text.trim().replace(",", ".");
  if (normalized === "" || normalized === ".") return Number.NaN;
  return Number(normalized);
}
