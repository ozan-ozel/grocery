import { ChevronRight } from "lucide-react";
import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { SmoothPillTabs } from "@/components/ui/smooth-pill";
import { Field, NumberInput, Select } from "@/components/PersonalPlanFields";
import { ActivityDetailFields } from "@/components/ActivityDetailFields";
import { computeDetailedPal, type ActivityDetail } from "@/lib/activityEnergy";
import {
  ACTIVITY_OPTIONS,
  ACTIVITY_DESCRIPTIONS,
  ACTIVITY_INFO_INTRO,
  type PersonalGoal,
  nearestActivityLevel,
  type PersonalTargets,
  type PersonalProfile,
  type PlanBody,
} from "@/lib/mealPersonalization";
import { ScopeCheck } from "@/components/ScopeCheck";
import { cn } from "@/lib/utils";
import { PLAN_NAME_MAX } from "@/lib/personalPlans";
import { cancelPress, flashPress } from "@/lib/pressFlash";
import { DETAIL_SOURCE_FEATURE } from "@/components/PlanSources";
import { ActivityBreakdownLine } from "@/components/PlanTargets";

export const GOAL_LABELS: Record<PersonalGoal, string> = {
  maintain: "Kilomu korumak",
  loss: "Kademeli kilo kaybı",
  gain: "Kilo almak / performans",
};

// Kişisel Plan's profile fields are locked until "Düzenle"; edits then sit in
// a draft until "Kaydet". Locked fields read as values, not as inputs.
const LOCKED_FIELD_CLASS =
  "disabled:cursor-default disabled:border-transparent disabled:bg-muted/60 disabled:opacity-100";

type Props = {
  // What the fields show: the draft while editing, else the saved plan.
  shown: PersonalProfile;
  saved: PersonalProfile;
  shownScope: boolean;
  activityBreakdown: PersonalTargets["activityBreakdown"] | undefined;
  editing: boolean;
  onField: <K extends keyof PlanBody>(key: K, value: PlanBody[K]) => void;
  onScope: (value: boolean) => void;
  // Held by the page: a jump to a source spot in here opens the panel first.
  defaultsExpanded: boolean;
  onDefaultsExpanded: (open: boolean) => void;
  showSources: boolean;
  onJumpToSource: (feature: string) => void;
  highlightedReferrer: string | null;
  registerReferrerRef: (feature: string, el: HTMLElement | null) => void;
};

// The fields of Kişisel Plan's Profil card; locked unless `editing`.
export function PlanProfileFields({
  shown,
  saved,
  shownScope,
  activityBreakdown,
  editing,
  onField,
  onScope,
  defaultsExpanded,
  onDefaultsExpanded,
  showSources,
  onJumpToSource,
  highlightedReferrer,
  registerReferrerRef,
}: Props) {
  const defaultsBoxRef = useRef<HTMLDivElement>(null);
  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field label="Plan adı">
          <Input
            className={cn("h-9 text-sm", LOCKED_FIELD_CLASS)}
            maxLength={PLAN_NAME_MAX}
            disabled={!editing}
            value={shown.name}
            onInput={(event: Event) =>
              onField("name", (event.target as HTMLInputElement).value)
            }
          />
        </Field>
        <Field label="Yaş (yıl)">
          <NumberInput
            className={cn("h-9 text-sm", LOCKED_FIELD_CLASS)}
            disabled={!editing}
            value={shown.ageYears}
            onChange={value => onField("ageYears", value)}
          />
        </Field>
        <Field label="Boy (cm)">
          <NumberInput
            className={cn("h-9 text-sm", LOCKED_FIELD_CLASS)}
            disabled={!editing}
            value={shown.heightCm}
            onChange={value => onField("heightCm", value)}
          />
        </Field>
        <Field label="Kilo (kg)">
          <NumberInput
            className={cn("h-9 text-sm", LOCKED_FIELD_CLASS)}
            disabled={!editing}
            value={shown.weightKg}
            onChange={value => onField("weightKg", value)}
          />
        </Field>
      </div>
      <ScopeCheck
        checked={shownScope}
        disabled={!editing}
        onChange={onScope}
      />
      <div ref={defaultsBoxRef} className="mt-3 rounded-lg border border-border">
        <button
          type="button"
          // Closed, the whole box glows; open, only this header row.
          onPointerDown={event =>
            flashPress(defaultsExpanded ? event.currentTarget : defaultsBoxRef.current)
          }
          onPointerCancel={event => {
            cancelPress(event.currentTarget);
            cancelPress(defaultsBoxRef.current);
          }}
          onClick={() => onDefaultsExpanded(!defaultsExpanded)}
          className="flex w-full cursor-pointer items-center justify-between rounded-lg p-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent active:bg-accent">
          <span>Varsayılan olarak dolduruldu — istersen değiştir</span>
          <span
            aria-hidden="true"
            className="flex size-5 shrink-0 items-center justify-center rounded-full border border-signal/70 bg-signal/10 text-signal shadow-sm">
            <ChevronRight
              className={cn(
                "size-3 transition-transform",
                defaultsExpanded && "rotate-90",
              )}
            />
          </span>
        </button>
        <div
          className={cn(
            "grid transition-[grid-template-rows] duration-300 ease-out",
            defaultsExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}>
          <div className="overflow-hidden">
            <div
              className={cn(
                "grid grid-cols-2 gap-3 p-2 pt-0 transition-opacity duration-200",
                defaultsExpanded
                  ? "opacity-100 delay-100"
                  : "pointer-events-none opacity-0",
              )}>
              <Field
                label="Denklem seçimi"
                labelClassName="font-semibold italic text-foreground">
                <Select
                  className={LOCKED_FIELD_CLASS}
                  disabled={!editing}
                  value={shown.equationSex}
                  onChange={event =>
                    onField(
                      "equationSex",
                      (event.target as HTMLSelectElement).value as
                        | "female"
                        | "male",
                    )
                  }>
                  <option value="female">Kadın katsayısı</option>
                  <option value="male">Erkek katsayısı</option>
                </Select>
              </Field>
              <Field label="Bel (cm), isteğe bağlı">
                <NumberInput
                  className={cn("h-9 text-sm", LOCKED_FIELD_CLASS)}
                  disabled={!editing}
                  value={shown.waistCm ?? ""}
                  onChange={value => onField("waistCm", value || undefined)}
                />
              </Field>
              <div
                ref={el => {
                  registerReferrerRef("Günlük aktivite seviyesi", el);
                }}
                className={cn(
                  "col-span-2 space-y-2 rounded transition-colors duration-700",
                  highlightedReferrer === "Günlük aktivite seviyesi" &&
                    "jump-star bg-signal/10 ring-2 ring-signal/50",
                )}>
                <SmoothPillTabs
                  surface="page"
                  className={cn(!editing && "pointer-events-none opacity-70")}
                  value={shown.activityDetail ? "detail" : "level"}
                  onChange={(mode: string) => {
                    if (!editing) return;
                    if (mode === "detail") {
                      const start: ActivityDetail = { daily: "seated", sports: [] };
                      onField("activityDetail", start);
                      onField(
                        "activity",
                        nearestActivityLevel(computeDetailedPal(start).totalPal),
                      );
                    } else {
                      onField("activityDetail", null);
                      // Back to the level the saved plan showed, when it
                      // was on the dropdown.
                      if (!saved.activityDetail)
                        onField("activity", saved.activity);
                    }
                  }}
                  items={[
                    { value: "level", label: "Seviye seç" },
                    { value: "detail", label: "Sporlarımı gir" },
                  ]}
                />
                {shown.activityDetail ? (
                  <div
                    ref={el => {
                      registerReferrerRef(DETAIL_SOURCE_FEATURE, el);
                    }}
                    className={cn(
                      "space-y-2 rounded transition-colors duration-700",
                      highlightedReferrer === DETAIL_SOURCE_FEATURE &&
                        "jump-star bg-signal/10 ring-2 ring-signal/50",
                    )}>
                    <ActivityDetailFields
                      value={shown.activityDetail}
                      disabled={!editing}
                      fieldClassName={LOCKED_FIELD_CLASS}
                      sourceBadge={showSources ? "Krause s. 25" : undefined}
                      onSourceBadgeClick={() => onJumpToSource(DETAIL_SOURCE_FEATURE)}
                      onChange={next => {
                        onField("activityDetail", next);
                        // Keep the stored level in step with the detail, so
                        // onboarding/old clients and the macro rules agree.
                        onField(
                          "activity",
                          nearestActivityLevel(computeDetailedPal(next).totalPal),
                        );
                      }}
                    />
                    {activityBreakdown && (
                      <ActivityBreakdownLine
                        breakdown={activityBreakdown}
                      />
                    )}
                  </div>
                ) : (
                  <Field
                    label="Günlük aktivite"
                    sourceBadge={showSources ? "FAO 2004" : undefined}
                    onSourceBadgeClick={() =>
                      onJumpToSource("Günlük aktivite seviyesi")
                    }
                    info={`${ACTIVITY_INFO_INTRO}\n\n${ACTIVITY_DESCRIPTIONS[shown.activity]}`}>
                    <Select
                      className={LOCKED_FIELD_CLASS}
                      disabled={!editing}
                      value={shown.activity}
                      onChange={event =>
                        onField(
                          "activity",
                          (event.target as HTMLSelectElement)
                            .value as typeof saved.activity,
                        )
                      }>
                      {ACTIVITY_OPTIONS.map(option => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </div>
              <Field
                label="Hedef"
                sourceBadge={showSources ? "NIDDK" : undefined}
                onSourceBadgeClick={() =>
                  onJumpToSource("Bazal metabolizma, koruma ve hedef kalorisi")
                }>
                <Select
                  className={LOCKED_FIELD_CLASS}
                  disabled={!editing}
                  value={shown.goal}
                  onChange={event =>
                    onField(
                      "goal",
                      (event.target as HTMLSelectElement).value as PersonalGoal,
                    )
                  }>
                  {(Object.keys(GOAL_LABELS) as PersonalGoal[]).map(goal => (
                    <option key={goal} value={goal}>
                      {GOAL_LABELS[goal]}
                    </option>
                  ))}
                </Select>
              </Field>
              <p className="col-span-2 text-xs text-muted-foreground">
                {/* mr-1 (not just the trailing space) — italic's rightward
                    slant otherwise reads as running into "yalnızca" with
                    no visible gap, even though a real space is there. */}
                <span className="mr-1 font-semibold italic text-foreground">
                  Denklem seçimi
                </span>
                yalnızca enerji tahminindeki biyolojik
                katsayıyı belirtir; cinsiyet kimliğinden otomatik olarak
                çıkarılmaz.
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
