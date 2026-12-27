import { useEffect, useRef, useState } from "react";
import { chartPoints, type SeriesPoint } from "@/lib/weightLog";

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
  data: SeriesPoint[];
  // What the chart shows, for screen readers.
  label: string;
  height: number;
  // A gridline's value, and the latest value beside its point (with its unit).
  formatTick: (value: number) => string;
  formatValue: (value: number) => string;
  // Gridline distances to pick from, smallest first.
  steps?: readonly number[];
  // No labels: the small chart on the Kilo takibi card.
  compact?: boolean;
};

// Room for the value labels (left) and the date labels (bottom) in the full chart.
const LABEL_WIDTH = 44;
const DATE_HEIGHT = 18;
// The width two date labels need side by side.
const DATE_LABELS_WIDTH = 80;
// Dots on every point only while they stay apart; past this the line alone
// reads better and only the latest point is marked.
const MAX_DOTS = 24;

let gradientSeq = 0;

const DEFAULT_STEPS = [0.5, 1, 2, 5, 10, 20, 50];

// Gridline values for the full chart: a round step that gives two to four
// lines inside [min, max].
function ticks(min: number, max: number, steps: readonly number[]): number[] {
  const span = max - min;
  if (!(span > 0)) return [];
  const step = steps.find(candidate => span / candidate <= 4) ?? span / 3;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) {
    out.push(Number(v.toFixed(2)));
  }
  return out.length >= 2 ? out : [Number(((min + max) / 2).toFixed(2))];
}

// A hand-drawn line chart like MacroSummaryCard's rings and NutritionRadarChart:
// the raw points joined by a line over a fading area, x by calendar date (a gap
// in the log shows as a gap). The full chart adds round-value gridlines, the
// first and last dates, and the latest value beside its point. The SVG is drawn
// at the measured pixel width so the dots stay round.
export function SeriesChart({
  data,
  label,
  height,
  formatTick,
  formatValue,
  steps = DEFAULT_STEPS,
  compact = false,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const gradientId = useRef(`series-area-${++gradientSeq}`).current;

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
  // The full chart keeps room above the top point for the latest-value label.
  const top = compact ? 0 : 14;
  const areaWidth = Math.max(0, width - left);
  const areaHeight = Math.max(0, height - bottom - top);
  const pad = compact ? 4 : 8;
  const { points, min, max } = chartPoints(data, {
    width: areaWidth,
    height: areaHeight,
    pad,
  });

  const yOf = (value: number) =>
    pad + ((max - value) / (max - min)) * (areaHeight - 2 * pad);
  const lastPoint = points[points.length - 1];
  const firstPoint = points[0];
  // Too narrow for both dates: only the latest one shows.
  const bothDates =
    points.length > 1 && lastPoint.x - firstPoint.x >= DATE_LABELS_WIDTH;
  const line = points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const area =
    points.length > 1
      ? `M${firstPoint.x.toFixed(1)},${areaHeight} L${line.replaceAll(" ", " L")} L${lastPoint.x.toFixed(1)},${areaHeight} Z`
      : "";
  const showDots = !compact && points.length <= MAX_DOTS;
  // The latest-value label sits above its point, kept inside the chart.
  const lastLabel = lastPoint ? formatValue(lastPoint.item.value) : "";
  const lastAnchor =
    !lastPoint ? "middle" : lastPoint.x > areaWidth - 28 ? "end" : lastPoint.x < 28 ? "start" : "middle";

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
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--color-signal)" stopOpacity={compact ? 0.22 : 0.18} />
              <stop offset="100%" stopColor="var(--color-signal)" stopOpacity={0} />
            </linearGradient>
          </defs>
          {!compact && (
            <g className="fill-muted-foreground text-[10px]">
              {ticks(min, max, steps).map(value => (
                <g key={value}>
                  <line
                    x1={left}
                    x2={width}
                    y1={top + yOf(value)}
                    y2={top + yOf(value)}
                    className="stroke-border"
                    strokeWidth={1}
                    strokeDasharray="3 4"
                  />
                  <text x={left - 8} y={top + yOf(value)} textAnchor="end" dominantBaseline="middle">
                    {formatTick(value)}
                  </text>
                </g>
              ))}
              {(points.length === 1 || bothDates) && (
                <text
                  x={left + firstPoint.x}
                  y={height - 3}
                  textAnchor={points.length > 1 ? "start" : "middle"}>
                  {formatDay(firstPoint.item.date)}
                </text>
              )}
              {points.length > 1 && (
                <text x={left + lastPoint.x} y={height - 3} textAnchor="end">
                  {formatDay(lastPoint.item.date)}
                </text>
              )}
            </g>
          )}
          <g transform={`translate(${left} ${top})`} className="text-signal">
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
            {area && <path d={area} fill={`url(#${gradientId})`} />}
            {points.length > 1 && (
              <polyline
                points={line}
                fill="none"
                stroke="currentColor"
                strokeWidth={compact ? 1.75 : 2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {showDots &&
              points.slice(0, -1).map(p => (
                <circle
                  key={p.item.id}
                  cx={p.x}
                  cy={p.y}
                  r={2.5}
                  className="fill-card"
                  stroke="currentColor"
                  strokeWidth={1.5}
                />
              ))}
            {/* The latest measurement: a soft halo around a solid dot. */}
            <circle cx={lastPoint.x} cy={lastPoint.y} r={compact ? 5 : 7} fill="currentColor" opacity={0.18} />
            <circle
              cx={lastPoint.x}
              cy={lastPoint.y}
              r={compact ? 2.75 : 3.5}
              fill="currentColor"
              className="stroke-card"
              strokeWidth={1.5}
            />
            {!compact && (
              <text
                x={lastPoint.x}
                y={lastPoint.y - 11}
                textAnchor={lastAnchor}
                className="fill-foreground text-[11px] font-semibold">
                {lastLabel}
              </text>
            )}
          </g>
        </svg>
      )}
    </div>
  );
}
