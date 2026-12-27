import { SeriesChart, formatDay, formatMeasure } from "@/components/SeriesChart";
import type { WeightEntry } from "@/lib/weightLog";

export { formatDay, formatMeasure };

type Props = {
  entries: WeightEntry[];
  measure: "weight" | "waist";
  height: number;
  // No labels: the small chart on the Kilo takibi card.
  compact?: boolean;
};

// The weight log's chart: one measure of its entries on a SeriesChart.
export function WeightChart({ entries, measure, height, compact }: Props) {
  const unit = measure === "weight" ? "kg" : "cm";
  return (
    <SeriesChart
      data={entries.flatMap(entry => {
        const value = measure === "weight" ? entry.weightKg : entry.waistCm;
        return value === null ? [] : [{ id: entry.id, date: entry.measuredOn, value }];
      })}
      label={measure === "weight" ? "Kilo grafiği" : "Bel grafiği"}
      height={height}
      formatTick={formatMeasure}
      formatValue={value => `${formatMeasure(value)} ${unit}`}
      compact={compact}
    />
  );
}
