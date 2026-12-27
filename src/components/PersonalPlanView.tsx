import { BookOpen, ChevronRight, ExternalLink } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { planningMacros, INCOMPATIBLE_TARGETS_MESSAGE } from "@/lib/planningMacros";
import { Input } from "@/components/ui/input";
import { SmoothPillTabs } from "@/components/ui/smooth-pill";
import { DropdownChevronButton } from "@/components/DropdownChevronButton";
import { Field, NumberInput, Select } from "@/components/PersonalPlanFields";
import { ActivityDetailFields } from "@/components/ActivityDetailFields";
import {
  computeDetailedPal,
  formatPal,
  roundPal,
  sessionFluidMl,
  type ActivityDetail,
} from "@/lib/activityEnergy";
import {
  ACTIVITY_OPTIONS,
  ACTIVITY_DESCRIPTIONS,
  ACTIVITY_INFO_INTRO,
  activityLabel,
  bmiLabel,
  type PersonalGoal,
} from "@/lib/mealPersonalization";
import {
  upsertAllergenClassExclusion,
  type ExclusionReason,
  type AllergenClassExclusion,
} from "@/lib/foodExclusions";
import {
  ALLERGEN_CLASS_IDS,
  ALLERGEN_CLASS_LABEL_TR,
  type AllergenClassId,
} from "@/lib/allergenClasses";
import type { Nutrition } from "@/lib/nutrition";
import { buildFoodIdentityIndex } from "@/lib/foodIdentity";
import { groupByCategory } from "@/lib/categorization/categories";
import { useMealPersonalization } from "@/hooks/useMealPersonalization";
import { useScopeAttestation } from "@/hooks/useScopeAttestation";
import { ScopeCheck } from "@/components/ScopeCheck";
import {
  OUT_OF_SCOPE_MESSAGE,
  RED_FLAG_NOTE,
  TARGET_ESTIMATE_NOTE,
} from "@/lib/safetyCopy";
import { useFoodCatalog } from "@/hooks/useFoodCatalog";
import { useDetailsTransition } from "@/hooks/useDetailsTransition";
import { useRevealAboveKeyboard } from "@/hooks/useVisualViewport";
import { cn } from "@/lib/utils";
import { PLAN_NAME_MAX } from "@/lib/personalPlans";
import { Button } from "@/components/ui/button";
import { UnsavedChangesDialog } from "@/components/UnsavedChangesDialog";
import { setLeaveGuard } from "@/lib/leaveGuard";
import { useHistoryEntry } from "@/hooks/useHistoryEntry";
import { clearPlanDraft, readPlanDraft, writePlanDraft } from "@/lib/planDraft";
import {
  clearPlanTwoEntries,
  localToday,
  saveWeightEntry,
  type WeightEntry,
  type WeightWriteResult,
} from "@/lib/weightLog";
import { WeightLogCard } from "@/components/WeightLogCard";
import { WorkoutNotebookCard } from "@/components/WorkoutNotebookCard";
import { getWorkoutStore } from "@/lib/workoutStore";
import { cancelPress, flashPress, pressOnInnerControl } from "@/lib/pressFlash";
import { formatMeasure } from "@/components/WeightChart";
import {
  calculateTargets,
  nearestActivityLevel,
  validateProfile,
  type PersonalTargets,
  type PersonalProfile,
  type PlanBody,
} from "@/lib/mealPersonalization";

// A user only ever picks one of these four — "unclassified" is a migration
// artifact (Phase 9 §20 Milestone 1), never a choice offered here.
const REASON_OPTIONS: { value: ExclusionReason; label: string }[] = [
  { value: "preference", label: "Sevmiyorum" },
  { value: "intolerance", label: "Hassasiyetim var" },
  { value: "allergy", label: "Alerjim var" },
  { value: "unclear", label: "Emin değilim" },
];

const REASON_LABEL_SHORT: Record<ExclusionReason, string> = {
  preference: "tercih",
  intolerance: "hassasiyet",
  allergy: "alerji",
  unclear: "emin değil",
  unclassified: "neden yok",
};

// `href` is optional: a book citation (see SN4_SOURCE below) has no single
// page to link to, so it renders without the link affordance instead of
// pointing at a fabricated URL.
type Source = { label: string; href?: string; badge: string };

// Canonical, deduplicated sources — defined once and reused by every
// SOURCE_GROUPS entry that cites them. The same NCBI Endotext chapter
// (NBK278991) used to appear four times across groups with four different,
// independently-typed labels ("dietary treatment", "Mifflin-St Jeor ve
// aktivite katsayıları", "BMI ve bel çevresi", ...) for the exact same link —
// which reads as four different sources until you check the href, and one
// group's label could drift from another's on a future edit. One name, one
// object, referenced everywhere it's actually cited.
const NIDDK_SOURCE: Source = {
  label: "NIDDK Body Weight Planner",
  href: "https://www.niddk.nih.gov/bwp",
  badge: "NIDDK",
};
const ENDOTEXT_SOURCE: Source = {
  label: "NCBI Endotext: dietary treatment",
  href: "https://www.ncbi.nlm.nih.gov/books/NBK278991/",
  badge: "Endotext",
};
// The activity multipliers (1.4 / 1.55 / 1.7 / 1.9 / 2.1, mealPersonalization.ts)
// are PAL values, and PAL bands come from this report's Table 5.3 (sedentary or
// light 1.40-1.69, active 1.70-1.99, vigorous 2.00-2.40). The WHO
// physical-activity fact sheet cited here before gives exercise minutes, not
// PAL values.
const FAO_2004_SOURCE: Source = {
  label: "FAO/WHO/UNU (2004): Human energy requirements, Tablo 5.3 (PAL)",
  href: "https://www.fao.org/4/y5686e/y5686e07.htm",
  badge: "FAO 2004",
};
const DRI_SOURCE: Source = {
  label: "National Academies DRI tables",
  href: "https://www.ncbi.nlm.nih.gov/books/NBK545442/",
  badge: "DRI",
};
const HECTOR_2018_SOURCE: Source = {
  label: "Hector & Phillips (2018): protein during energy restriction",
  href: "https://pubmed.ncbi.nlm.nih.gov/29182451/",
  badge: "Hector 2018",
};
const ACSM_2016_SOURCE: Source = {
  label: "ACSM/AND/DC joint position stand: carbohydrate by training load",
  href: "https://pubmed.ncbi.nlm.nih.gov/26891166/",
  badge: "ACSM 2016",
};
// The one book source in this list — no href, since it's a physical/ebook
// citation rather than a single linkable page. Grounds the protein tiers'
// hypertrophy-plateau correction (DEC-031, nutrition-curriculum Gate 6 §7):
// SN4 places the plateau at ~1.6-1.7 g/kg, the bottom of the app's 1.6-2.2
// g/kg tier, not its upper half — see nutrition-curriculum's
// DECISION_LOGIC_SPECIFICATION.md §3.3. Other curriculum books exist
// (see nutrition-curriculum/03_PHASE_1_CURRICULUM_ANALYSIS/BOOK_ROLES.md)
// but don't back a currently-SHIPPED decision, so they're not cited here.
const SN4_SOURCE: Source = {
  label: "Jeukendrup & Gleeson, Sport Nutrition, 4. Baskı (2025)",
  badge: "SN4",
};
// Per-meal protein (0.3-0.4 g/kg per meal, DEC-033, shown on Yemek Planı's
// meal cards via occasionProteinTargetG). The book states the range verbatim
// (p. 44, repeated in Appendix C p. 431); Schoenfeld & Aragon is the primary
// study behind the 0.4 g/kg upper end.
const AS3_SOURCE: Source = {
  label: "Benardot, Advanced Sports Nutrition, 3. Baskı (2021), s. 44: öğün başı protein",
  badge: "AS3",
};
const SCHOENFELD_2018_SOURCE: Source = {
  label: "Schoenfeld & Aragon (2018): öğün başına protein dağılımı",
  href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5828430/",
  badge: "Schoenfeld 2018",
};
// The 30-35 mL/kg baseline-fluid range is a clinical estimate, and Krause
// states it verbatim (16th ed., ch. 12, p. 218). DRI's Adequate Intake for
// total water is a fixed figure (3.7 L men / 2.7 L women, including water from
// food) rather than a per-kg rule, so DRI stays as context, not as the
// source of the range.
const KRAUSE_SOURCE: Source = {
  label: "Krause and Mahan's Food & the Nutrition Care Process, 16. Baskı (2023), s. 218: 30-35 mL/kg",
  badge: "Krause",
};
// "Sporlarımı gir" (src/lib/activityEnergy.ts): PAL = 1.1 + daily-life and
// sport increments, all from Krause 16e. The hour budgets behind the daily-life
// options and the 0.057 conversion of Appendix 10 are our derivations; the
// "Nasıl hesaplanıyor?" item says so.
const KRAUSE_PAL_SOURCE: Source = {
  label: "Krause 16. Baskı (2023), s. 24, Tablo 2.3: PAL bantları ve 1,1 + aktivite artışları yöntemi",
  badge: "Krause s. 24",
};
const KRAUSE_TABLE24_SOURCE: Source = {
  label: "Krause 16. Baskı (2023), s. 25, Tablo 2.4: günlük işler ve sporların saatlik PAL artışı",
  badge: "Krause s. 25",
};
const KRAUSE_APPX10_SOURCE: Source = {
  label: "Krause 16. Baskı (2023), s. 1064-1066, Ek 10: sporlarda hıza göre saatlik kalori",
  badge: "Krause Ek 10",
};
const DETAIL_SOURCE_FEATURE = "Günlük yaşam ve spor (ayrıntılı yol)";
// During-exercise fluid (DEC-047), shown only with "Sporlarımı gir" sports.
const ACSM_2007_SOURCE: Source = {
  label: "Sawka ve ark., ACSM pozisyon bildirgesi: egzersiz ve sıvı yerine koyma (2007)",
  href: "https://pubmed.ncbi.nlm.nih.gov/17277604/",
  badge: "ACSM 2007",
};
const SN4_FLUID_SOURCE: Source = {
  label: "Jeukendrup & Gleeson, Sport Nutrition, 4. Baskı (2025), 9. bölüm, s. 330: egzersizde sıvı önerileri",
  badge: "SN4",
};
const FLUID_SOURCE_FEATURE = "Spor sırasında sıvı";
const USDA_FDC_SOURCE: Source = {
  label: "USDA ARS, FoodData Central (kamu malı, CC0)",
  href: "https://fdc.nal.usda.gov/",
  badge: "USDA",
};
const TR_LABELS_SOURCE: Source = {
  label: "Paketli ve konserve ürünler: Türkiye'deki ürün etiketlerindeki değerler",
  badge: "Etiket",
};

const SOURCE_GROUPS: { feature: string; sources: Source[] }[] = [
  {
    feature: "Profil girdileri ve enerji planlama çerçevesi",
    sources: [NIDDK_SOURCE, ENDOTEXT_SOURCE],
  },
  {
    feature: "Bazal metabolizma, koruma ve hedef kalorisi",
    sources: [ENDOTEXT_SOURCE, NIDDK_SOURCE],
  },
  {
    feature: "Günlük aktivite seviyesi",
    sources: [FAO_2004_SOURCE],
  },
  {
    feature: DETAIL_SOURCE_FEATURE,
    sources: [KRAUSE_PAL_SOURCE, KRAUSE_TABLE24_SOURCE, KRAUSE_APPX10_SOURCE],
  },
  {
    feature: "Protein, yağ, karbonhidrat ve lif aralıkları",
    sources: [DRI_SOURCE, ENDOTEXT_SOURCE, HECTOR_2018_SOURCE, ACSM_2016_SOURCE, SN4_SOURCE],
  },
  {
    feature: "Öğün başına protein",
    sources: [AS3_SOURCE, SCHOENFELD_2018_SOURCE],
  },
  {
    feature: "BMI ve bel çevresi bağlamı",
    sources: [ENDOTEXT_SOURCE],
  },
  {
    // Own group rather than folded into the macro ranges. Krause is the
    // source of the 30-35 mL/kg range; DRI is listed second for its
    // fixed total-water Adequate Intake (see KRAUSE_SOURCE).
    feature: "Su ihtiyacı (temel sıvı)",
    sources: [KRAUSE_SOURCE, DRI_SOURCE],
  },
  {
    feature: FLUID_SOURCE_FEATURE,
    sources: [ACSM_2007_SOURCE, SN4_FLUID_SOURCE],
  },
  {
    // Not cited anywhere else on this page (no referrer anchor), so its
    // badges render as plain labels, not jump buttons.
    feature: "Besin değerleri",
    sources: [USDA_FDC_SOURCE, TR_LABELS_SOURCE],
  },
];

// Which (feature, badge) pairs in SOURCE_GROUPS have a real, already-visible
// anchor elsewhere on the page — gates "Kaynakları göster"'s left-hand
// jump-back button. A feature can cite more sources than are actually shown
// at its one referrer spot (e.g. "Profil girdileri..." cites both NIDDK and
// Endotext, but only the NIDDK badge is shown next to "Profil"), so jumping
// there for every citation under that feature would land on a location that
// doesn't actually display the badge just clicked. Deliberately eliminative,
// not inclusive: rather than sprinkling more badges around the page to
// manufacture a match for every citation, a citation with no genuine anchor
// just gets its jump-back disabled.
const REFERRER_EXACT_BADGES: Record<string, Set<string>> = {
  "Profil girdileri ve enerji planlama çerçevesi": new Set(["NIDDK"]),
  "Bazal metabolizma, koruma ve hedef kalorisi": new Set(["Endotext"]),
  "Günlük aktivite seviyesi": new Set(["FAO 2004"]),
  [DETAIL_SOURCE_FEATURE]: new Set(["Krause s. 25"]),
  "Protein, yağ, karbonhidrat ve lif aralıkları": new Set(["DRI"]),
  "BMI ve bel çevresi bağlamı": new Set(["Endotext"]),
  "Su ihtiyacı (temel sıvı)": new Set(["Krause"]),
  [FLUID_SOURCE_FEATURE]: new Set(["ACSM 2007"]),
};

type Props = { userId: string | null };

// Past the profile save's 600 ms debounce plus a round trip (see saveDraft).
const ENTRY_RETRY_DELAY_MS = 1500;

const GOAL_LABELS: Record<PersonalGoal, string> = {
  maintain: "Kilomu korumak",
  loss: "Kademeli kilo kaybı",
  gain: "Kilo almak / performans",
};

// Source-referrer spots inside the foldable Profil body: a jump to one opens
// it (and its defaults panel) first.
const PROFILE_BODY_REFERRERS = new Set(["Günlük aktivite seviyesi"]);

type PendingEntry = Parameters<typeof saveWeightEntry>[0];

// A stable ref callback (so it runs once, when the element mounts): brings the
// overwrite question into view, e.g. after the leave dialog's Kaydet asked it.
function revealOnMount(el: HTMLElement | null) {
  el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
type PlanSlot = PendingEntry["plan"];
type EntrySlot = { pending: PendingEntry | null; seq: number; timer: number | undefined };

// Kişisel Plan's profile fields are locked until "Düzenle"; edits then sit in
// a draft until "Kaydet". Locked fields read as values, not as inputs.
const LOCKED_FIELD_CLASS =
  "disabled:cursor-default disabled:border-transparent disabled:bg-muted/60 disabled:opacity-100";

type ProfileDraft = { body: PlanBody; scope: boolean };

function bodyFrom(profile: PersonalProfile): PlanBody {
  const { foodExclusions: _f, allergenExclusions: _a, ...body } = profile;
  return body;
}

function draftDiffers(
  draft: ProfileDraft,
  profile: PersonalProfile,
  scope: boolean,
): boolean {
  if (draft.scope !== scope) return true;
  const saved = bodyFrom(profile);
  return (Object.keys(draft.body) as (keyof PlanBody)[]).some(key =>
    key === "activityDetail"
      ? JSON.stringify(draft.body.activityDetail ?? null) !==
        JSON.stringify(saved.activityDetail ?? null)
      : draft.body[key] !== saved[key],
  );
}

export function PersonalPlanView({ userId }: Props) {
  const {
    profile,
    targets,
    update,
    saveError,
    retrySave,
    plans,
    activePlan,
    planNames,
    savePlanBody,
    applyPlanMeasurement,
    switchPlan,
    addSecondPlan,
    removeSecondPlan,
  } = useMealPersonalization(userId);
  // A Kaydet that changed the weight also logs it (the profile itself is saved
  // through the usual path). These are the plans whose entry write failed twice
  // and waits for "Tekrar dene".
  const [entryFailedSlots, setEntryFailedSlots] = useState<readonly PlanSlot[]>([]);
  const entryWriteFailed = entryFailedSlots.length > 0;
  // Bumped after that write lands, so the Kilo takibi card reloads its list.
  const [weightLogVersion, setWeightLogVersion] = useState(0);
  // The active plan's weight entries as the Kilo takibi card last had them.
  const [loggedEntries, setLoggedEntries] = useState<{
    plan: PlanSlot;
    entries: WeightEntry[];
  } | null>(null);
  // Kaydet asked first because it would replace today's entry.
  const [confirmingOverwrite, setConfirmingOverwrite] = useState(false);
  // "Bu planı sil" empties plan 2's log first; set while that runs / if it failed.
  const [deletingPlan, setDeletingPlan] = useState(false);
  const [deletePlanFailed, setDeletePlanFailed] = useState(false);
  // "Bu planı sil" asks for a second tap; the armed state resets after 3 s.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  useEffect(() => {
    if (!confirmingDelete) return;
    const timer = window.setTimeout(() => setConfirmingDelete(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmingDelete]);
  const { outOfScope, setOutOfScope } = useScopeAttestation(userId);

  // Edit mode: null = locked. While editing, the form and the target summary
  // show the draft; nothing is saved until "Kaydet".
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const editing = draft !== null;
  // Any edit after Kaydet asked drops the question.
  useEffect(() => setConfirmingOverwrite(false), [draft]);
  // Profil starts folded to a one-line summary, so Kilo takibi and the targets
  // sit near the top; editing always shows it, and folds back to this after.
  const [profileOpen, setProfileOpen] = useState(false);
  const profileBodyOpen = editing || profileOpen;
  // Profile card press handling: closed, the whole card opens it; open, its
  // title row closes it (not while editing, when the body stays open). The
  // chevron and the summary line keep their own clicks; other controls in the
  // card (Düzenle, plan tabs, source badge) are left alone.
  const profileCardRef = useRef<HTMLElement>(null);
  const profileHeaderRef = useRef<HTMLHeadingElement | null>(null);
  const defaultsBoxRef = useRef<HTMLDivElement>(null);
  const profileToggleRef = useRef<HTMLButtonElement>(null);
  const profileSummaryRef = useRef<HTMLButtonElement>(null);
  function profilePressTarget(event: Event): HTMLElement | null {
    if (editing) return null;
    const target = event.target as Element;
    const ownToggle =
      profileToggleRef.current?.contains(target) || profileSummaryRef.current?.contains(target);
    if (!ownToggle && pressOnInnerControl(event, null)) return null;
    if (!profileBodyOpen) return profileCardRef.current;
    return profileHeaderRef.current?.contains(target) ? profileHeaderRef.current : null;
  }
  // The folded Profil's line; the plan name is left out while the plan
  // switcher above it already shows it.
  const profileSummary = [
    plans.second ? null : profile.name,
    `${formatMeasure(profile.weightKg)} kg`,
    GOAL_LABELS[profile.goal],
  ]
    .filter(Boolean)
    .join(" · ");
  const shown: PersonalProfile = draft ? { ...profile, ...draft.body } : profile;
  const shownScope = draft ? draft.scope : outOfScope;
  const shownTargets = draft ? calculateTargets(shown) : targets;
  // An empty or out-of-range field (a cleared box reads as 0) must not be saved:
  // targets would vanish and the meal plan would show no macros.
  const draftErrors = draft ? validateProfile(shown) : [];
  const dirty = draft !== null && draftDiffers(draft, profile, outOfScope);
  // The move (another section, the other plan, the back button) waiting on
  // the "Kaydedilmemiş değişiklikler var" answer. `cancel` runs on
  // "Düzenlemeye dön".
  const [pendingLeave, setPendingLeave] = useState<{
    proceed: () => void;
    cancel?: () => void;
  } | null>(null);

  // Back while editing closes edit mode (asking first if something changed)
  // instead of leaving the app.
  const backEntry = useHistoryEntry(() => {
    if (!dirtyRef.current) {
      closeDraft();
      return;
    }
    setPendingLeave({ proceed: () => {}, cancel: () => backEntry.push() });
  });

  function startEdit() {
    setConfirmingDelete(false);
    setDraft({ body: bodyFrom(profile), scope: outOfScope });
    backEntry.push();
  }

  // Ends edit mode for good (saved or thrown away): the stored copy goes too.
  function closeDraft() {
    setDraft(null);
    clearPlanDraft(userId);
  }

  // An edit left open when the app was closed (phones close it without the
  // beforeunload prompt), offered back once for the plan it belongs to.
  const [storedDraft, setStoredDraft] = useState(() => readPlanDraft(userId));
  useEffect(() => setStoredDraft(readPlanDraft(userId)), [userId]);
  const restorable: ProfileDraft | null =
    storedDraft && !editing && storedDraft.plan === activePlan
      ? { body: { ...bodyFrom(profile), ...storedDraft.body }, scope: storedDraft.scope }
      : null;
  const offerRestore =
    restorable !== null && draftDiffers(restorable, profile, outOfScope);

  function resumeStoredDraft() {
    if (!restorable) return;
    setConfirmingDelete(false);
    setStoredDraft(null);
    setDraft(restorable);
    backEntry.push();
  }

  function dropStoredDraft() {
    setStoredDraft(null);
    clearPlanDraft(userId);
  }

  function setDraftField<K extends keyof PlanBody>(key: K, value: PlanBody[K]) {
    setDraft(current =>
      current ? { ...current, body: { ...current.body, [key]: value } } : current,
    );
  }

  // The entry a Kaydet of the draft would log: a changed weight (or a waist
  // changed to a number), for this plan, dated today, so the series and the
  // plan weight agree. null when nothing would be logged.
  function draftEntry(): PendingEntry | null {
    if (!draft || !userId) return null;
    const weightChanged = draft.body.weightKg !== profile.weightKg;
    const waistChanged =
      typeof draft.body.waistCm === "number" && draft.body.waistCm !== profile.waistCm;
    if (!weightChanged && !waistChanged) return null;
    return {
      plan: activePlan,
      measuredOn: localToday(),
      weightKg: draft.body.weightKg,
      ...(waistChanged ? { waistCm: draft.body.waistCm } : {}),
    };
  }

  // Today's entry the draft's Kaydet would replace, if the log has one (as the
  // Kilo takibi card last loaded it) with a different value.
  function replacedTodayEntry(): WeightEntry | null {
    const entry = draftEntry();
    if (!entry || loggedEntries?.plan !== activePlan) return null;
    const existing = loggedEntries.entries.find(e => e.measuredOn === entry.measuredOn);
    if (!existing) return null;
    const sameWeight = existing.weightKg === entry.weightKg;
    const sameWaist = entry.waistCm === undefined || existing.waistCm === entry.waistCm;
    return sameWeight && sameWaist ? null : existing;
  }

  const replaced = editing ? replacedTodayEntry() : null;

  function saveDraft() {
    if (draft) {
      savePlanBody(draft.body);
      if (draft.scope !== outOfScope) setOutOfScope(draft.scope);
      const entry = draftEntry();
      if (entry) sendEntry(entry);
    }
    closeDraft();
  }

  // The entry write a Kaydet started, kept per plan until it lands. If it never
  // does, the profile save still goes out, and the server would put the log's
  // older weight back over the new one; so a failed entry stays pending and is
  // sent again by the banner's "Tekrar dene" and by the profile banner's retry.
  // Each plan has its own slot, so a Kaydet on the other plan never drops it.
  const entrySlotsRef = useRef<Record<PlanSlot, EntrySlot>>({
    1: { pending: null, seq: 0, timer: undefined },
    2: { pending: null, seq: 0, timer: undefined },
  });

  function setEntryFailed(plan: PlanSlot, failed: boolean) {
    setEntryFailedSlots(current => {
      const has = current.includes(plan);
      if (failed === has) return current;
      return failed ? [...current, plan] : current.filter(p => p !== plan);
    });
  }

  // Stops a plan's scheduled retry and makes any in-flight send's result stale.
  function supersedeEntry(plan: PlanSlot) {
    const slot = entrySlotsRef.current[plan];
    window.clearTimeout(slot.timer);
    slot.timer = undefined;
    slot.seq++;
  }

  function sendEntry(input: PendingEntry) {
    const plan = input.plan;
    const slot = entrySlotsRef.current[plan];
    // A later Kaydet for the same day keeps a waist the unsent one carried, so
    // a weight-only Kaydet doesn't drop a waist change that never landed.
    const previous = slot.pending;
    const entry: PendingEntry =
      previous &&
      previous.measuredOn === input.measuredOn &&
      input.waistCm === undefined &&
      typeof previous.waistCm === "number"
        ? { ...input, waistCm: previous.waistCm }
        : input;
    supersedeEntry(plan);
    const seq = slot.seq;
    slot.pending = entry;
    setEntryFailed(plan, false);
    const current = () => slot.seq === seq;
    const landed = (result: WeightWriteResult) => {
      if (!current()) return;
      slot.pending = null;
      applyPlanMeasurement(plan, result.planWeightKg, result.planWaistCm);
      setWeightLogVersion(n => n + 1);
    };
    // The profile save savePlanBody scheduled runs after a debounce, and the
    // server refuses an entry for a profile or plan 2 it has not stored yet
    // (first save, a just-added plan 2). So a failure is retried once after
    // that save has had time to land; only a second failure is shown.
    saveWeightEntry(entry).then(landed, () => {
      if (!current()) return;
      slot.timer = window.setTimeout(() => {
        slot.timer = undefined;
        if (!current()) return;
        saveWeightEntry(entry).then(landed, () => {
          if (current()) setEntryFailed(plan, true);
        });
      }, ENTRY_RETRY_DELAY_MS);
    });
  }

  function retryPendingEntries() {
    for (const plan of [1, 2] as const) {
      const pending = entrySlotsRef.current[plan].pending;
      if (pending) sendEntry(pending);
    }
  }

  // The profile banner's retry also resends pending entries, so they land
  // together and the log keeps the weight the profile was saved with.
  function retryProfileSave() {
    retrySave();
    retryPendingEntries();
  }

  async function deleteSecondPlan() {
    // A plan-2 entry still waiting must not land after the log is emptied (it
    // would recreate this log or seed the next plan 2's), so its retry stops
    // first; the entry itself is dropped only once the plan is really gone.
    const planTwo = entrySlotsRef.current[2];
    const hadPending = planTwo.pending !== null;
    supersedeEntry(2);
    setDeletingPlan(true);
    setDeletePlanFailed(false);
    try {
      // Emptied first, so a new plan 2 never inherits this one's log or notebook.
      if (userId) {
        await getWorkoutStore(userId, 2).empty();
        await clearPlanTwoEntries();
      }
      removeSecondPlan();
      planTwo.pending = null;
      setEntryFailed(2, false);
    } catch {
      setDeletePlanFailed(true);
      // The plan stays, so its unsent entry stays retryable.
      if (hadPending) setEntryFailed(2, true);
    } finally {
      setDeletingPlan(false);
    }
  }

  // Leaves edit mode, then runs `proceed` — now, or after the unsaved-changes
  // answer when there is something to lose.
  function leaveEdit(proceed: () => void) {
    const go = () => backEntry.drop(proceed);
    if (dirtyRef.current) {
      setPendingLeave({ proceed: go });
      return;
    }
    closeDraft();
    go();
  }

  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (!editing) return;
    setLeaveGuard(proceed => {
      leaveEdit(proceed);
      return true;
    });
    return () => setLeaveGuard(null);
    // leaveEdit reads only refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  // Reload or closing the tab with unsaved changes: the browser's own prompt
  // (desktop browsers show it; phones mostly don't).
  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Keep the open edit on the device while it differs from what is saved.
  useEffect(() => {
    if (!draft) return;
    if (dirty) writePlanDraft(userId, { plan: activePlan, body: draft.body, scope: draft.scope });
    else clearPlanDraft(userId);
  }, [draft, dirty, userId, activePlan]);
  const [showSources, setShowSources] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const howDetails = useDetailsTransition<HTMLElement>();
  const sourcesDetails = useDetailsTransition<HTMLElement>();

  // Lets a "Nasıl hesaplanıyor?" formula line jump straight to the matching
  // entry in "Kaynakları göster" instead of leaving the two sections
  // disconnected — opens the sources panel if closed, scrolls the specific
  // source group into view, and flashes it briefly so the connection reads
  // as obvious rather than just "the panel scrolled somewhere."
  const [highlightedGroup, setHighlightedGroup] = useState<string | null>(
    null,
  );
  const sourceGroupRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const highlightTimeoutRef = useRef<number | undefined>(undefined);

  function jumpToSource(feature: string) {
    const wasOpen = showSources;
    if (!wasOpen) {
      setShowSources(true);
      sourcesDetails.onToggle(true);
    }
    const settleDelay = wasOpen ? 0 : 340;
    window.setTimeout(() => {
      sourceGroupRefs.current[feature]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, settleDelay);
    setHighlightedGroup(feature);
    if (highlightTimeoutRef.current)
      window.clearTimeout(highlightTimeoutRef.current);
    highlightTimeoutRef.current = window.setTimeout(
      () => setHighlightedGroup(null),
      settleDelay + 1600,
    );
  }

  // Mirror of jumpToSource, but pointing the other way: a "Nasıl
  // hesaplanıyor?" formula line jumping *up* to the actual target value it
  // produces, in "Günlük hedeflerin" above — that section never referenced
  // the numbers it explains at all before this. Always visible (not behind
  // its own <details>), so no open/settle delay is needed, just scroll +
  // flash. Same signal color as the source highlight (see TargetBadgeLink's
  // comment for why), distinguished by a thicker ring-2 instead of ring-1.
  const [highlightedTarget, setHighlightedTarget] = useState<string | null>(
    null,
  );
  const targetCardRefs = useRef<Record<string, HTMLElement | null>>({});
  const targetHighlightTimeoutRef = useRef<number | undefined>(undefined);

  function jumpToTarget(label: string) {
    targetCardRefs.current[label]?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    setHighlightedTarget(label);
    if (targetHighlightTimeoutRef.current)
      window.clearTimeout(targetHighlightTimeoutRef.current);
    targetHighlightTimeoutRef.current = window.setTimeout(
      () => setHighlightedTarget(null),
      1600,
    );
  }

  // A citation row's left-hand badge (in "Kaynakları göster") jumping back up
  // to wherever that source is actually cited on the page — the reverse of
  // jumpToSource. Every SOURCE_GROUPS feature has exactly one canonical
  // referrer registered below. Those in PROFILE_BODY_REFERRERS sit inside the
  // foldable Profil body (and its defaults panel), so like jumpToSource this
  // opens them first and scrolls once they have settled.
  const [highlightedReferrer, setHighlightedReferrer] = useState<
    string | null
  >(null);
  const sourceReferrerRefs = useRef<Record<string, HTMLElement | null>>({});
  const referrerHighlightTimeoutRef = useRef<number | undefined>(undefined);

  function jumpToSourceReferrer(feature: string) {
    const folded =
      PROFILE_BODY_REFERRERS.has(feature) && (!profileBodyOpen || !defaultsExpanded);
    if (folded) {
      setProfileOpen(true);
      setDefaultsExpanded(true);
    }
    const settleDelay = folded ? 340 : 0;
    window.setTimeout(() => {
      sourceReferrerRefs.current[feature]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, settleDelay);
    setHighlightedReferrer(feature);
    if (referrerHighlightTimeoutRef.current)
      window.clearTimeout(referrerHighlightTimeoutRef.current);
    referrerHighlightTimeoutRef.current = window.setTimeout(
      () => setHighlightedReferrer(null),
      settleDelay + 1600,
    );
  }

  const { foods } = useFoodCatalog();
  // Display-only resolver for an exclusion chip's foodId: an entry created
  // before Canonical Food Identity holds a bare name_tr string (never a key
  // in byId, so this falls through to the id itself, unchanged — the same
  // string it always displayed); one created after it holds an opaque
  // food_id UUID that must be resolved through the catalog to show anything
  // readable. Exact food_id -> canonical name only (same precedence as
  // src/lib/foodIdentity.ts, no fuzzy step) — never used for matching or
  // safety, only for what the chip renders.
  const foodIdentityIndex = useMemo(() => buildFoodIdentityIndex(foods), [foods]);
  function displayNameForFoodId(foodId: string): string {
    return foodIdentityIndex.byId.get(foodId)?.name_tr ?? foodId;
  }
  const [excludeQuery, setExcludeQuery] = useState("");
  const excludeInputRef = useRef<HTMLInputElement>(null);
  const excludeResultsRef = useRef<HTMLUListElement>(null);
  // A food picked from search but not yet given a reason — nothing is
  // written to foodExclusions until one of the four reasons is chosen
  // (Phase 9 §20 Milestone 1: an exclusion must carry why it exists). Holds
  // the whole resolved Nutrition object, not just a display string, so the
  // eventual addExclusion call can prefer the stable food_id over the
  // mutable name_tr (Canonical Food Identity decision 6) while the
  // confirmation UI still shows the readable name, not an opaque id.
  const [pendingFood, setPendingFood] = useState<Nutrition | null>(null);
  const [excludeExpanded, setExcludeExpanded] = useState(false);
  const [allergenExpanded, setAllergenExpanded] = useState(false);
  // Open by default (unlike excludeExpanded/allergenExpanded above) since
  // these are the profile fields most likely to need correcting right away
  // — the onboarding wizard never asks for equation/waist/activity/goal, so
  // they start out as guesses, not something to tuck away by default.
  const [defaultsExpanded, setDefaultsExpanded] = useState(true);

  const excludedIds = new Set(profile.foodExclusions.map(e => e.foodId));
  const excludeMatches = excludeQuery.trim()
    ? foods
        .filter(f => {
          const q = excludeQuery.trim().toLocaleLowerCase("tr-TR");
          const nameMatches = f.name_tr.toLocaleLowerCase("tr-TR").includes(q);
          // Alias-aware: useFoodCatalog's map already keys by alias too, but
          // `foods` here is the plain list — check aliases directly so a
          // search by an alias spelling still finds the row (§20.6 C5).
          const aliasMatches = (f.aliases ?? []).some(a =>
            a.toLocaleLowerCase("tr-TR").includes(q),
          );
          return (nameMatches || aliasMatches) && !excludedIds.has(f.name_tr);
        })
        .slice(0, 5)
    : [];
  // The match list renders below the field; keep it above the soft keyboard
  // as it appears and as typing narrows it.
  useRevealAboveKeyboard(
    !pendingFood && excludeMatches.length > 0,
    excludeResultsRef,
    excludeInputRef,
    excludeMatches.length,
  );
  // Empty search box: browse the whole catalog by aisle instead of showing
  // nothing — the old behaviour only let you find a food by typing its exact
  // name. Same categorize() taxonomy as the "Tümü" nutrition tab.
  const browsableGroups = excludeQuery.trim()
    ? []
    : groupByCategory(
        foods.filter((f) => !excludedIds.has(f.name_tr)),
        (f) => f.name_tr
      );

  function addExclusion(foodId: string, reason: ExclusionReason) {
    update("foodExclusions", [
      ...profile.foodExclusions,
      { foodId, reason, createdAt: new Date().toISOString() },
    ]);
    setPendingFood(null);
    setExcludeQuery("");
  }

  // For a legacy "unclassified" entry — gives it a real reason without
  // touching its foodId or createdAt.
  function reclassifyExclusion(foodId: string, reason: ExclusionReason) {
    update(
      "foodExclusions",
      profile.foodExclusions.map(e =>
        e.foodId === foodId ? { ...e, reason } : e,
      ),
    );
  }

  function removeExclusion(foodId: string) {
    update(
      "foodExclusions",
      profile.foodExclusions.filter(e => e.foodId !== foodId),
    );
  }

  const unclassifiedExclusions = profile.foodExclusions.filter(
    e => e.reason === "unclassified",
  );
  const classifiedExclusions = profile.foodExclusions.filter(
    e => e.reason !== "unclassified",
  );

  // Allergen-class exclusions — a separate list from food-level exclusions
  // above (B3's own binding rule: a specific food and an allergen class are
  // not interchangeable). No "unclassified" migration state exists here —
  // this is a brand new field, every entry always carries the reason it
  // was created with.
  const [pendingAllergenClass, setPendingAllergenClass] =
    useState<AllergenClassId | null>(null);
  const excludedAllergenClasses = new Set(
    profile.allergenExclusions.map(e => e.allergenClass),
  );
  const availableAllergenClasses = ALLERGEN_CLASS_IDS.filter(
    id => !excludedAllergenClasses.has(id),
  );

  function addAllergenExclusion(
    allergenClass: AllergenClassId,
    reason: ExclusionReason,
  ) {
    const entry: AllergenClassExclusion = {
      allergenClass,
      reason,
      createdAt: new Date().toISOString(),
    };
    update("allergenExclusions", current =>
      upsertAllergenClassExclusion(current, entry),
    );
    setPendingAllergenClass(null);
  }

  function removeAllergenExclusion(allergenClass: AllergenClassId) {
    update("allergenExclusions", current =>
      current.filter(e => e.allergenClass !== allergenClass),
    );
  }

  // Shown once anything hard-tier-and-clinical-adjacent is present — not a
  // safety claim, a caveat that this app does not replace one (Phase 9
  // §20 Milestone 1: no allergy-safety claim in product copy).
  const hasClinicalAdjacentExclusion =
    unclassifiedExclusions.length > 0 ||
    classifiedExclusions.some(
      e => e.reason === "allergy" || e.reason === "unclear",
    ) ||
    profile.allergenExclusions.some(
      e => e.reason === "allergy" || e.reason === "unclear",
    );

  return (
    // pb-6: the fixed bottom nav is ~76px tall (its "Besin Değerleri" label
    // wraps to two lines) against a 80px spacer, which left the last card only
    // ~4px clear of it — this adds the breathing room (~28px total).
    <div className="space-y-5 pb-6">
      {pendingLeave && (
        <UnsavedChangesDialog
          onSave={() => {
            const { proceed, cancel } = pendingLeave;
            setPendingLeave(null);
            if (draftErrors.length > 0) {
              // Stay in edit mode; the errors are listed above Kaydet.
              cancel?.();
              return;
            }
            if (replaced) {
              // Replacing today's entry is asked first here too: stay in edit
              // mode with the question shown where Kaydet was.
              cancel?.();
              setConfirmingOverwrite(true);
              return;
            }
            saveDraft();
            proceed();
          }}
          onDiscard={() => {
            const { proceed } = pendingLeave;
            setPendingLeave(null);
            closeDraft();
            proceed();
          }}
          onCancel={() => {
            const { cancel } = pendingLeave;
            setPendingLeave(null);
            cancel?.();
          }}
        />
      )}
      <div>
        <p className="text-xs uppercase tracking-widest text-muted-foreground">
          Kişisel Plan
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Sana göre günlük hedefler
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Tahmini enerji ihtiyacını ve dengeli beslenme aralıklarını kendi
          bilgilerinle oluştur.
        </p>
      </div>

      {saveError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
          Değişiklikler cihazında kaydedildi ama sunucuya kaydedilemedi.{" "}
          <button type="button" onClick={retryProfileSave} className="underline">
            Tekrar dene
          </button>
        </div>
      )}

      {entryWriteFailed && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
          Kilo kaydı sunucuya kaydedilemedi.{" "}
          <button type="button" onClick={retryPendingEntries} className="underline">
            Tekrar dene
          </button>
        </div>
      )}

      <section
        ref={profileCardRef as never}
        className={cn(
          "rounded-lg border border-border p-3",
          !profileBodyOpen && !editing && "cursor-pointer",
        )}
        onPointerDown={event => flashPress(profilePressTarget(event))}
        onPointerCancel={() => {
          cancelPress(profileCardRef.current);
          cancelPress(profileHeaderRef.current);
        }}
        onClick={event => {
          const target = event.target as Element;
          // The chevron and summary line toggle on their own.
          if (
            profileToggleRef.current?.contains(target) ||
            profileSummaryRef.current?.contains(target)
          )
            return;
          if (!profilePressTarget(event)) return;
          setConfirmingDelete(false);
          setProfileOpen(!profileBodyOpen);
        }}>
        <h2
          ref={el => {
            profileHeaderRef.current = el;
            sourceReferrerRefs.current[
              "Profil girdileri ve enerji planlama çerçevesi"
            ] = el;
          }}
          className={cn(
            "flex items-center gap-2 rounded px-1 text-sm font-semibold transition-colors duration-700",
            profileBodyOpen && !editing && "cursor-pointer",
            highlightedReferrer ===
              "Profil girdileri ve enerji planlama çerçevesi" &&
              "jump-star bg-signal/10 ring-2 ring-signal/50",
          )}>
          Profil{" "}
          {showSources && (
            <SourceBadgeLink
              label="NIDDK"
              feature="Profil girdileri ve enerji planlama çerçevesi"
              onJump={jumpToSource}
            />
          )}
          {editing ? (
            <span className="ml-auto text-xs font-normal text-muted-foreground">
              Düzenleniyor
            </span>
          ) : offerRestore ? null : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto h-8"
              onClick={startEdit}>
              Düzenle
            </Button>
          )}
          {!editing && (
            <button
              ref={profileToggleRef}
              type="button"
              aria-expanded={profileOpen}
              aria-controls="profile-body"
              aria-label={profileOpen ? "Profili kapat" : "Profili aç"}
              onClick={() => {
                setConfirmingDelete(false);
                setProfileOpen(open => !open);
              }}
              className={cn(
                "-mr-1 flex size-8 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-accent active:bg-accent",
                offerRestore && "ml-auto",
              )}>
              <span
                aria-hidden="true"
                className="flex size-5 items-center justify-center rounded-full border border-signal/70 bg-signal/10 text-signal shadow-sm">
                <ChevronRight
                  className={cn("size-3.5 transition-transform", profileOpen && "rotate-90")}
                />
              </span>
            </button>
          )}
        </h2>
        {offerRestore && (
          <div
            role="status"
            className="mt-3 rounded-lg border border-signal/40 bg-signal/10 p-3">
            <p className="text-sm font-medium text-foreground">
              Kaydedilmemiş değişikliklerin var
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Uygulama kapanmadan önce bu planda yaptığın düzenleme kaydedilmemişti.
            </p>
            <div className="mt-3 flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1 text-destructive"
                onClick={dropStoredDraft}>
                At
              </Button>
              <Button
                type="button"
                size="sm"
                className="flex-1"
                onClick={resumeStoredDraft}>
                Düzenlemeye devam et
              </Button>
            </div>
          </div>
        )}
        {plans.second && (
          <div className="mt-3">
            <SmoothPillTabs
              surface="page"
              value={String(activePlan)}
              onChange={(v: string) => {
                setConfirmingDelete(false);
                const slot = v === "2" ? 2 : 1;
                if (editing) leaveEdit(() => switchPlan(slot));
                else switchPlan(slot);
              }}
              items={[
                { value: "1", label: planNames[0] },
                { value: "2", label: planNames[1] ?? "Plan 2" },
              ]}
            />
          </div>
        )}
        {!profileBodyOpen && (
          <button
            ref={profileSummaryRef}
            type="button"
            aria-expanded={false}
            aria-controls="profile-body"
            onClick={() => setProfileOpen(true)}
            className="mt-2 block w-full truncate rounded px-1 text-left text-xs text-muted-foreground">
            {profileSummary}
          </button>
        )}
        <div
          id="profile-body"
          inert={!profileBodyOpen}
          className={cn(
            "grid transition-[grid-template-rows] duration-300 ease-out",
            profileBodyOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}>
          {/* The global :focus-visible outline sits 4px outside a control; the
              -mx-1/-mb-1 + px-1/pb-1 pair keeps it inside this clip. */}
          <div className="-mx-1 -mb-1 overflow-hidden">
            <div
              className={cn(
                "px-1 pb-1 transition-opacity duration-200",
                profileBodyOpen ? "opacity-100 delay-100" : "pointer-events-none opacity-0",
              )}>
              <div className="mt-3 space-y-2">
                {plans.second ? (
                  <>
                    {activePlan === 2 && (
                      <div>
                        <button
                          type="button"
                          disabled={editing || deletingPlan}
                          className="text-xs text-destructive underline disabled:opacity-50"
                          onClick={() => {
                            if (confirmingDelete) {
                              setConfirmingDelete(false);
                              void deleteSecondPlan();
                            } else {
                              setDeletePlanFailed(false);
                              setConfirmingDelete(true);
                            }
                          }}>
                          {confirmingDelete
                            ? "Silmek için tekrar dokun"
                            : "Bu planı sil"}
                        </button>
                        {deletePlanFailed && (
                          <p role="alert" className="mt-1 text-xs text-destructive">
                            Plan silinemedi. Bağlantını kontrol edip tekrar dene.
                          </p>
                        )}
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Alerjiler ve istemediğin besinler iki planda ortak.
                    </p>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={editing}
                      className="rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
                      onClick={addSecondPlan}>
                      İkinci plan ekle
                    </button>
                    <p className="text-xs text-muted-foreground">
                      Aynı bilgilerle başlar; hedefini ya da aktiviteni değiştirebilirsin.
                    </p>
                  </>
                )}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Field label="Plan adı">
                  <Input
                    className={cn("h-9 text-sm", LOCKED_FIELD_CLASS)}
                    maxLength={PLAN_NAME_MAX}
                    disabled={!editing}
                    value={shown.name}
                    onInput={(event: Event) =>
                      setDraftField("name", (event.target as HTMLInputElement).value)
                    }
                  />
                </Field>
                <Field label="Yaş (yıl)">
                  <NumberInput
                    className={cn("h-9 text-sm", LOCKED_FIELD_CLASS)}
                    disabled={!editing}
                    value={shown.ageYears}
                    onChange={value => setDraftField("ageYears", value)}
                  />
                </Field>
                <Field label="Boy (cm)">
                  <NumberInput
                    className={cn("h-9 text-sm", LOCKED_FIELD_CLASS)}
                    disabled={!editing}
                    value={shown.heightCm}
                    onChange={value => setDraftField("heightCm", value)}
                  />
                </Field>
                <Field label="Kilo (kg)">
                  <NumberInput
                    className={cn("h-9 text-sm", LOCKED_FIELD_CLASS)}
                    disabled={!editing}
                    value={shown.weightKg}
                    onChange={value => setDraftField("weightKg", value)}
                  />
                </Field>
              </div>
              <ScopeCheck
                checked={shownScope}
                disabled={!editing}
                onChange={value =>
                  setDraft(current => (current ? { ...current, scope: value } : current))
                }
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
                  onClick={() => setDefaultsExpanded(!defaultsExpanded)}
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
                            setDraftField(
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
                          onChange={value => setDraftField("waistCm", value || undefined)}
                        />
                      </Field>
                      <div
                        ref={el => {
                          sourceReferrerRefs.current["Günlük aktivite seviyesi"] = el;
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
                              setDraftField("activityDetail", start);
                              setDraftField(
                                "activity",
                                nearestActivityLevel(computeDetailedPal(start).totalPal),
                              );
                            } else {
                              setDraftField("activityDetail", null);
                              // Back to the level the saved plan showed, when it
                              // was on the dropdown.
                              if (!profile.activityDetail)
                                setDraftField("activity", profile.activity);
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
                              sourceReferrerRefs.current[DETAIL_SOURCE_FEATURE] = el;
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
                              onSourceBadgeClick={() => jumpToSource(DETAIL_SOURCE_FEATURE)}
                              onChange={next => {
                                setDraftField("activityDetail", next);
                                // Keep the stored level in step with the detail, so
                                // onboarding/old clients and the macro rules agree.
                                setDraftField(
                                  "activity",
                                  nearestActivityLevel(computeDetailedPal(next).totalPal),
                                );
                              }}
                            />
                            {shownTargets?.activityBreakdown && (
                              <ActivityBreakdownLine
                                breakdown={shownTargets.activityBreakdown}
                              />
                            )}
                          </div>
                        ) : (
                          <Field
                            label="Günlük aktivite"
                            sourceBadge={showSources ? "FAO 2004" : undefined}
                            onSourceBadgeClick={() =>
                              jumpToSource("Günlük aktivite seviyesi")
                            }
                            info={`${ACTIVITY_INFO_INTRO}\n\n${ACTIVITY_DESCRIPTIONS[shown.activity]}`}>
                            <Select
                              className={LOCKED_FIELD_CLASS}
                              disabled={!editing}
                              value={shown.activity}
                              onChange={event =>
                                setDraftField(
                                  "activity",
                                  (event.target as HTMLSelectElement)
                                    .value as typeof profile.activity,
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
                          jumpToSource("Bazal metabolizma, koruma ve hedef kalorisi")
                        }>
                        <Select
                          className={LOCKED_FIELD_CLASS}
                          disabled={!editing}
                          value={shown.goal}
                          onChange={event =>
                            setDraftField(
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
              {editing && draftErrors.length > 0 && (
                <ul role="alert" className="mt-3 space-y-0.5 text-xs text-signal">
                  {draftErrors.map(error => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              )}
              {editing && confirmingOverwrite && replaced && (
                <div
                  ref={revealOnMount}
                  role="alert"
                  className="mt-3 rounded-lg border border-border bg-card p-3">
                  <p className="text-sm">
                    Bugün için {formatMeasure(replaced.weightKg)} kg kaydın var. Üzerine
                    yazılsın mı? Eski kayıt silinir.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      onClick={() => setConfirmingOverwrite(false)}>
                      Vazgeç
                    </Button>
                    <Button
                      type="button"
                      className="flex-1"
                      onClick={() => {
                        saveDraft();
                        backEntry.drop();
                      }}>
                      Üzerine yaz
                    </Button>
                  </div>
                </div>
              )}
              {editing && !(confirmingOverwrite && replaced) && (
                <div className="mt-3 flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      closeDraft();
                      backEntry.drop();
                    }}>
                    Vazgeç
                  </Button>
                  <Button
                    type="button"
                    className="flex-1"
                    disabled={draftErrors.length > 0}
                    onClick={() => {
                      // Replacing today's entry is asked first, as in the
                      // entry sheet.
                      if (replaced) {
                        setConfirmingOverwrite(true);
                        return;
                      }
                      saveDraft();
                      backEntry.drop();
                    }}>
                    Kaydet
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {userId && !editing && (
        <WeightLogCard
          key={`${activePlan}-${weightLogVersion}`}
          plan={activePlan}
          planWeightKg={profile.weightKg}
          onMeasured={(weightKg, waistCm) =>
            applyPlanMeasurement(activePlan, weightKg, waistCm)
          }
          onEntries={entries => setLoggedEntries({ plan: activePlan, entries })}
        />
      )}

      {userId && !editing && (
        <WorkoutNotebookCard key={activePlan} userId={userId} plan={activePlan} />
      )}

      <section className="rounded-lg border border-border p-3">
        <DropdownChevronButton
          label="Önerilmesin"
          isOpen={excludeExpanded}
          onClick={() => setExcludeExpanded(!excludeExpanded)}
        />
        <div
          className={cn(
            "grid transition-[grid-template-rows] duration-300 ease-out",
            excludeExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}>
          <div className="overflow-hidden">
            <div
              className={cn(
                "transition-opacity duration-200",
                excludeExpanded ? "opacity-100 delay-100" : "pointer-events-none opacity-0",
              )}>
              <p className="mt-1 text-xs text-muted-foreground">
                Besini işaretle ve nedenini seç — öneriler buna göre değişir: alerji
                ve emin olmadığın besinler önerilerden tamamen çıkarılır, hassasiyet
                daha az önerilir, sevmediğin besinler önerilmez.
              </p>
              {!pendingFood && (
                <Input
                  ref={excludeInputRef}
                  className="mt-2"
                  placeholder="Besin ara..."
                  value={excludeQuery}
                  onInput={(event: Event) =>
                    setExcludeQuery((event.target as HTMLInputElement).value)
                  }
                />
              )}
              {!pendingFood && excludeQuery.trim() && excludeMatches.length > 0 && (
                <ul
                  ref={excludeResultsRef}
                  className="mt-1 divide-y divide-border rounded-md border border-border">
                  {excludeMatches.map(f => (
                    <li key={f.name_tr}>
                      <button
                        type="button"
                        className="w-full px-2 py-1.5 text-left text-sm hover:bg-muted active:bg-muted"
                        onClick={() => setPendingFood(f)}>
                        {f.name_tr}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!pendingFood && !excludeQuery.trim() && browsableGroups.length > 0 && (
                <div className="mt-2 max-h-72 overflow-y-auto rounded-md border border-border">
                  {browsableGroups.map(({ category, rows }) => (
                    <div key={category.id}>
                      <p className="ledger sticky top-0 bg-background px-2 py-1 text-xs uppercase tracking-widest text-muted-foreground">
                        {category.label}
                      </p>
                      <ul className="divide-y divide-border">
                        {rows.map(f => (
                          <li key={f.name_tr}>
                            <button
                              type="button"
                              className="w-full px-2 py-1.5 text-left text-sm hover:bg-muted active:bg-muted"
                              onClick={() => setPendingFood(f)}>
                              {f.name_tr}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            {pendingFood && (
              <div className="mt-2 rounded-md border border-border p-2">
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {pendingFood.name_tr}
                  </span>{" "}
                  — nedeni ne?
                </p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {REASON_OPTIONS.map(opt => (
                    <ReasonButton
                      key={opt.value}
                      label={opt.label}
                      onClick={() =>
                        // Prefer the stable food_id over the mutable name_tr so
                        // this new entry survives a future rename (Canonical
                        // Food Identity decision 6); pendingFood is only ever
                        // set from a resolved catalog row, so name_tr is always
                        // a safe fallback for anything pre-migration.
                        addExclusion(pendingFood.food_id ?? pendingFood.name_tr, opt.value)
                      }
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPendingFood(null)}
                  className="mt-2 text-xs text-muted-foreground underline underline-offset-2">
                  Vazgeç
                </button>
              </div>
            )}

            {unclassifiedExclusions.length > 0 && (
              <div className="mt-3 space-y-2 rounded-md border border-signal/40 bg-signal/5 p-2">
                <p className="text-xs font-medium text-foreground">
                  Bu besinlerin nedeni hiç seçilmemiş — lütfen seç:
                </p>
                {unclassifiedExclusions.map(e => (
                  <div key={e.foodId} className="space-y-1">
                    <p className="text-xs">{displayNameForFoodId(e.foodId)}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {REASON_OPTIONS.map(opt => (
                        <ReasonButton
                          key={opt.value}
                          small
                          label={opt.label}
                          onClick={() => reclassifyExclusion(e.foodId, opt.value)}
                        />
                      ))}
                      <button
                        type="button"
                        onClick={() => removeExclusion(e.foodId)}
                        aria-label={`${displayNameForFoodId(e.foodId)} hariç tutmayı kaldır`}
                        className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent active:bg-accent">
                        Kaldır
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {classifiedExclusions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {classifiedExclusions.map(e => (
                  <span
                    key={e.foodId}
                    className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
                    {displayNameForFoodId(e.foodId)}
                    <span className="text-[0.65rem] uppercase tracking-wide text-muted-foreground">
                      {REASON_LABEL_SHORT[e.reason]}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeExclusion(e.foodId)}
                      aria-label={`${displayNameForFoodId(e.foodId)} hariç tutmayı kaldır`}
                      className="text-muted-foreground">
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {hasClinicalAdjacentExclusion && (
              <p className="mt-2 text-xs text-signal">
                Bu uygulama tıbbi bir alerji kontrolü yapmaz. Ciddi bir alerjin ya
                da hassasiyetin varsa etiketleri her zaman kontrol et ve gerekiyorsa
                bir sağlık uzmanına danış.
              </p>
            )}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border p-3">
        <DropdownChevronButton
          label="Alerjen grubu hariç tut"
          isOpen={allergenExpanded}
          onClick={() => setAllergenExpanded(!allergenExpanded)}
        />
        <div
          className={cn(
            "grid transition-[grid-template-rows] duration-300 ease-out",
            allergenExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}>
          <div className="overflow-hidden">
            <div
              className={cn(
                "transition-opacity duration-200",
                allergenExpanded ? "opacity-100 delay-100" : "pointer-events-none opacity-0",
              )}>
              <p className="mt-1 text-xs text-muted-foreground">
                Belirli bir besin yerine bütün bir alerjen grubunu (ör. "sert kabuklu
                yemişler") hariç tutabilirsin — Türkiye/AB'nin 14 alerjen grubuna
                göre. Bu, tek bir besini hariç tutmaktan farklıdır: grup eşleşmesi
                bilinmeyen (henüz değerlendirilmemiş) bir besin de, alerji/emin
                değilim nedeniyle hariç tutulmuş bir grup için önerilerden çıkarılır —
                güvenlik için, veri eksikliği asla "güvenli" sayılmaz.
              </p>
              {!pendingAllergenClass && availableAllergenClasses.length > 0 && (
                <ul className="mt-2 divide-y divide-border rounded-md border border-border">
                  {availableAllergenClasses.map(id => (
                    <li key={id}>
                      <button
                        type="button"
                        className="w-full px-2 py-1.5 text-left text-sm hover:bg-muted active:bg-muted"
                        onClick={() => setPendingAllergenClass(id)}>
                        {ALLERGEN_CLASS_LABEL_TR[id]}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {pendingAllergenClass && (
                <div className="mt-2 rounded-md border border-border p-2">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {ALLERGEN_CLASS_LABEL_TR[pendingAllergenClass]}
                    </span>{" "}
                    — nedeni ne?
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {REASON_OPTIONS.map(opt => (
                      <ReasonButton
                        key={opt.value}
                        label={opt.label}
                        onClick={() =>
                          addAllergenExclusion(pendingAllergenClass, opt.value)
                        }
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingAllergenClass(null)}
                    className="mt-2 text-xs text-muted-foreground underline underline-offset-2">
                    Vazgeç
                  </button>
                </div>
              )}
              {profile.allergenExclusions.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {profile.allergenExclusions.map(e => (
                    <span
                      key={e.allergenClass}
                      className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
                      {ALLERGEN_CLASS_LABEL_TR[e.allergenClass]}
                      <span className="text-[0.65rem] uppercase tracking-wide text-muted-foreground">
                        {REASON_LABEL_SHORT[e.reason]}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeAllergenExclusion(e.allergenClass)}
                        aria-label={`${ALLERGEN_CLASS_LABEL_TR[e.allergenClass]} hariç tutmayı kaldır`}
                        className="text-muted-foreground">
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {shownScope && (
        <section className="rounded-lg border border-border p-3 text-sm">
          <h2 className="font-semibold">Günlük hedeflerin</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {OUT_OF_SCOPE_MESSAGE}
          </p>
        </section>
      )}

      {shownTargets && !shownScope && (
        <TargetSummary
          targets={shownTargets}
          activity={
            shownTargets.activityBreakdown
              ? `Aktivite katsayısı ${formatPal(shownTargets.activityBreakdown.totalPal)}`
              : activityLabel(shown.activity)
          }
          activityBadge={
            shownTargets.activityBreakdown
              ? { label: "Krause s. 25", feature: DETAIL_SOURCE_FEATURE }
              : { label: "FAO 2004", feature: "Günlük aktivite seviyesi" }
          }
          showSources={showSources}
          highlightedTarget={highlightedTarget}
          onJumpToSource={jumpToSource}
          highlightedReferrer={highlightedReferrer}
          registerRef={(label, el) => {
            targetCardRefs.current[label] = el;
          }}
          registerReferrerRef={(feature, el) => {
            sourceReferrerRefs.current[feature] = el;
          }}
        />
      )}

      <div className="space-y-1 px-1 text-xs text-muted-foreground">
        {shownTargets && !shownScope && <p>{TARGET_ESTIMATE_NOTE}</p>}
        <p>{RED_FLAG_NOTE}</p>
      </div>

      <div className="glow-signal rounded-lg">
        <details
          open={howOpen}
          onToggle={event => {
            // Native toggles not started by the summary click below (e.g.
            // find-in-page opening it) still land here.
            const opened = (event.target as HTMLDetailsElement).open;
            if (opened === howOpen) return;
            setHowOpen(opened);
            howDetails.onToggle(opened);
          }}
          className={cn(
            "group rounded-lg",
            howOpen && howDetails.settled
              ? "gradient-edge-flow p-px"
              : "border-signal-solid",
          )}>
          <summary
            ref={howDetails.ref}
            // The summary drives the state itself, so the animated gradient
            // edge is swapped for the plain border in the same frame the
            // close starts. Left to the native toggle event (which fires a
            // task later), the closing panel faded out over that gradient
            // and the whole card flashed red.
            onClick={event => {
              event.preventDefault();
              const opened = !howOpen;
              setHowOpen(opened);
              howDetails.onToggle(opened);
            }}
            onPointerDown={event => flashPress(event.currentTarget)}
            onPointerCancel={event => cancelPress(event.currentTarget)}
            className={`flex cursor-pointer list-none items-center justify-between bg-background p-3 text-sm font-semibold ${
              howOpen
                ? "rounded-t-[calc(0.5rem-1px)]"
                : "rounded-[calc(0.5rem-1px)]"
            }`}>
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="flex size-5 shrink-0 items-center justify-center rounded-full border border-signal/70 bg-signal/10 font-serif text-xs font-bold italic leading-none text-signal shadow-sm">
                i
              </span>
              Nasıl hesaplanıyor?
            </span>
            <span
              aria-hidden="true"
              className="relative inline-flex items-center">
              <span className="h-5 w-9 rounded-full bg-signal/10 transition-colors group-open:bg-signal" />
              <span className="pointer-events-none absolute left-0.5 size-4 rounded-full bg-background shadow transition-transform group-open:translate-x-4" />
            </span>
          </summary>
          <div className="space-y-2 rounded-b-[calc(0.5rem-1px)] bg-background px-3 pb-3 text-xs text-muted-foreground">
            <ul className="space-y-2.5">
              <li>
                <span className="font-medium text-foreground">
                  Bazal metabolizma (BMR):
                </span>{" "}
                Mifflin-St Jeor formülü — 9.99×Kilo + 6.25×Boy − 4.92×Yaş, artı
                denklem seçimine göre erkek katsayısı (+5) ya da kadın katsayısı
                (−161).
                <div className="mt-1 flex flex-wrap gap-1">
                  <SourceBadgeLink
                    label="Endotext"
                    feature="Bazal metabolizma, koruma ve hedef kalorisi"
                    onJump={jumpToSource}
                  />
                </div>
              </li>
              <li>
                <span className="font-medium text-foreground">
                  Koruma kalorisi:
                </span>{" "}
                BMR × aktivite katsayısı — Hareketsiz için 1.4, Az aktif 1.55,
                Orta aktif 1.7, Aktif 1.9, Çok aktif 2.1 ("Günlük aktivite"
                seçimine göre).
                <div className="mt-1 flex flex-wrap gap-1">
                  <SourceBadgeLink
                    label="Endotext"
                    feature="Bazal metabolizma, koruma ve hedef kalorisi"
                    onJump={jumpToSource}
                  />
                  <SourceBadgeLink
                    label="FAO 2004"
                    feature="Günlük aktivite seviyesi"
                    onJump={jumpToSource}
                  />
                  <TargetBadgeLink label="Koruma" onJump={jumpToTarget} />
                </div>
              </li>
              <li>
                <span className="font-medium text-foreground">
                  Ayrıntılı yol (Sporlarımı gir):
                </span>{" "}
                aktivite katsayısı 1,1 (bazal metabolizma + sindirim payı) +
                sporsuz günün artışı + sporların artışı. Spor artışı = saatlik
                artış × haftalık saat ÷ 7. Günlük işlerin ve sporların saatlik
                artışları Krause'un tablolarından; sporsuz gün seçeneklerindeki
                saat dağılımları ve Ek 10'daki kalorilerin bu artışa çevrilmesi
                (0,057 × (MET − 1), kitabın kendi tablosundan türetilmiş oran)
                bizim varsayımımızdır. Krause'un yöntemi kendi enerji
                denklemi içindir; burada Mifflin-St Jeor BMR ile çarpılması bir
                yaklaşımdır. Protein ve karbonhidrat kuralları, toplam katsayıya
                en yakın seviyeye göre uygulanır.
                <div className="mt-1 flex flex-wrap gap-1">
                  <SourceBadgeLink
                    label="Krause s. 24"
                    feature={DETAIL_SOURCE_FEATURE}
                    onJump={jumpToSource}
                  />
                  <SourceBadgeLink
                    label="Krause s. 25"
                    feature={DETAIL_SOURCE_FEATURE}
                    onJump={jumpToSource}
                  />
                  <SourceBadgeLink
                    label="Krause Ek 10"
                    feature={DETAIL_SOURCE_FEATURE}
                    onJump={jumpToSource}
                  />
                  <TargetBadgeLink label="Koruma" onJump={jumpToTarget} />
                </div>
              </li>
              <li>
                <span className="font-medium text-foreground">
                  Günlük enerji hedefi:
                </span>{" "}
                Kademeli kilo kaybında koruma −400 kcal, kilo alma/performansta
                +250 kcal; kilomu korumak seçiliyse değişmez. Hedef hiçbir zaman
                1200 kcal'in altına inmez.
                <div className="mt-1 flex flex-wrap gap-1">
                  <TargetBadgeLink
                    label="Günlük enerji"
                    onJump={jumpToTarget}
                  />
                </div>
              </li>
              <li>
                <span className="font-medium text-foreground">
                  Protein / Yağ / Karbonhidrat / Lif aralıkları:
                </span>{" "}
                yağ hedef kalorinin %20-35'i; karbonhidrat, aktivite seviyesine
                göre kilo başına 3-12g (kalori hedefinden bağımsız); protein
                kilo başına 1.2g (temel), 1.6g (aktif/çok aktif ya da kilo
                alma hedefinde) veya 2.0g (kilo verme hedefinde, kas kütlesini
                korumak için); lif her 1000 kcal için ~14g.
                <div className="mt-1 flex flex-wrap gap-1">
                  <SourceBadgeLink
                    label="DRI"
                    feature="Protein, yağ, karbonhidrat ve lif aralıkları"
                    onJump={jumpToSource}
                  />
                  <SourceBadgeLink
                    label="Hector 2018"
                    feature="Protein, yağ, karbonhidrat ve lif aralıkları"
                    onJump={jumpToSource}
                  />
                  <SourceBadgeLink
                    label="ACSM 2016"
                    feature="Protein, yağ, karbonhidrat ve lif aralıkları"
                    onJump={jumpToSource}
                  />
                  <TargetBadgeLink label="Protein" onJump={jumpToTarget} />
                  <TargetBadgeLink label="Yağ" onJump={jumpToTarget} />
                  <TargetBadgeLink
                    label="Karbonhidrat"
                    onJump={jumpToTarget}
                  />
                  <TargetBadgeLink label="Lif" onJump={jumpToTarget} />
                </div>
              </li>
            </ul>
            <p>
              Bu sonuçlar klinik ölçüm veya tıbbi tavsiye değildir. İlaç, kronik
              hastalık, gebelik, emzirme veya yeme bozukluğu durumlarında
              diyetisyen ya da hekimle görüş.
            </p>

          </div>
        </details>
      </div>

      <div className="glow-signal rounded-lg">
        <details
          open={showSources}
          onToggle={event => {
            // Native toggles not started by the summary click below (e.g.
            // find-in-page opening it) still land here.
            const opened = (event.target as HTMLDetailsElement).open;
            if (opened === showSources) return;
            setShowSources(opened);
            sourcesDetails.onToggle(opened);
          }}
          className={cn(
            "group rounded-lg",
            showSources && sourcesDetails.settled
              ? "gradient-edge-flow p-px"
              : "border-signal-solid",
          )}>
          <summary
            ref={sourcesDetails.ref}
            // The summary drives the state itself, so the animated gradient
            // edge is swapped for the plain border in the same frame the
            // close starts. Left to the native toggle event (which fires a
            // task later), the closing panel faded out over that gradient
            // and the whole card flashed red.
            onClick={event => {
              event.preventDefault();
              const opened = !showSources;
              setShowSources(opened);
              sourcesDetails.onToggle(opened);
            }}
            onPointerDown={event => flashPress(event.currentTarget)}
            onPointerCancel={event => cancelPress(event.currentTarget)}
            className={`flex cursor-pointer list-none items-center justify-between bg-background p-3 text-sm font-semibold ${
              showSources
                ? "rounded-t-[calc(0.5rem-1px)]"
                : "rounded-[calc(0.5rem-1px)]"
            }`}>
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="flex size-5 shrink-0 items-center justify-center rounded-full border border-signal/70 bg-signal/10 text-signal shadow-sm">
                <BookOpen className="size-3" />
              </span>
              Kaynakları göster
            </span>
            <span
              aria-hidden="true"
              className="relative inline-flex items-center">
              <span className="h-5 w-9 rounded-full bg-signal/10 transition-colors group-open:bg-signal" />
              <span className="pointer-events-none absolute left-0.5 size-4 rounded-full bg-background shadow transition-transform group-open:translate-x-4" />
            </span>
          </summary>
          <div className="rounded-b-[calc(0.5rem-1px)] bg-background px-3 pb-3">
            <SourceMap
              highlightedGroup={highlightedGroup}
              registerRef={(feature, el) => {
                sourceGroupRefs.current[feature] = el;
              }}
              onJumpToReferrer={jumpToSourceReferrer}
            />
          </div>
        </details>
      </div>
    </div>
  );
}

function roundTo10(kcal: number): number {
  return Math.round(kcal / 10) * 10;
}

// "Günlük yaşam 1,34 + spor 0,18 = 1,51 · Spor: günde yaklaşık 280 kcal";
// with no sport rows only the daily-life PAL.
function ActivityBreakdownLine({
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

function ReasonButton({
  label,
  onClick,
  small,
}: {
  label: string;
  onClick: () => void;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-md border border-border text-left transition-colors hover:bg-accent active:bg-accent",
        small ? "px-2 py-1 text-xs" : "px-3 py-2 text-sm",
      )}>
      {label}
    </button>
  );
}

function TargetSummary({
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

function SourceMap({
  highlightedGroup,
  registerRef,
  onJumpToReferrer,
}: {
  highlightedGroup: string | null;
  registerRef: (feature: string, el: HTMLDivElement | null) => void;
  onJumpToReferrer: (feature: string) => void;
}) {
  return (
    <div className="space-y-4 border-t border-border pt-3 text-xs">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <BookOpen className="size-4" /> Özellik kaynakları
      </div>
      {SOURCE_GROUPS.map(group => (
        <div
          key={group.feature}
          ref={el => registerRef(group.feature, el)}
          className={cn(
            "rounded-md border-t border-border pt-2 transition-colors duration-700",
            highlightedGroup === group.feature &&
              "jump-star border-t-transparent bg-signal/10 ring-1 ring-signal/40",
          )}>
          <p className="font-medium text-foreground">{group.feature}</p>
          <div className="mt-2 space-y-1.5">
            {group.sources.map(source => {
              const hasExactReferrer =
                REFERRER_EXACT_BADGES[group.feature]?.has(source.badge) ??
                false;
              return (
                <div
                  key={`${group.feature}-${source.badge}-${source.label}`}
                  className="flex overflow-hidden rounded-md border border-signal/70 shadow-sm">
                  {/* Left: jumps back up the page to where this source is
                      cited — same outlined/tinted weight as the citation
                      badges everywhere else (this is still a citation badge,
                      not a target-value one), separated from the right side
                      by a divider since both segments now share a
                      background. Disabled (not just hidden) when this exact
                      badge has no genuine anchor elsewhere on the page — see
                      REFERRER_EXACT_BADGES — so a click never lands somewhere
                      that doesn't actually show it. */}
                  {hasExactReferrer ? (
                    <button
                      type="button"
                      onClick={() => onJumpToReferrer(group.feature)}
                      title="Sayfada nerede kullanıldığını göster"
                      className="flex shrink-0 items-center border-r border-signal/70 bg-signal/10 px-1.5 py-1.5 text-[0.62rem] font-semibold uppercase tracking-wide text-signal transition-colors hover:bg-signal/20 active:bg-signal/20">
                      {source.badge}
                    </button>
                  ) : (
                    <span className="flex shrink-0 items-center border-r border-border bg-muted px-1.5 py-1.5 text-[0.62rem] font-semibold uppercase tracking-wide text-muted-foreground">
                      {source.badge}
                    </span>
                  )}
                  {/* Right: opens the actual citation — lighter background
                      than the left's page-nav segment (bg-signal/10) so the
                      two actions read as visually distinct at a glance, not
                      just via the divider and font weight. */}
                  {source.href ? (
                    <a
                      className="flex flex-1 items-center gap-1.5 bg-background px-1.5 py-1.5 text-foreground/80 transition-colors hover:bg-signal/10 hover:text-signal active:bg-signal/10 active:text-signal"
                      href={source.href}
                      target="_blank"
                      rel="noreferrer">
                      <span className="flex-1">{source.label}</span>
                      <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
                    </a>
                  ) : (
                    // A book citation: no single linkable page, so this
                    // renders as plain text instead of a link — no
                    // ExternalLink icon, which would promise a tap target
                    // that isn't there.
                    <span className="flex flex-1 items-center bg-background px-1.5 py-1.5 text-foreground/80">
                      {source.label}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// Same look as SourceBadge, but a clickable jump to that citation's entry in
// "Kaynakları göster" — used inline in "Nasıl hesaplanıyor?" so a formula
// claim visibly traces back to a real source instead of a bare parenthetical
// like "(DRI)".
function SourceBadgeLink({
  label,
  feature,
  onJump,
}: {
  label: string;
  feature: string;
  onJump: (feature: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onJump(feature)}
      className="inline-flex shrink-0 items-center rounded border border-signal/70 bg-signal/10 px-1.5 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-signal shadow-sm transition-colors hover:bg-signal/20 active:bg-signal/20">
      {label}
    </button>
  );
}

// Same jump-badge idea as SourceBadgeLink, but pointing the other way: up to
// the actual value in "Günlük hedeflerin" that this formula line produces,
// instead of down to a citation. The app's palette has exactly one accent
// (--color-signal) — introducing a second hue for "the other kind of link"
// would break that, and the one spare token that looks like a second color
// (--color-secondary) is actually a near-background neutral, illegible here.
// So this stays signal-colored but *filled* (solid bg, white text) instead
// of SourceBadgeLink's outlined/tinted style — a different weight, not a
// different hue, so it's still visually distinct if a source highlight is
// fading at the same time.
function TargetBadgeLink({
  label,
  onJump,
}: {
  label: string;
  onJump: (label: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onJump(label)}
      className="inline-flex shrink-0 items-center rounded border border-signal bg-signal px-1.5 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-white shadow-sm transition-colors hover:bg-signal/90 active:bg-signal/90">
      ↑ {label}
    </button>
  );
}
