import { BookOpen, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SmoothPillTabs } from "@/components/ui/smooth-pill";
import { formatPal } from "@/lib/activityEnergy";
import {
  activityLabel,
  calculateTargets,
  validateProfile,
  type PersonalProfile,
  type PlanBody,
} from "@/lib/mealPersonalization";
import { useMealPersonalization } from "@/hooks/useMealPersonalization";
import { useScopeAttestation } from "@/hooks/useScopeAttestation";
import { OUT_OF_SCOPE_MESSAGE, RED_FLAG_NOTE, TARGET_ESTIMATE_NOTE } from "@/lib/safetyCopy";
import { useDetailsTransition } from "@/hooks/useDetailsTransition";
import { cn } from "@/lib/utils";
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
import { SourceMap, SourceBadgeLink, DETAIL_SOURCE_FEATURE } from "@/components/PlanSources";
import { TargetSummary } from "@/components/PlanTargets";
import { PlanExclusions } from "@/components/PlanExclusions";
import { PlanProfileFields, GOAL_LABELS } from "@/components/PlanProfileFields";
import { PlanDisclosure } from "@/components/PlanDisclosure";
import { PlanCalculationNotes } from "@/components/PlanCalculationNotes";

type Props = { userId: string | null };

// Past the profile save's 600 ms debounce plus a round trip (see saveDraft).
const ENTRY_RETRY_DELAY_MS = 1500;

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

  // Open by default (unlike excludeExpanded/allergenExpanded above) since
  // these are the profile fields most likely to need correcting right away
  // — the onboarding wizard never asks for equation/waist/activity/goal, so
  // they start out as guesses, not something to tuck away by default.
  const [defaultsExpanded, setDefaultsExpanded] = useState(true);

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
              <PlanProfileFields
                shown={shown}
                saved={profile}
                shownScope={shownScope}
                activityBreakdown={shownTargets?.activityBreakdown}
                editing={editing}
                onField={setDraftField}
                onScope={value =>
                  setDraft(current => (current ? { ...current, scope: value } : current))
                }
                defaultsExpanded={defaultsExpanded}
                onDefaultsExpanded={setDefaultsExpanded}
                showSources={showSources}
                onJumpToSource={jumpToSource}
                highlightedReferrer={highlightedReferrer}
                registerReferrerRef={(feature, el) => {
                  sourceReferrerRefs.current[feature] = el;
                }}
              />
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

      <PlanExclusions profile={profile} update={update} onJumpToSource={jumpToSource} />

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

      <PlanCalculationNotes onJumpToSource={jumpToSource} onJumpToTarget={jumpToTarget} />

      <PlanDisclosure
        title="Kaynakları göster"
        icon={<BookOpen className="size-3" />}
        open={showSources}
        onOpenChange={setShowSources}
        transition={sourcesDetails}>
        <SourceMap
          highlightedGroup={highlightedGroup}
          registerRef={(feature, el) => {
            sourceGroupRefs.current[feature] = el;
          }}
          onJumpToReferrer={jumpToSourceReferrer}
        />
      </PlanDisclosure>
    </div>
  );
}
