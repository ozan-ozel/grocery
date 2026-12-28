export function Cell({ value }: { value: number | undefined }) {
  return (
    <td className="ledger px-1 py-2 text-right tabular-nums">
      {typeof value === "number" ? format(value) : "-"}
    </td>
  );
}

// Salt is small per 100 g, so it keeps two decimals below 1 g: 0.03 must not
// read as 0.0.
export function formatSalt(n: number) {
  return n > 0 && n < 1 ? n.toFixed(2) : format(n);
}

export const SUGAR_SALT_NOTE =
  "Şeker toplam şekerdir: meyve ve sütteki doğal şeker de içinde. Tuz markaya göre değişebilir.";

export function format(n: number) {
  return n >= 100 ? Math.round(n).toString() : n.toFixed(1);
}
