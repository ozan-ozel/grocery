import { useEffect, useRef, useState } from "react";
import { chartPoints, type WeightEntry } from "@/lib/weightLog";

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

// "2026-12-24" -> "24 Ara"; another year than this one gets it appended ("24 Ara 2025").
export function formatDay(measuredOn: string, today?: string): string {
  const [year, month, day] = measuredOn.split("-");
  const base = `${Number(day)} ${MONTHS[Number(month) - 1]}`;
  return today && today.slice(0, 4) !== year ? `${base} ${year}` : base;
}

// 82.4 -> "82,4" (Turkish decimal comma, at most two decimals).
export function formatMeasure(value: number): string {
  return value.toLocaleString("tr-TR", { maximumFractionDigits: 2, useGrouping: false });
}

type Props = {
  entries: WeightEntry[];
  measure: "weight" | "waist";
  height: number;
  // No labels: the small chart on the Kilo takibi card.
  compact?: boolean;
};

// Room for the value labels (left) and the date labels (bottom) in the full chart.
const LABEL_WIDTH = 40;
const DATE_HEIGHT = 16;
// The least gap kept between the two value labels' centres (a 10px line plus
// a little air), and the width two date labels need side by side.
const VALUE_LABEL_GAP = 12;
const DATE_LABELS_WIDTH = 80;

// A hand-drawn line chart like MacroSummaryCard's rings and NutritionRadarChart:
// the raw points joined by a line, x by calendar date (a gap in the log shows as
// a gap). The SVG is drawn at the measured pixel width so the dots stay round.
export function WeightChart({ entries, measure, height, compact = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const left = compact ? 0 : LABEL_WIDTH;
  const bottom = compact ? 0 : DATE_HEIGHT;
  const areaWidth = Math.max(0, width - left);
  const areaHeight = Math.max(0, height - bottom);
  const pad = compact ? 4 : 6;
  const { points, min, max } = chartPoints(entries, measure, {
    width: areaWidth,
    height: areaHeight,
    pad,
  });

  // chartPoints pads min/max for the scale; the labels show the real values.
  const values = points.map(point =>
    measure === "weight" ? point.entry.weightKg : (point.entry.waistCm as number),
  );
  const lowest = values.length ? Math.min(...values) : 0;
  const highest = values.length ? Math.max(...values) : 0;
  const yOf = (value: number) =>
    pad + ((max - value) / (max - min)) * (areaHeight - 2 * pad);
  // Close values would print one label over the other; they are pushed apart
  // around their midpoint instead (still level with their points as near as
  // that allows).
  let highY = yOf(highest);
  let lowY = yOf(lowest);
  if (lowY - highY < VALUE_LABEL_GAP) {
    const middle = (highY + lowY) / 2;
    highY = middle - VALUE_LABEL_GAP / 2;
    lowY = middle + VALUE_LABEL_GAP / 2;
  }
  // Too narrow for both dates: only the latest one shows.
  const lastPoint = points[points.length - 1];
  const bothDates =
    points.length > 1 && lastPoint.x - points[0].x >= DATE_LABELS_WIDTH;
  const unit = measure === "weight" ? "kg" : "cm";
  const label = measure === "weight" ? "Kilo grafiği" : "Bel grafiği";

  return (
    <div ref={ref} className="w-full" style={{ height }}>
      {width > 0 && points.length > 0 && (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={label}
          className="block overflow-visible">
          {!compact && (
            <g className="fill-muted-foreground text-[10px]">
              <text x={0} y={highY} dominantBaseline="middle">
                {`${formatMeasure(highest)} ${unit}`}
              </text>
              {lowest !== highest && (
                <text x={0} y={lowY} dominantBaseline="middle">
                  {`${formatMeasure(lowest)} ${unit}`}
                </text>
              )}
              {(points.length === 1 || bothDates) && (
                <text x={left + points[0].x} y={height - 2} textAnchor={points.length > 1 ? "start" : "middle"}>
                  {formatDay(points[0].entry.measuredOn)}
                </text>
              )}
              {points.length > 1 && (
                <text x={left + lastPoint.x} y={height - 2} textAnchor="end">
                  {formatDay(lastPoint.entry.measuredOn)}
                </text>
              )}
            </g>
          )}
          <g transform={`translate(${left} 0)`} className="text-signal">
            {!compact && (
              <line
                x1={0}
                x2={areaWidth}
                y1={areaHeight}
                y2={areaHeight}
                className="stroke-border"
                strokeWidth={1}
              />
            )}
            {points.length > 1 && (
              <polyline
                points={points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}
                fill="none"
                stroke="currentColor"
                strokeWidth={compact ? 1.5 : 2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {points.map(p => (
              <circle
                key={p.entry.id}
                cx={p.x}
                cy={p.y}
                r={compact ? 2 : 3}
                fill="currentColor"
              />
            ))}
          </g>
        </svg>
      )}
    </div>
  );
}
