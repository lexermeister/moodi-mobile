import { useEffect, useRef, useState } from 'react';
import { prepareMoodReflection } from './actionsApi';
import type { RatingEntryValues } from './actionTypes';
import { formatMoodOpening } from './moodPreparationDomain';
import { captureReflectionDraft, type MoodReflection } from './moodReflectionDomain';
import type { MoodDraftWriter } from './moodWizardDomain';
import { moodCrisisSupport } from '../shell/crisisActions';

/**
 * Moodi's follow-up to the ratings and answers so far. Mount it once per answer, keyed by `moodReflectionKey`,
 * so each one is asked for a single time.
 */
export function useMoodReflection({ actionId, entryId, writer, values, initial, timeZone, manual, locked, update, onReview }: {
  actionId: string;
  entryId: string;
  writer: MoodDraftWriter;
  values: RatingEntryValues;
  initial?: MoodReflection | null;
  timeZone: string;
  manual: boolean;
  locked: boolean;
  update: (patch: Partial<RatingEntryValues>) => void;
  onReview: (values: RatingEntryValues) => void;
}) {
  const [cached] = useState(initial);
  const [reflection, setReflection] = useState<MoodReflection | null | undefined>(cached ?? undefined);
  const [retryCount, setRetryCount] = useState(0);
  const [savingDraft, setSavingDraft] = useState(!cached);
  const [saveFailed, setSaveFailed] = useState(false);
  const latest = useRef(values);
  useEffect(() => { latest.current = values; }, [values]);

  useEffect(() => {
    if (manual || (!retryCount && (cached?.status === 'ready' || cached?.status === 'unavailable'))) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const request = async (revision: number, retry: boolean) => {
      try {
        const saved = await prepareMoodReflection(actionId, entryId, revision, controller.signal, retry);
        if (controller.signal.aborted) return;
        setReflection(saved.ai_reflection ?? null);
        if (saved.ai_reflection?.status === 'pending') {
          timer = setTimeout(() => void request(revision, false), 1200);
        } else {
          clearTimeout(deadline);
        }
      } catch {
        clearTimeout(deadline);
        if (!controller.signal.aborted) setReflection(null);
      }
    };
    void writer.save(latest.current).then(revision => {
      if (controller.signal.aborted) return;
      if (revision === null) throw new Error('Missing check-in revision');
      setSavingDraft(false);
      deadline = setTimeout(() => {
        controller.abort();
        setReflection(null);
      }, 46_000);
      void request(revision, retryCount > 0);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setSavingDraft(false);
      setSaveFailed(true);
      setReflection(null);
    });
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(deadline);
    };
  }, [actionId, cached, entryId, manual, retryCount, writer]);

  const answers = values.reflection_answers ?? [];
  const reply = reflection?.reply;
  const support = moodCrisisSupport(reflection?.support, reply?.text);
  const question = !support && reply?.kind === 'question' ? formatMoodOpening(reply.text, timeZone) : null;
  const pending = !support && !manual && (reflection === undefined || reflection?.status === 'pending');
  const unavailable = !support && !manual && (reflection === null || reflection?.status === 'unavailable');
  // Without Moodi's questions, the person can still mark their own words for the next session.
  const note = manual || unavailable ? values.session_note ?? (values.reflection_draft?.trim() || answers.at(-1)?.answer) : null;
  const marked = Boolean(values.session_note);

  return {
    answers, support, question, pending, unavailable, note, marked,
    // An older server may still end on a suggested note. The summary says it already, so that is only an ending.
    complete: reply?.kind === 'note' || reply?.kind === 'finish',
    canAddNote: (manual || unavailable) && answers.length === 0,
    reviewLabel: question && !values.reflection_draft?.trim() ? 'Skip question and review'
      : pending ? 'Review without waiting' : 'Review check-in',
    startedAt: reflection?.started_at, savingDraft, saveFailed, retryCount,
    retry() {
      setSavingDraft(true);
      setSaveFailed(false);
      setReflection(undefined);
      setRetryCount(count => count + 1);
    },
    send(text = values.reflection_draft) {
      if (locked || !text?.trim() || !question) return;
      update(captureReflectionDraft({ ...values, reflection_draft: text }, reflection));
    },
    review: () => onReview(captureReflectionDraft(values, question ? reflection : null)),
    toggleNote() { if (note?.trim()) update({ session_note: marked ? null : note.trim() }); },
  };
}
