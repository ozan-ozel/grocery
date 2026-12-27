import { planningMacros, INCOMPATIBLE_TARGETS_MESSAGE } from "@/lib/planningMacros";
import { formatPal, roundPal, sessionFluidMl } from "@/lib/activityEnergy";
import { bmiLabel, type PersonalTargets } from "@/lib/mealPersonalization";
import { cn } from "@/lib/utils";
import { SourceBadgeLink, FLUID_SOURCE_FEATURE } from "@/components/PlanSources";

// Kişisel Plan's "Günlük hedeflerin" card and the lines that explain its numbers.

function roundTo10(kcal: number): number {
  return Math.round(kcal / 10) * 10;
}

// "Günlük yaşam 1,34 + spor 0,18 = 1,51 · Spor: günde yaklaşık 280 kcal";
// with no sport rows only the daily-life PAL.
export function ActivityBreakdownLine({
  breakdown,
}: {
  breakdown: NonNullable<PersonalTargets["activityBreakdown"]>;
}) {
  const hasSport = breakdown.sportPal > 0;
  // The sport part is printed as total minus daily after rounding, so the
  // three numbers always add up (1,34 + 0,18 would print = 1,51) and the
  // daily part does not change when a sport is added.
  const shownSport = roundPal(breakdown.totalPal) - roundPal(breakdown.dailyPal);
  return (
    <p className="rounded-md bg-signal/10 px-2 py-1.5 text-xs text-foreground">
      Günlük yaşam {formatPal(breakdown.dailyPal)}
      {hasSport && (
        <>
          {" "}+ spor {formatPal(shownSport)} ={" "}
          <span className="font-semibold">{formatPal(breakdown.totalPal)}</span>
          {" · "}Spor: günde yaklaşık {roundTo10(breakdown.sportKcal)} kcal
        </>
      )}
    </p>
  );
}

function formatLiters(ml: number): string {
  return (ml / 1000).toFixed(1).replace(".", ",");
}

// DEC-047: on top of the daily Su range, fluid during a session. Only with
// "Sporlarımı gir" sports, using the longest session as the example.
function SportFluidNote({
  minutes,
  showSources,
  highlighted,
  onJumpToSource,
  registerRef,
}: {
  minutes: number;
  showSources: boolean;
  highlighted: boolean;
  onJumpToSource: (feature: string) => void;
  registerRef: (el: HTMLElement | null) => void;
}) {
  const fluid = sessionFluidMl(minutes);
  return (
    <div
      ref={registerRef}
      className={cn(
        "rounded-md border border-border px-2 py-1.5 text-xs text-muted-foreground transition-colors duration-700",
        highlighted && "jump-star bg-signal/10 ring-2 ring-signal/50",
      )}>
      <p className="flex flex-wrap items-center gap-1.5">
        <span>
          <span className="font-medium text-foreground">Spor günlerinde ek sıvı:</span>{" "}
          antrenman sırasında saatte 0,4-0,8 L; {minutes} dk seansında yaklaşık{" "}
          {formatLiters(fluid.min)}-{formatLiters(fluid.max)} L.
        </span>
        {showSources && (
          <SourceBadgeLink
            label="ACSM 2007"
            feature={FLUID_SOURCE_FEATURE}
            onJump={onJumpToSource}
          />
        )}
      </p>
      <p className="mt-1">
        Terleme kişiye, havaya ve tempoya göre çok değişir: en doğrusu antrenman
        öncesi ve sonrası tartılmak. Kaybettiğinden fazlasını içme.
      </p>
    </div>
  );
}

export function TargetSummary({
  targets,
  activity,
  activityBadge,
  showSources,
  highlightedTarget,
  onJumpToSource,
  highlightedReferrer,
  registerRef,
  registerReferrerRef,
}: {
  targets: NonNullable<
    ReturnType<typeof import("@/lib/mealPersonalization").calculateTargets>
  >;
  activity: string;
  activityBadge: { label: string; feature: string };
  showSources: boolean;
  highlightedTarget: string | null;
  onJumpToSource: (feature: string) => void;
  highlightedReferrer: string | null;
  registerRef: (label: string, el: HTMLElement | null) => void;
  registerReferrerRef: (feature: string, el: HTMLElement | null) => void;
}) {
  const cards = [
    ["Günlük enerji", `${targets.targetKcal} kcal`, "hedef"],
    ["Protein", `${targets.proteinG.min}-${targets.proteinG.max} g`, "aralık"],
    ["Yağ", `${targets.fatG.min}-${targets.fatG.max} g`, "aralık"],
    ["Karbonhidrat", `${targets.carbsG.min}-${targets.carbsG.max} g`, "aralık"],
    [
      "Lif",
      targets.fiberG.min === targets.fiberG.max
        ? `${targets.fiberG.max} g`
        : `${targets.fiberG.min}-${targets.fiberG.max} g`,
      "minimum",
    ],
    // MVP-1 PROVISIONAL (DEC-046) — baseline fluid range only, see
    // mealPersonalization.ts. Shown as a range (not a collapsed midpoint)
    // per hydration-mvp.md's own outstanding-work note. Total fluid, not a
    // drinking target: Krause's 30-35 mL/kg estimate counts every source,
    // water from food included (owner decision 2026-10-28).
    [
      "Su",
      `${(targets.waterMl.min / 1000).toFixed(1)}-${(targets.waterMl.max / 1000).toFixed(1)} L`,
      "toplam sıvı, yiyecekler dahil",
    ],
  ];
  return (
    <section className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {planningMacros(targets)
          ? "Yemek Planı, bu aralıklardan kalori hedefinle uyumlu tek bir dağılım kullanır. Aralıkların tüm üst sınırları aynı anda hedeflenmez."
          : INCOMPATIBLE_TARGETS_MESSAGE}
      </p>
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-sm font-semibold">Günlük hedeflerin</h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span>{activity}</span>
              {showSources && (
                <SourceBadgeLink
                  label={activityBadge.label}
                  feature={activityBadge.feature}
                  onJump={onJumpToSource}
                />
              )}
            </span>
            <span className="inline-flex items-center gap-1.5">
              {/* Dropped once sources show — the extra FAO 2004/Endotext badges
                  already push this onto its own line, where a leading
                  separator has nothing to separate from anymore. */}
              {!showSources && <span aria-hidden="true">·</span>}
              <span
                ref={el => registerReferrerRef("BMI ve bel çevresi bağlamı", el)}
                className={cn(
                  "rounded transition-colors duration-700",
                  // No left padding once sources show and the "·" is gone —
                  // this becomes the first thing on its own line, so a left
                  // inset here would just read as a stray gap from the
                  // margin. Kept with the dot otherwise for even spacing.
                  showSources ? "pr-1" : "px-1",
                  highlightedReferrer === "BMI ve bel çevresi bağlamı" &&
                    "jump-star bg-signal/10 ring-2 ring-signal/50",
                )}>
                BMI {targets.bmi} ({bmiLabel(targets.bmi)})
              </span>
              {showSources && (
                <SourceBadgeLink
                  label="Endotext"
                  feature="BMI ve bel çevresi bağlamı"
                  onJump={onJumpToSource}
                />
              )}
            </span>
          </p>
        </div>
        <span className="flex flex-col items-end gap-1">
          <span
            ref={el => {
              registerRef("Koruma", el);
              registerReferrerRef(
                "Bazal metabolizma, koruma ve hedef kalorisi",
                el,
              );
            }}
            className={cn(
              "ledger rounded px-1 text-xs text-muted-foreground transition-colors duration-700",
              (highlightedTarget === "Koruma" ||
                highlightedReferrer ===
                  "Bazal metabolizma, koruma ve hedef kalorisi") &&
                "jump-star bg-signal/10 ring-2 ring-signal/50",
            )}>
            Koruma {targets.maintenanceKcal} kcal
          </span>
          {showSources && (
            <SourceBadgeLink
              label="Endotext"
              feature="Bazal metabolizma, koruma ve hedef kalorisi"
              onJump={onJumpToSource}
            />
          )}
          {targets.activityBreakdown && targets.activityBreakdown.sportKcal > 0 && (
            <span className="ledger px-1 text-xs text-muted-foreground">
              içinde spor ≈ {roundTo10(targets.activityBreakdown.sportKcal)} kcal
            </span>
          )}
        </span>
      </div>
      <div
        ref={el =>
          registerReferrerRef("Protein, yağ, karbonhidrat ve lif aralıkları", el)
        }
        className={cn(
          "grid grid-cols-2 gap-2 rounded-lg transition-colors duration-700 sm:grid-cols-3",
          highlightedReferrer === "Protein, yağ, karbonhidrat ve lif aralıkları" &&
            "jump-star bg-signal/10 ring-2 ring-signal/50",
        )}>
        {cards.map(([label, value, suffix]) => {
          // Most cards cite the AMDR macro-range group (DRI). Two don't:
          // "Günlük enerji" is the BMR+activity+goal formula explained in
          // "Nasıl hesaplanıyor" 's "Bazal metabolizma, koruma ve hedef
          // kalorisi" block (same citation as "Koruma" right above this
          // grid — Endotext, not DRI, and no separate referrer anchor
          // needed since Koruma's is right there), and "Su" cites Krause's
          // 30-35 mL/kg baseline-fluid estimate, with its own dedicated
          // citation group.
          const citation =
            label === "Günlük enerji"
              ? {
                  feature: "Bazal metabolizma, koruma ve hedef kalorisi",
                  badge: "Endotext",
                }
              : label === "Su"
                ? { feature: "Su ihtiyacı (temel sıvı)", badge: "Krause" }
                : {
                    feature: "Protein, yağ, karbonhidrat ve lif aralıkları",
                    badge: "DRI",
                  };
          const isWater = label === "Su";
          return (
            <div
              key={label}
              ref={el => {
                registerRef(label, el);
                if (isWater) registerReferrerRef(citation.feature, el);
              }}
              className={cn(
                "rounded-lg border p-3 transition-colors duration-700",
                highlightedTarget === label ||
                  (isWater && highlightedReferrer === citation.feature)
                  ? "jump-star border-signal/70 bg-signal/10 ring-2 ring-signal/50"
                  : "border-border",
              )}>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                {label}{" "}
                {showSources && (
                  <SourceBadgeLink
                    label={citation.badge}
                    feature={citation.feature}
                    onJump={onJumpToSource}
                  />
                )}
              </p>
              <p className="ledger mt-1 text-lg font-semibold">{value}</p>
              <p className="text-[0.68rem] uppercase tracking-widest text-muted-foreground">
                {suffix}
              </p>
            </div>
          );
        })}
      </div>
      {targets.activityBreakdown &&
        targets.activityBreakdown.longestSessionMin > 0 && (
          <SportFluidNote
            minutes={targets.activityBreakdown.longestSessionMin}
            showSources={showSources}
            highlighted={highlightedReferrer === FLUID_SOURCE_FEATURE}
            onJumpToSource={onJumpToSource}
            registerRef={el => registerReferrerRef(FLUID_SOURCE_FEATURE, el)}
          />
        )}
      {targets.warnings.map(warning => (
        <p key={warning} className="text-xs text-signal">
          {warning}
        </p>
      ))}
      <p className="text-xs text-muted-foreground">
        Hedefler tahminidir; düzenli ağırlık ve besin kaydıyla zaman içinde
        kişiselleştirilmelidir.
      </p>
    </section>
  );
}
