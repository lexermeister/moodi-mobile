import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { ScheduledReminderDay } from '../reminders/reminderTypes';
import { getPracticeAction, listPracticeAttempts, savePracticeAttempt } from './actionsApi';
import { newActivityAttemptId } from './activityFlowDomain';
import { breathingRounds, skipsHolds, type BreathResult } from './boxBreathing';
import type { BreathingGuide } from './BreatheWithMoodi';
import { breathSoundOn } from './BreathSoundToggle';
import { unlockBreathSpeaker } from './breathSpeaker';
import { breathedData, cleanPracticeData, isBreathing, newPracticeData, parsePracticeMinutes, PracticeAttemptWriter, practiceSteps, ratesAfterOnly,
  rateTension, timerSeconds } from './practiceFlowDomain';
import type { PracticeAction, PracticeAttempt, PracticeAttemptData, PracticeStep } from './practiceTypes';

/** `before` is only on screen: until a breath is done there is nothing to keep, so a saved draft never has it. */
export type PracticeFlowStep = 'agreement' | 'before' | PracticeStep;
export const nothingStarted = (step: PracticeFlowStep) => step === 'agreement' || step === 'before';
/** A second tap within this time was meant for the screen that just went away. */
const NEW_SCREEN_MS = 400;

/**
 * One breathing or relaxation check-in: the timer, the draft and its confirmation. The guided screen and the chat
 * are two views of this, so real minutes are measured and an outcome is confirmed the same way in both.
 */
export function usePracticeCheckIn({ actionId, initialAttemptId, reminderDay, resume = false, visible, onClose, onSaved, onBreathe }: {
  actionId: string; initialAttemptId?: string; reminderDay?: ScheduledReminderDay;
  /** Goes straight back to where a draft was left, instead of to the agreement. Reading it changes nothing. */
  resume?: boolean;
  visible: boolean;
  onClose: () => void;
  /** Called with the confirmed record. */
  onSaved: (saved: PracticeAttempt) => void;
  /** Shows the breathing guide over the whole app, or takes it away. */
  onBreathe: (guide: BreathingGuide | null) => void;
}) {
  const [action, setAction] = useState<PracticeAction | null>(null);
  const [history, setHistory] = useState<PracticeAttempt[]>([]);
  const [attempt, setAttempt] = useState<PracticeAttempt | null>(null);
  const [data, setData] = useState<PracticeAttemptData>(() => {
    const initial = newPracticeData();
    return reminderDay ? { ...initial, relevant_date: reminderDay.local_date } : initial;
  });
  const [attemptId, setAttemptId] = useState(newActivityAttemptId);
  const initialId = useRef(attemptId);
  const [step, setStep] = useState<PracticeFlowStep>('agreement');
  const [minutesInput, setMinutesInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  // Always empty at first. What someone felt before an earlier breath says nothing about now.
  const [tensionNow, setTensionNow] = useState<number | null>(null);
  const [justBreathed, setJustBreathed] = useState(false);
  const [now, setNow] = useState(Date.now);
  const saving = useRef(0);
  const screenShown = useRef(0);
  const saveVersion = useRef(0);
  const writer = useRef<PracticeAttemptWriter | null>(null);
  const current = useRef({ data, startedAt, step });
  useEffect(() => { current.current = { data, startedAt, step }; }, [data, startedAt, step]);
  useEffect(() => () => onBreathe(null), [onBreathe]);
  useEffect(() => {
    let active = true;
    void Promise.all([getPracticeAction(actionId), listPracticeAttempts(actionId)]).then(([loaded, attempts]) => {
      if (!active) return;
      setAction(loaded); setHistory(attempts);
      const draft = initialAttemptId ? attempts.find(item => item.id === initialAttemptId)
        : attempts.find(item => item.status === 'draft' && (!reminderDay || item.relevant_date === reminderDay.local_date));
      if (initialAttemptId && !draft) { setAction(null); setError('This practice record could not be found.'); return; }
      writer.current = new PracticeAttemptWriter({
        save: (values, revision) => savePracticeAttempt(actionId, draft?.id ?? initialId.current, loaded.revision, revision, values),
        load: async () => (await listPracticeAttempts(actionId)).find(item => item.id === (draft?.id ?? initialId.current)),
      }, draft?.revision ?? 0);
      if (draft) {
        setAttempt(draft); setAttemptId(draft.id); setData(draft); setMinutesInput(draft.actual_minutes?.toString() ?? '');
        if (initialAttemptId) setStep('outcome');
        else if (resume && draft.current_step !== 'choice' && !(isBreathing(loaded.settings) && draft.current_step === 'timer')) setStep(draft.current_step);
      }
    }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load your practice.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [actionId, initialAttemptId, reminderDay, resume, retry]);
  useEffect(() => {
    if (startedAt === null) return;
    const interval = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(interval);
  }, [startedAt]);

  /** Resolves to the stored attempt, or null when it could not be saved. The error stays on screen. */
  async function persist(next: PracticeAttemptData, confirmed = false): Promise<PracticeAttemptData | null> {
    if (!action || !writer.current) return null;
    if (attempt?.status === 'confirmed' && !confirmed) { setData(next); return next; }
    const version = ++saveVersion.current;
    ++saving.current; setBusy(true); setError(null);
    try {
      const saved = await writer.current.write({ ...next, status: confirmed ? 'confirmed' : 'draft' });
      setAttempt(saved); if (version === saveVersion.current) setData(saved);
      if (confirmed) { setHistory(items => [saved, ...items.filter(item => item.id !== saved.id)]); onSaved(saved); }
      return saved;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your practice. Your answers are still here.'); return null; }
    finally { --saving.current; setBusy(saving.current > 0); }
  }
  const persistRef = useRef(persist);
  useEffect(() => { persistRef.current = persist; });
  const pauseWhenHidden = useEffectEvent(() => {
    if (current.current.startedAt !== null) void pauseTimer();
  });
  useEffect(() => { if (!visible) pauseWhenHidden(); }, [visible, startedAt]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      const snapshot = current.current;
      if (state === 'active' || nothingStarted(snapshot.step)) return;
      const next = { ...snapshot.data,
        timer_elapsed_seconds: timerSeconds(snapshot.data.timer_elapsed_seconds, snapshot.startedAt, Date.now()),
        timer_pause_count: snapshot.data.timer_pause_count + (snapshot.startedAt === null ? 0 : 1) };
      current.current = { ...snapshot, data: next, startedAt: null };
      setStartedAt(null); setData(next);
      void persistRef.current(next);
    });
    return () => subscription.remove();
  }, []);

  const elapsed = timerSeconds(data.timer_elapsed_seconds, startedAt, now);
  function stopped(): PracticeAttemptData {
    const next = { ...data, timer_elapsed_seconds: timerSeconds(data.timer_elapsed_seconds, startedAt, Date.now()) };
    setStartedAt(null); setData(next); return next;
  }
  async function go(nextStep: PracticeStep, values = data) {
    const next = { ...values, current_step: nextStep };
    setData(next);
    if (await persist(next)) setStep(nextStep);
  }
  async function close() {
    if (busy) return;
    if (nothingStarted(step) || attempt?.status === 'confirmed') { onClose(); return; }
    if (await persist(stopped())) onClose();
  }
  /** Stores the draft if it changed. False means it is not stored, and the error is on screen. */
  async function saveDraft() {
    const next = stopped();
    if (attempt && JSON.stringify(cleanPracticeData(attempt)) === JSON.stringify(cleanPracticeData(next))) return true;
    return Boolean(await persist(next));
  }
  function makeWriter(id: string, revision: number) {
    if (!action) return;
    writer.current = new PracticeAttemptWriter({
      save: (values, expected) => savePracticeAttempt(actionId, id, action.revision, expected, values),
      load: async () => (await listPracticeAttempts(actionId)).find(item => item.id === id),
    }, revision);
  }
  function edit(item: PracticeAttempt) {
    makeWriter(item.id, item.revision);
    setAttempt(item); setAttemptId(item.id); setData(item); setMinutesInput(item.actual_minutes?.toString() ?? '');
    setStartedAt(null); setStep('outcome'); setError(null);
  }
  const breathing = action ? isBreathing(action.settings) : false;
  const draftStep = attempt?.status === 'draft' && !(breathing && ['choice', 'timer'].includes(data.current_step)) ? data.current_step : null;
  const afterOnly = ratesAfterOnly(data, breathing);
  const tooSoon = () => Date.now() - screenShown.current < NEW_SCREEN_MS;
  /** Asks how the person feels first. Nothing is stored yet. */
  function breathe() {
    setTensionNow(null); setStep('before');
    screenShown.current = Date.now();
  }
  function startBreathing() {
    if (!action || tooSoon()) return;
    if (breathSoundOn()) unlockBreathSpeaker();
    const { duration_minutes: agreedMinutes } = action.settings;
    onBreathe({ rounds: breathingRounds(agreedMinutes), agreedMinutes, gentle: skipsHolds(action.settings),
      onFinish: logBreathing, onClose: () => onBreathe(null) });
  }
  function logBreathing(result: BreathResult) {
    const next = breathedData(current.current.data, result, tensionNow);
    // Show the result first. If saving the draft fails, it stays on screen with the error and Continue tries again.
    setData(next); setMinutesInput(String(result.minutes)); setJustBreathed(true); setStep('tension');
    screenShown.current = Date.now();
    void persistRef.current(next);
  }
  /** Looking back or correcting. The person saves it like every other answer. */
  function rate(ratings: Parameters<typeof rateTension>[1]) { setData(values => rateTension(values, ratings, attempt)); }
  async function next() {
    if (nothingStarted(step) || tooSoon()) return;
    const steps = practiceSteps(data, breathing);
    await go(steps[steps.indexOf(step as PracticeStep) + 1] ?? 'review');
  }
  async function back() {
    if (busy || step === 'agreement') return;
    if (step === 'before') { setStep('agreement'); return; }
    const steps = practiceSteps(data, breathing);
    const target = step === 'choice' ? 'agreement' : step === 'timer' ? 'choice'
      : steps[steps.indexOf(step) - 1] ?? (breathing ? 'agreement' : 'choice');
    const values = stopped();
    if (target === 'agreement') { if (await persist(values)) setStep(target); }
    else await go(target, values);
  }
  async function startTimer() {
    const next = { ...data, timer_used: true, current_step: 'timer' as const };
    setData(next);
    if (await persist(next)) { setStep('timer'); setNow(Date.now()); setStartedAt(Date.now()); }
  }
  async function pauseTimer() {
    const { data, startedAt } = current.current;
    if (startedAt === null) return;
    const next = { ...data, timer_elapsed_seconds: timerSeconds(data.timer_elapsed_seconds, startedAt, Date.now()),
      timer_pause_count: data.timer_pause_count + 1 };
    current.current = { ...current.current, data: next, startedAt: null };
    setStartedAt(null); setData(next);
    await persist(next);
  }
  function resumeTimer() { setNow(Date.now()); setStartedAt(Date.now()); }
  function setMinutes(text: string) {
    setMinutesInput(text);
    const value = parsePracticeMinutes(text);
    if (value !== undefined) setData({ ...data, actual_minutes: value });
  }
  async function confirm(values = data) {
    if (await persist({ ...values, current_step: 'review' }, true)) onClose();
  }

  return {
    action, history, attempt, data, setData, step, minutesInput, setMinutes, loading, busy, error, setError,
    reload() { setLoading(true); setError(null); setRetry(value => value + 1); },
    started: busy || !nothingStarted(step) || (step === 'before' && tensionNow !== null),
    ticking: startedAt !== null, elapsed, breathing, draftStep, tensionNow, setTensionNow, justBreathed, afterOnly, rate, breathe, startBreathing, go, next, back,
    close, edit,
    startTimer, resumeTimer, pauseTimer, stopped, confirm, saveDraft,
  };
}
