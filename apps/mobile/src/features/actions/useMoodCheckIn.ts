import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard } from 'react-native';
import { useCheckInTrace } from '../agent/inspectSession';
import { confirmRatingEntry, listRatingEntries, saveRatingEntryDraft } from './actionsApi';
import type { RatingAction, RatingEntry, RatingEntryValues } from './actionTypes';
import { useMoodPreparation } from './MoodOpeningCard';
import { moodRatingQuestion } from './moodPreparationDomain';
import { moodReflectionKey } from './moodReflectionDomain';
import { useMoodSummary } from './MoodConversationSummary';
import { cleanMoodValues, MEASUREMENTS, MoodDraftWriter, moodSteps, skipMoodStep, type MoodStep } from './moodWizardDomain';
import { dayKeyAtCapturedOffset } from './ratingDomain';
import { moodCrisisSupport, type CrisisSupport } from '../shell/crisisActions';

/** The captured time as a UTC date, so its parts read as they did on the person's own clock. */
export function capturedDate(values: RatingEntryValues) {
  return new Date(Date.parse(values.entry_time) + values.timezone_offset_minutes * 60_000);
}

const describeError = (cause: unknown) => cause instanceof Error ? cause.message : 'Could not save. Your answers are still here. Please retry.';

/**
 * One mood check-in: its steps, its autosaved draft and its confirmation. The guided screen and the chat are two
 * views of this, so an entry is prepared, saved and confirmed the same way in both.
 */
export function useMoodCheckIn({ action, draft, onClose }: {
  action: RatingAction; draft: RatingEntry;
  /** Called with the saved record after a confirmation, and with nothing when a draft was put away. */
  onClose: (saved?: RatingEntry) => void;
}) {
  const entryId = draft.id;
  useCheckInTrace(action.id, entryId);
  const adaptive = draft.adaptive === true;
  const pastRatings = adaptive && (draft.values.current_step === 'reflection' || draft.values.current_step === 'review');
  const lastRatingStep = action.settings.what_to_record.some(item => item !== 'mood') ? 'additional_ratings' : 'mood';
  const [reviewBack, setReviewBack] = useState<MoodStep>(() =>
    draft.ai_reflection || draft.values.reflection_answers?.length ? 'reflection' : lastRatingStep);
  const [values, setValues] = useState<RatingEntryValues>(() => cleanMoodValues({ ...draft.values, current_step: draft.values.current_step ?? 'mood' }));
  const { preparation, retryPreparation } = useMoodPreparation(action.id, draft, !pastRatings || values.current_step === 'mood');
  const [continueWithoutAI, setContinueWithoutAI] = useState(false);
  const prepared = preparation?.status === 'ready' || continueWithoutAI || (adaptive && values.current_step !== 'mood');
  const zone = draft.check_in_time_zone ?? action.settings.preferred_time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const ratingPrompt = moodRatingQuestion(adaptive ? preparation?.opening?.reflection_prompt : null,
    values.relevant_date, zone, 'How do you feel today?');
  const [writer] = useState(() => new MoodDraftWriter({
    save: (answer, expectedRevision, signal) => saveRatingEntryDraft({ actionId: action.id, entryId, values: answer, expectedRevision, signal }),
    confirm: (answer, expectedRevision) => confirmRatingEntry({ actionId: action.id, entryId, values: answer, expectedRevision }),
    load: async signal => (await listRatingEntries(action.id, { signal })).find(entry => entry.id === entryId),
  }, draft));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmAttempted, setConfirmAttempted] = useState(false);
  const operation = useRef(false);
  const latest = useRef(values);
  useEffect(() => { latest.current = values; }, [values]);
  const steps = moodSteps(action.settings.what_to_record, values, adaptive);
  const step = steps.includes(values.current_step ?? 'mood') ? values.current_step ?? 'mood' : adaptive ? 'mood' : 'feelings';
  const stepIndex = steps.indexOf(step);
  const reflectionKey = moodReflectionKey(values);
  const initialReflection = reflectionKey === moodReflectionKey(draft.values) ? draft.ai_reflection : null;
  const [acknowledgedOpening, setAcknowledgedOpening] = useState<string>();
  const [acknowledgedReview, setAcknowledgedReview] = useState<{ key: string; kind: CrisisSupport['kind'] }>();
  const openingSupport = moodCrisisSupport(preparation?.support, preparation?.opening?.introduction);
  const openingCrisis = preparation?.generation_id !== acknowledgedOpening ? openingSupport : null;
  const cachedReflectionSupport = moodCrisisSupport(initialReflection?.support, initialReflection?.reply?.text);
  const review = useMoodSummary({
    draft, values, writer, enabled: step === 'review' && !openingCrisis && !confirmAttempted, allowAI: !continueWithoutAI,
  });
  const reviewSupport = step === 'review' ? review.support ?? cachedReflectionSupport : null;
  const reviewCrisis = reviewSupport &&
    !(acknowledgedReview?.key === review.key && acknowledgedReview.kind === reviewSupport.kind) ? reviewSupport : null;
  const interruption = openingCrisis ?? reviewCrisis;
  const missingMood = values.mood_value === null && !values.mood_label?.trim();
  const hasAnswers = !missingMood || Boolean(values.context?.trim() || values.feelings?.length || values.custom_feeling?.trim() ||
    values.thoughts?.trim() || values.actions_taken?.trim() || values.reflection_answers?.length || values.reflection_draft?.trim() ||
    MEASUREMENTS.some(({ field }) => values[field] != null));

  useEffect(() => {
    if (busy || confirmAttempted) return;
    const autosave = new AbortController();
    const timeout = setTimeout(() => {
      void writer.save(values, autosave.signal).then(() => { if (!autosave.signal.aborted) setError(null); })
        .catch(cause => { if (!autosave.signal.aborted) setError(describeError(cause)); });
    }, 350);
    return () => { autosave.abort(); clearTimeout(timeout); };
  }, [values, writer, busy, confirmAttempted]);

  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active' && !confirmAttempted) {
        void writer.save(latest.current).catch(cause => setError(describeError(cause)));
      }
    });
    return () => listener.remove();
  }, [writer, confirmAttempted]);

  function update(patch: Partial<RatingEntryValues>) {
    setValues(current => {
      const next = { ...current, ...patch };
      if (!next.feelings?.length && !next.custom_feeling?.trim()) next.feeling_intensity = null;
      return next;
    });
  }
  function move(nextStep: MoodStep, source = values) { Keyboard.dismiss(); setValues({ ...source, current_step: nextStep }); }
  function back() { move(adaptive && step === 'review' ? reviewBack : steps[stepIndex - 1] ?? 'mood'); }
  function reviewFrom(origin: MoodStep, source: RatingEntryValues) {
    setReviewBack(origin);
    move('review', source);
  }
  function acknowledgeReview(support: CrisisSupport) {
    setAcknowledgedReview({ key: review.key, kind: support.kind });
  }
  function acknowledgeInterruption() {
    if (openingCrisis) setAcknowledgedOpening(preparation?.generation_id);
    else if (reviewCrisis) acknowledgeReview(reviewCrisis);
  }
  function next(skip = false) {
    const nextValues = skip ? skipMoodStep(values, step) : values;
    const nextSteps = moodSteps(action.settings.what_to_record, nextValues, adaptive);
    move(nextSteps[nextSteps.indexOf(step) + 1] ?? 'review', nextValues);
  }
  /** Moves the entry to another date and time. Resolves to what is wrong with them, or null once they are used. */
  async function changeDate(dateInput: string, timeInput: string): Promise<string | null> {
    const matchDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput);
    const matchTime = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeInput);
    if (!matchDate || !matchTime) return 'Use YYYY-MM-DD and HH:MM.';
    const year = Number(matchDate[1]); const month = Number(matchDate[2]); const day = Number(matchDate[3]);
    const date = new Date(year, month - 1, day, Number(matchTime[1]), Number(matchTime[2]));
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return 'Choose a valid date and time.';
    const offset = -date.getTimezoneOffset();
    const dayKey = dayKeyAtCapturedOffset(date.toISOString(), offset);
    const dated = { ...values, entry_time: date.toISOString(), timezone_offset_minutes: offset, day_key: dayKey, relevant_date: dayKey };
    if (adaptive && dayKey !== values.relevant_date) {
      if (operation.current) return null;
      operation.current = true;
      setBusy(true);
      try {
        await writer.save(dated);
        setContinueWithoutAI(false);
        retryPreparation();
      } catch (cause) {
        return describeError(cause);
      } finally {
        operation.current = false;
        setBusy(false);
      }
    }
    setValues(dated);
    return null;
  }
  async function finish(confirm: boolean) {
    if (operation.current || (confirm && (interruption || review.pending))) return;
    operation.current = true;
    setBusy(true); setError(null);
    try {
      const finalValues = adaptive && confirm
        ? { ...values, session_note_draft: null }
        : values;
      await writer.save(finalValues);
      let saved: RatingEntry | undefined;
      if (confirm) {
        setConfirmAttempted(true);
        saved = await writer.confirm(finalValues);
      }
      onClose(saved);
    } catch (cause) { setError(describeError(cause)); }
    finally { operation.current = false; setBusy(false); }
  }
  /** Saves the draft as it is now. The error stays on screen, and false means it is not stored. */
  async function saveDraft(): Promise<boolean> {
    try {
      await writer.save(latest.current);
      setError(null);
      return true;
    } catch (cause) {
      setError(describeError(cause));
      return false;
    }
  }

  return {
    entryId, adaptive, writer, values, update, zone, ratingPrompt,
    /** The prepared words above the question. When the check-in calls for support, this is the fixed safety message. */
    introduction: preparation?.status === 'ready' && !openingSupport ? preparation.opening?.introduction ?? null : null,
    preparation, retryPreparation, prepared, continueWithoutAI, skipAI: () => setContinueWithoutAI(true),
    steps, step, stepIndex, move, back, next, reviewFrom, changeDate,
    extraRatings: MEASUREMENTS.filter(item => action.settings.what_to_record.includes(item.id)),
    lastRating: adaptive && steps[stepIndex + 1] === 'reflection',
    missingMood, hasAnswers,
    reflectionKey, initialReflection, review, interruption, openingCrisis: Boolean(openingCrisis),
    acknowledgeReview, acknowledgeInterruption,
    /** Nobody is waiting for Moodi to ask something: the person went on without AI, or it could not prepare. */
    manualReflection: continueWithoutAI || (preparation?.status === 'unavailable' && !initialReflection),
    busy, error, confirmAttempted, locked: busy || confirmAttempted, finish, saveDraft,
  };
}

export type MoodCheckIn = ReturnType<typeof useMoodCheckIn>;
