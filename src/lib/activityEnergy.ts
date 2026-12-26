// "Sporlarımı gir" — the detailed activity path (docs/superpowers/specs/
// 2026-12-26-sport-activity-energy-design.md, DEC-019 / DEC-092). Option 1
// (the five-level dropdown in mealPersonalization.ts) is untouched; this file
// builds the PAL the way Krause 16e builds it:
//
//   PAL = 1.1 + ΔPAL_daily + ΔPAL_sport          (Krause 16e p. 24)
//
// 1.1 = basal energy plus 10% thermic effect of food. Krause's increments
// belong to the IOM EER method; the app multiplies the result by its
// Mifflin-St Jeor BMR, a documented approximation (see "Nasıl hesaplanıyor?").
// Every number below names its Krause page; the hour budgets and the 0.057
// conversion are our derivations and the UI says so.

export type DailyLife = "seated" | "mixed" | "on_feet";
export type Sport = "walk" | "bike" | "swim" | "run";
export type SportTempo = "light" | "moderate" | "vigorous";
export type SportEntry = {
  sport: Sport;
  tempo: SportTempo;
  sessionsPerWeek: number;
  minutes: number;
};
export type ActivityDetail = { daily: DailyLife; sports: SportEntry[] };

export const BASE_PAL = 1.1;

// Daily life without sport. Per-hour increments from Krause 16e Table 2.4
// (p. 25): light activity while sitting 0.03, household tasks (moderate) 0.14,
// walking 2 mph 0.09; sleep, lying, riding in a car, quiet sitting 0. The hour
// budgets are our assumption (Krause has no ready-made daily profiles), and
// "on-feet moderate effort" reuses the household-tasks row (no occupation rows
// in Krause). Bands: Krause Table 2.3 (p. 24).
export const DAILY_LIFE_OPTIONS: {
  value: DailyLife;
  label: string;
  deltaPal: number;
  assumedDay: string;
}[] = [
  {
    // 4×0.03 + 0.5×0.14 + 0.5×0.09 = 0.235 -> 1.335 (sedentary 1.0-1.39)
    value: "seated",
    label: "Çoğunlukla oturarak",
    deltaPal: 0.235,
    assumedDay:
      "Varsayım: günde ~4 saat masa/ekran işi, ~30 dk ev işi, ~30 dk yavaş yürüme; gerisi oturma, araç ve uyku.",
  },
  {
    // 4×0.03 + 1×0.14 + 1×0.09 = 0.35 -> 1.45 (low active 1.4-1.59); Krause's
    // own worked example (p. 24) has a daily-living share of 0.37.
    value: "mixed",
    label: "Karışık gün",
    deltaPal: 0.35,
    assumedDay:
      "Varsayım: günde ~4 saat masa/ekran işi, ~1 saat ev işi, ~1 saat yavaş yürüme.",
  },
  {
    // 2×0.03 + 3×0.14 + 1×0.09 = 0.57 -> 1.67 (active 1.6-1.89)
    value: "on_feet",
    label: "Gün boyu ayakta / bedensel iş",
    deltaPal: 0.57,
    assumedDay:
      "Varsayım: günde ~2 saat oturarak iş, ~3 saat ayakta orta efor (ev işi düzeyi), ~1 saat yürüme.",
  },
];

// ΔPAL per hour of sport. Source rule: Krause 16e Appendix 10 (pp. 1064-1066,
// kcal/h by body weight) first, converted with MET = kcal/h ÷ 68 kg (150 lb
// column) and ΔPAL/h = 0.057 × (MET − 1) — a factor fitted to Table 2.4's
// nine leisure rows (max error 0.004), not a formula printed in the book.
// Bike "light" (leisurely, under 16 km/h) comes from Table 2.4 directly,
// since Appendix 10's bike rows start at 16 km/h. Known in-book
// inconsistency: 4 mph walking is 4.5 MET in Table 2.4 but 5.3 MET in
// Appendix 10; each sport uses one source for all its tempos.
export const SPORT_OPTIONS: {
  value: Sport;
  label: string;
  tempos: Record<SportTempo, { deltaPalPerHour: number; pace: string }>;
}[] = [
  {
    value: "walk",
    label: "Yürüyüş",
    tempos: {
      light: { deltaPalPerHour: 0.14, pace: "4,8 km/sa" }, // 236 kcal/h
      moderate: { deltaPalPerHour: 0.17, pace: "5,6 km/sa" }, // 272 kcal/h
      vigorous: { deltaPalPerHour: 0.24, pace: "6,4 km/sa" }, // 358 kcal/h
    },
  },
  {
    value: "bike",
    label: "Bisiklet",
    tempos: {
      light: { deltaPalPerHour: 0.14, pace: "16 km/sa altı, gezinti" }, // Table 2.4
      moderate: { deltaPalPerHour: 0.3, pace: "16-19 km/sa" }, // 430 kcal/h
      vigorous: { deltaPalPerHour: 0.42, pace: "19-22 km/sa" }, // 573 kcal/h
    },
  },
  {
    value: "swim",
    label: "Yüzme",
    tempos: {
      light: { deltaPalPerHour: 0.3, pace: "göl/deniz, genel" }, // 430 kcal/h
      moderate: { deltaPalPerHour: 0.36, pace: "serbest stil, yavaş/orta" }, // 501 kcal/h
      vigorous: { deltaPalPerHour: 0.55, pace: "serbest stil, hızlı" }, // 716 kcal/h
    },
  },
  {
    value: "run",
    label: "Koşu",
    tempos: {
      light: { deltaPalPerHour: 0.42, pace: "8 km/sa" }, // 573 kcal/h
      moderate: { deltaPalPerHour: 0.55, pace: "9,7 km/sa" }, // 716 kcal/h
      vigorous: { deltaPalPerHour: 0.7, pace: "12 km/sa" }, // 895 kcal/h
    },
  },
];

export const TEMPO_LABELS: Record<SportTempo, string> = {
  light: "Hafif",
  moderate: "Orta",
  vigorous: "Yoğun",
};

export const SPORT_LIMITS = {
  sessionsPerWeek: [1, 14],
  minutes: [10, 300],
  maxRows: 8,
} as const;

// Top of Krause's very-active band (Table 2.3, p. 24): a warning, not a block.
export const PAL_WARN_ABOVE = 2.5;

export function computeDetailedPal(detail: ActivityDetail): {
  dailyPal: number;
  sportPal: number;
  totalPal: number;
} {
  const daily =
    DAILY_LIFE_OPTIONS.find(option => option.value === detail.daily) ??
    DAILY_LIFE_OPTIONS[0];
  const dailyPal = BASE_PAL + daily.deltaPal;
  let weeklyDelta = 0;
  for (const entry of detail.sports) {
    const sport = SPORT_OPTIONS.find(option => option.value === entry.sport);
    if (!sport) continue;
    weeklyDelta +=
      sport.tempos[entry.tempo].deltaPalPerHour *
      entry.sessionsPerWeek *
      (entry.minutes / 60);
  }
  const sportPal = weeklyDelta / 7;
  return { dailyPal, sportPal, totalPal: dailyPal + sportPal };
}

function inIntRange(value: unknown, [min, max]: readonly [number, number]) {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

export function isValidActivityDetail(value: unknown): value is ActivityDetail {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if (!DAILY_LIFE_OPTIONS.some(option => option.value === v.daily)) return false;
  if (!Array.isArray(v.sports) || v.sports.length > SPORT_LIMITS.maxRows)
    return false;
  return v.sports.every(raw => {
    if (!raw || typeof raw !== "object") return false;
    const e = raw as Record<string, unknown>;
    return (
      SPORT_OPTIONS.some(option => option.value === e.sport) &&
      (e.tempo === "light" || e.tempo === "moderate" || e.tempo === "vigorous") &&
      inIntRange(e.sessionsPerWeek, SPORT_LIMITS.sessionsPerWeek) &&
      inIntRange(e.minutes, SPORT_LIMITS.minutes)
    );
  });
}

// Two places, half up. toFixed alone rounds the binary value, so 1.1 + 0.235
// (stored as 1.33499...) would print as "1,33".
export function roundPal(pal: number): number {
  return Math.round(Number((pal * 100).toPrecision(12))) / 100;
}

// Turkish decimal comma, two places ("1,34").
export function formatPal(pal: number): string {
  return roundPal(pal).toFixed(2).replace(".", ",");
}

// Fluid during exercise (DEC-047): ACSM 2007 (Sawka et al.) suggests starting
// at 0.4-0.8 L per hour and tailoring it by pre/post-session weighing; SN4
// ch. 9 repeats that advice. Scaled by one session's length.
export const SPORT_FLUID_ML_PER_HOUR = { min: 400, max: 800 } as const;

export function sessionFluidMl(minutes: number): { min: number; max: number } {
  const hours = minutes / 60;
  return {
    min: Math.round((SPORT_FLUID_ML_PER_HOUR.min * hours) / 50) * 50,
    max: Math.round((SPORT_FLUID_ML_PER_HOUR.max * hours) / 50) * 50,
  };
}
