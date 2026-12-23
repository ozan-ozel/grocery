import { AlertTriangle, Check } from "lucide-react";
import type { MacroTotals } from "@/lib/mealNutrition";

type Props = {
  // Marked eaten ("Yedim") — drives the ring and the status color.
  consumed: MacroTotals;
  // On the day's plan but not marked eaten yet; shown beside the eaten figure.
  planned: MacroTotals;
  target: MacroTotals;
  // True when `target` comes from the example DEFAULT_PROFILE rather than the
  // user's own saved profile — the numbers must not read as personal advice.
  isEstimated?: boolean;
  // Opens Kişisel Plan; shown as a call to action only while isEstimated.
  onPersonalize?: () => void;
};

// Ring fill matches each tile's existing (hardcoded, pre-token-system)
// border color rather than the app's single --color-signal accent, since
// these five tiles already establish per-metric color identity on screen —
// a single-accent ring would visibly mismatch its own tile's border.
type Metric = {
  label: string;
  key: keyof MacroTotals;
  borderColor: string;
  ringColor: string;
};

// Status tiers once a macro reaches its daily target, keyed off
// consumed/target ratio. Thresholds are a judgment call (not a nutrition
// guideline), chosen to read as: right at goal, a little over, notably
// over, way over. Colors before red reuse the Karşılaştır (compare) tab's
// existing amber-600 "higher value" tint instead of inventing a new one.
const OVER_MILD_RATIO = 1.1;
const OVER_WARNING_RATIO = 1.25;
const OVER_SEVERE_RATIO = 1.5;
const STATUS_GREEN = "#22c55e";
const STATUS_YELLOW = "#eab308";
const STATUS_AMBER = "#d97706";

function getMacroStatus(ratio: number) {
  if (ratio < 1) return null;
  if (ratio < OVER_MILD_RATIO)
    return { icon: Check, color: STATUS_GREEN, textClassName: "", frame: true };
  if (ratio < OVER_WARNING_RATIO)
    return { icon: AlertTriangle, color: STATUS_YELLOW, textClassName: "text-[#eab308]", frame: false };
  if (ratio < OVER_SEVERE_RATIO)
    return { icon: AlertTriangle, color: STATUS_AMBER, textClassName: "text-[#d97706]", frame: false };
  return {
    icon: AlertTriangle,
    color: "var(--color-destructive)",
    textClassName: "text-destructive",
    frame: false,
  };
}

export function MacroSummaryCard({ consumed, planned, target, isEstimated, onPersonalize }: Props) {
  const topMetrics: Metric[] = [
    { label: "Kalori", key: "kcal", borderColor: "border-l-blue-500", ringColor: "#3b82f6" },
    { label: "Protein", key: "proteinG", borderColor: "border-l-red-500", ringColor: "#ef4444" },
  ];
  const bottomMetrics: Metric[] = [
    { label: "Karbonhidrat", key: "carbsG", borderColor: "border-l-green-500", ringColor: "#22c55e" },
    { label: "Yağ", key: "fatG", borderColor: "border-l-yellow-500", ringColor: "#eab308" },
    { label: "Lif", key: "fiberG", borderColor: "border-l-purple-500", ringColor: "#a855f7" },
  ];

  function renderTile({ label, key, borderColor, ringColor }: Metric) {
    const totalValue = Math.round(target[key]);
    const consumedValue = Math.round(consumed[key]);
    const plannedValue = Math.round(planned[key]);
    // Ring fills as the day's log approaches (and can exceed) the target;
    // target 0 (no profile yet) reads as 0% rather than NaN.
    const ratio = target[key] > 0 ? consumed[key] / target[key] : 0;
    const percent = Math.max(0, Math.min(1, ratio));
    const status = getMacroStatus(ratio);
    return (
      <div key={label} className={`rounded-lg border-l-4 bg-background p-2.5 ${borderColor}`}>
        <p className="text-[0.7rem] font-medium text-muted-foreground">{label}</p>
        <div className="mt-1.5 flex items-center gap-2">
          <MacroRing percent={percent} color={ringColor} status={status} />
          <div>
            <p className="ledger text-lg font-bold leading-none text-foreground">
              <span key={totalValue} className="flip-number">
                {totalValue}
              </span>
            </p>
            <p
              className={`ledger mt-1 text-xs font-light ${status?.textClassName || "text-muted-foreground"}`}>
              +
              <span key={consumedValue} className="flip-number">
                {consumedValue}
              </span>
            </p>
          </div>
        </div>
        {/* Its own full-width line, always present (blank at 0), so a long
            "N plan" never wraps beside the ring and every tile in a row keeps
            the same height. */}
        <p
          className="ledger mt-1.5 truncate whitespace-nowrap text-left text-[0.7rem] leading-tight text-muted-foreground"
          aria-hidden={plannedValue > 0 ? undefined : true}>
          {plannedValue > 0 ? `${plannedValue} plan` : "\u00a0"}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card p-3">
      {/* Under each target: "+N" eaten (the ring and color follow it); the
          tile's last line is "N plan", what is on the day's plan but not
          marked eaten yet. */}
      <h2 className="mb-2 text-xs font-semibold text-muted-foreground">
        GÜNÜN MAKROLARI
        {isEstimated && (
          <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-[0.65rem] uppercase tracking-wide text-muted-foreground">
            Örnek hedef
          </span>
        )}
      </h2>
      {isEstimated && (
        <p className="mb-2 text-xs text-muted-foreground">
          Bu hedefler örnek bir profile göre hesaplandı, sana özel değil.
          {onPersonalize && (
            <>
              {" "}
              <button
                type="button"
                onClick={onPersonalize}
                className="font-medium text-foreground underline underline-offset-2">
                Hedeflerini kişiselleştir
              </button>
            </>
          )}
        </p>
      )}
      <p className="mb-2 text-[0.7rem] text-muted-foreground">
        +yenen, altında plandaki (öğünde "Yedim" ile işaretle)
      </p>
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">{topMetrics.map(renderTile)}</div>
        <div className="grid grid-cols-3 gap-2">{bottomMetrics.map(renderTile)}</div>
      </div>
    </div>
  );
}

// A single-series meter (dataviz skill: "a single ratio against a limit" ->
// meter, same-ramp track). Track is a lighter step of the same color via
// color-mix, matching the color-mix(var(--color-signal), ...) idiom already
// used throughout index.css, rather than a flat gray unrelated to the fill.
type MacroStatus = {
  icon: typeof Check;
  color: string;
  textClassName: string;
  // Green's on-target Check keeps the circular card-colored badge (reads as
  // a "done" seal); yellow/amber/red AlertTriangle warnings render bare —
  // a badge frame around a warning triangle read as a checkmark-style seal,
  // which is the wrong signal for "over target."
  frame: boolean;
};

function MacroRing({
  percent,
  color,
  status,
}: {
  percent: number;
  color: string;
  status: MacroStatus | null;
}) {
  const size = 40;
  const stroke = 4;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - percent);
  const StatusIcon = status?.icon;
  // Stable per-color id (colors are fixed per metric, never generated), so
  // a <linearGradient> can be referenced without React's useId — simpler
  // than threading an id prop through for something this static.
  const gradientId = `macro-ring-${color.replace("#", "")}`;
  return (
    // A soft color-tinted glow instead of a hard outer border — the ring
    // itself (gradient arc + faint track) already reads as a bounded shape,
    // so a second drawn edge on top of it just added visual noise. The arc
    // uses a two-stop gradient of the same hue (a lighter tint into the
    // true color) for a bit of sheen instead of a single flat fill.
    <div
      className="relative flex shrink-0 items-center justify-center rounded-full"
      style={{
        boxShadow: `0 1px 6px -2px color-mix(in oklab, ${color} 45%, transparent)`,
      }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
        className="-rotate-90">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={`color-mix(in oklab, ${color} 55%, white)`} />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`color-mix(in oklab, ${color} 16%, transparent)`}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-300 ease-out"
        />
      </svg>
      {StatusIcon &&
        (status.frame ? (
          <span
            className="absolute flex size-[18px] items-center justify-center rounded-full bg-card shadow-sm"
            style={{ boxShadow: `0 0 0 1px color-mix(in oklab, ${status.color} 30%, transparent)` }}>
            <StatusIcon
              aria-hidden="true"
              className="size-3"
              style={{ color: status.color }}
              strokeWidth={3}
            />
          </span>
        ) : (
          <span className="absolute flex size-[18px] items-center justify-center rounded-full">
            <StatusIcon
              aria-hidden="true"
              className="size-3.5"
              style={{ color: status.color }}
              strokeWidth={1.75}
            />
          </span>
        ))}
    </div>
  );
}
