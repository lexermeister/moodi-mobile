import { theme } from '@/ui/theme';
import { Button } from '@/ui/components';
import { activityDetails, activityTitle, type AgreedDetail } from './actionPresentation';
import { plannedFor } from './actionSchedule';
import { AgreedDetails } from './AgreedDetails';
import { GuidedActionFooter, GuidedActionLoading, GuidedActionNavigation, GuidedAgreement, guidedStyles } from './GuidedActionUI';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SessionDateTimeFields } from '../journey/SessionDateTimeFields';
import { calendarDateValue, isCalendarDate, localCalendarDate } from '../journey/upcomingSessionDateTime';
import type { ScheduledReminderDay } from '../reminders/reminderTypes';
import { localMoodDate } from './moodPreparationDomain';
import { getActivityAction, listActivityAttempts, listActivitySuggestions, saveActivityAttempt } from './actionsApi';
import { activityAgreementText, activityChoices, formatElapsed, newActivityAttemptId, outcomeLabels, parseOptionalMinutes } from './activityFlowDomain';
import type { ActivityAction, ActivityAttempt, ActivityAttemptData, ActivityOutcome,
  ActivitySelection, ActivitySuggestion } from './activityTypes';
import { appNow } from '../demo/appClock';

export type ActivityFlowStep = 'agreement' | 'choose' | 'time' | 'ready' | 'outcome' | 'feelings' | 'review' | 'saved';
type Step = ActivityFlowStep;
const outcomeOrder: ActivityOutcome[] = ['completed', 'partly_completed', 'skipped', 'stopped_early'];
const optional = (value: string) => value.trim() || null;

function activityPlan({ settings, schedule }: ActivityAction): AgreedDetail[] {
  const planned = plannedFor(schedule);
  return planned ? [['Schedule', planned], ...activityDetails({ ...settings, frequency: null, timing: null })] : activityDetails(settings);
}

function Field({ label, value, onChangeText, placeholder, showLabel = false, multiline = false, numeric = false, maxLength }: {
  label: string; value: string; onChangeText: (value: string) => void;
  placeholder?: string; showLabel?: boolean; multiline?: boolean; numeric?: boolean; maxLength?: number;
}) {
  return <View style={styles.field}>
    {showLabel ? <Text style={styles.fieldLabel}>{label}</Text> : null}
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText}
      placeholder={placeholder} placeholderTextColor="#AAA5B5"
      keyboardType={numeric ? 'number-pad' : 'default'} multiline={multiline} maxLength={maxLength}
      style={[styles.input, multiline && styles.multiline]} />
  </View>;
}

export function ActivityActionFlow({ actionId, reminderDay, visible, onClose, onSaved, onStepChange, onReturnToChat }: {
  actionId: string; reminderDay?: ScheduledReminderDay; onClose: () => void; onSaved: () => void;
  onStepChange: (step: ActivityFlowStep) => void;
  visible: boolean;
  onReturnToChat: () => void;
}) {
  const [action, setAction] = useState<ActivityAction | null>(null);
  const [suggestions, setSuggestions] = useState<ActivitySuggestion[]>([]);
  const [history, setHistory] = useState<ActivityAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>('agreement');
  const [selection, setSelection] = useState<ActivitySelection | null>(null);
  const [attempt, setAttempt] = useState<ActivityAttempt | null>(null);
  const [attemptId, setAttemptId] = useState(newActivityAttemptId);
  const [plannedInput, setPlannedInput] = useState('');
  const [actualInput, setActualInput] = useState('');
  const [outcome, setOutcome] = useState<ActivityOutcome | null>(null);
  const [activityDate, setActivityDate] = useState('');
  const [howItWent, setHowItWent] = useState('');
  const [feelingsAfter, setFeelingsAfter] = useState('');
  const [timerStartedAt, setTimerStartedAt] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => { onStepChange(step); }, [onStepChange, step]);

  useEffect(() => {
    if (!actionId) return;
    let active = true;
    void getActivityAction(actionId)
      .then(async loadedAction => {
        const [suggestionResult, historyResult] = await Promise.allSettled([
          listActivitySuggestions(actionId), listActivityAttempts(actionId),
        ]);
        if (!active) return;
        setAction(loadedAction);
        const loadedSuggestions = suggestionResult.status === 'fulfilled' ? suggestionResult.value : [];
        const loadedHistory = historyResult.status === 'fulfilled' ? historyResult.value : [];
        setSuggestions(loadedSuggestions); setHistory(loadedHistory);
        if (suggestionResult.status === 'rejected' || historyResult.status === 'rejected') {
          setError('Some activity ideas or past check-ins could not be loaded. You can still use this Action.');
        }
        const draft = loadedHistory.find(item => item.status === 'draft' && (!reminderDay ||
          (item.relevant_date ?? localMoodDate(reminderDay.time_zone, new Date(item.created_at))) === reminderDay.local_date));
        if (draft) {
          setAttempt(draft); setAttemptId(draft.id); setSelection(draft.selection);
          setPlannedInput(draft.planned_minutes?.toString() ?? '');
          setActualInput(draft.actual_minutes?.toString() ?? '');
          setOutcome(draft.outcome); setHowItWent(draft.how_it_went ?? '');
          setFeelingsAfter(draft.feelings_after ?? '');
        }
      })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load the activity.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [actionId, reminderDay]);

  useEffect(() => {
    if (timerStartedAt === null) return;
    const interval = setInterval(() => setElapsedSeconds(Math.floor((Date.now() - timerStartedAt) / 1000)), 1000);
    return () => clearInterval(interval);
  }, [timerStartedAt]);

  const choices = useMemo(() => action ? activityChoices(action, suggestions) : [], [action, suggestions]);
  const sessionChoices = choices.filter(item => item.origin === 'session_mention');
  const predefinedChoices = choices.filter(item => item.origin === 'predefined');
  const plannedMinutes = parseOptionalMinutes(plannedInput);
  const actualMinutes = parseOptionalMinutes(actualInput);
  const today = reminderDay?.local_date ?? calendarDateValue(appNow());
  const validDate = isCalendarDate(activityDate) && activityDate <= today;
  const canSaveDate = validDate || (attempt?.status === 'confirmed' && !activityDate);

  function goBack() {
    setError(null);
    if (step === 'agreement' || step === 'saved') { onClose(); return; }
    if (step === 'outcome' && attempt?.status === 'confirmed') { setStep('agreement'); return; }
    if (step === 'ready') { setTimerStartedAt(null); setElapsedSeconds(0); }
    const previous: Record<Exclude<Step, 'agreement' | 'saved'>, Step> = {
      choose: 'agreement', time: action?.settings.assignment_kind === 'specific' ? 'agreement' : 'choose',
      ready: 'time', outcome: 'ready', feelings: 'outcome', review: 'feelings',
    };
    setStep(previous[step]);
  }

  function start() {
    if (!action) return;
    setError(null);
    if (attempt?.status === 'draft' && selection) {
      setStep('ready');
      return;
    }
    if (attempt?.status === 'confirmed') another();
    if (action.settings.assignment_kind === 'specific') {
      setSelection(choices[0] ?? null);
      setStep('time');
    } else {
      setStep('choose');
    }
  }

  async function saveDraft(planned = plannedMinutes) {
    if (!action || !selection || !actionId || planned === undefined || busy) return;
    setBusy(true); setError(null);
    const data: ActivityAttemptData = {
      status: 'draft', selection, planned_minutes: planned,
      ...(reminderDay ? { relevant_date: reminderDay.local_date } : {}),
      outcome: null, actual_minutes: null, how_it_went: null, feelings_after: null,
    };
    try {
      const saved = await saveActivityAttempt(actionId, attemptId, action.revision, attempt?.revision ?? 0, data);
      setAttempt(saved); setSelection(saved.selection); setStep('ready');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your choice.'); }
    finally { setBusy(false); }
  }

  function stopTimer() {
    if (timerStartedAt === null) return;
    const seconds = Math.floor((Date.now() - timerStartedAt) / 1000);
    setElapsedSeconds(seconds); setTimerStartedAt(null);
    if (!actualInput && seconds >= 60) setActualInput(String(Math.max(1, Math.round(seconds / 60))));
  }
  const stopWhenHidden = useEffectEvent(stopTimer);
  useEffect(() => {
    if (visible) return;
    const timeout = setTimeout(() => stopWhenHidden(), 0);
    return () => clearTimeout(timeout);
  }, [visible]);

  function report() {
    stopTimer(); setActivityDate(current => current || today); setStep('outcome'); setError(null);
  }

  function edit(saved: ActivityAttempt) {
    setAttempt(saved); setAttemptId(saved.id); setSelection(saved.selection);
    setPlannedInput(saved.planned_minutes?.toString() ?? '');
    setActualInput(saved.actual_minutes?.toString() ?? '');
    setOutcome(saved.outcome); setHowItWent(saved.how_it_went ?? '');
    setActivityDate(saved.relevant_date ?? '');
    setFeelingsAfter(saved.feelings_after ?? ''); setStep('outcome'); setError(null);
  }

  async function saveOutcome() {
    if (!action || !actionId || !selection || !outcome || !attempt || !canSaveDate || actualMinutes === undefined || busy) return;
    setBusy(true); setError(null);
    const data: ActivityAttemptData = {
      status: 'confirmed', selection, planned_minutes: plannedMinutes ?? null,
      relevant_date: activityDate || null,
      outcome, actual_minutes: actualMinutes, how_it_went: optional(howItWent),
      feelings_after: optional(feelingsAfter),
    };
    try {
      const saved = await saveActivityAttempt(actionId, attemptId, action.revision, attempt.revision, data);
      setAttempt(saved);
      setHistory(current => [saved, ...current.filter(item => item.id !== saved.id)]);
      setStep('saved');
      onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your outcome.'); }
    finally { setBusy(false); }
  }

  function another() {
    setAttempt(null); setAttemptId(newActivityAttemptId()); setSelection(null);
    setPlannedInput(''); setActualInput(''); setOutcome(null); setHowItWent(''); setActivityDate('');
    setFeelingsAfter(''); setElapsedSeconds(0); setTimerStartedAt(null); setStep('agreement');
  }

  const title = step === 'choose' ? 'What would you like to do?'
    : step === 'time' ? 'How much time would you like to make for it?'
    : step === 'ready' ? timerStartedAt === null ? 'Ready when you are' : 'Take your time'
    : step === 'outcome' ? 'How did it go?'
    : step === 'feelings' ? 'How did you feel afterward?'
    : step === 'review' ? 'Did I get that right?'
    : step === 'saved' ? 'Outcome saved' : action ? activityTitle(action.settings) : '';

  const footer = !action || loading || step === 'choose' ? null :
    step === 'agreement' ?
      <Button agent label={attempt?.status === 'draft' ? 'Resume activity'
        : action.settings.assignment_kind === 'specific' ? 'Continue with this activity' : 'Choose an activity'} onPress={start} /> :
    step === 'time' ? <>
      <Button agent label={busy ? 'Saving…' : 'Continue'} accessibilityLabel="Continue with planned time"
        disabled={busy || !selection || plannedMinutes === undefined}
        onPress={() => { Keyboard.dismiss(); void saveDraft(); }} />
      <Button agent variant="tertiary" label="No set time" disabled={busy}
        onPress={() => { Keyboard.dismiss(); setPlannedInput(''); void saveDraft(null); }} />
    </> : step === 'ready' ? <>
      {timerStartedAt === null ? <Button agent label={elapsedSeconds ? 'Restart timer' : 'Start timer'}
        onPress={() => { setElapsedSeconds(0); setTimerStartedAt(Date.now()); }} />
        : <Button agent label="Stop timer" onPress={stopTimer} />}
      <Button agent label="Log how it went" secondary onPress={report} />
    </> : step === 'outcome' ?
      <Button agent label="Continue" disabled={!outcome || !canSaveDate || actualMinutes === undefined}
        onPress={() => { Keyboard.dismiss(); setStep('feelings'); }} /> :
    step === 'feelings' ?
      <Button agent label={feelingsAfter.trim() ? 'Continue' : 'Skip this question'}
        onPress={() => { Keyboard.dismiss(); setStep('review'); }} /> :
    step === 'review' ? <>
      <Button agent label={busy ? 'Saving…' : 'Save outcome'} disabled={busy || !outcome || !canSaveDate || actualMinutes === undefined}
        onPress={() => void saveOutcome()} />
      <Button agent label="Change outcome" secondary onPress={() => setStep('outcome')} />
    </> : <>
      <Button agent label="Done" onPress={onClose} />
      <Button agent label="Try another activity" secondary onPress={another} />
    </>;

  const summary: AgreedDetail[] = ([
    ['Activity', selection?.label], ['Outcome', outcome && outcomeLabels[outcome]],
    ['Activity date', validDate && localCalendarDate(activityDate).toLocaleDateString(undefined, { dateStyle: 'medium' })],
    ['Planned time', plannedMinutes && `${plannedMinutes} min`], ['Actual time', actualMinutes && `${actualMinutes} min`],
    ['What happened', howItWent.trim()], ['Afterward', feelingsAfter.trim()],
  ] as const).flatMap(([label, value]) => value ? [[label, value] as const] : []);

  return <View style={guidedStyles.sheet}>
    <GuidedActionNavigation onReturnToChat={onReturnToChat} back={step !== 'agreement' && step !== 'saved' ? {
      label: '‹ Back', accessibilityLabel: 'Back', disabled: busy, onPress: goBack,
    } : undefined} />
    <ScrollView key={step} style={guidedStyles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      {loading ? <GuidedActionLoading label="Loading activity" /> : action ? <>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>

        {step === 'agreement' ? <>
          <GuidedAgreement task={activityAgreementText(action.settings)} excerpt={action.source_excerpt}
            details={action.settings.assignment_kind === 'specific' ? activityPlan(action) : []} />

          {history.some(item => item.status === 'confirmed') ? <View style={styles.card}>
            <Text style={styles.sectionTitle}>Past check-ins</Text>
            {history.filter(item => item.status === 'confirmed').map(item => <Pressable key={item.id}
              accessibilityRole="button" accessibilityLabel={`Edit ${item.selection.label}, ${outcomeLabels[item.outcome!]}`}
              onPress={() => edit(item)} style={styles.historyRow}>
              <Text style={styles.answer}>{item.selection.label}</Text>
              <Text style={styles.hint}>{item.outcome ? outcomeLabels[item.outcome] : ''} · {new Date(item.updated_at).toLocaleDateString()}</Text>
              <Text style={styles.link}>Edit outcome ›</Text>
            </Pressable>)}
          </View> : null}
        </> : null}

        {step === 'choose' ? <>
          <Text style={styles.body}>Pick something that feels enjoyable or meaningful to you.</Text>
          {sessionChoices.length ? <><Text style={styles.sectionTitle}>Mentioned in your session</Text>
            <View style={styles.choices}>{sessionChoices.map(item => <Pressable key={`${item.label}:${item.source_ids.join(',')}`}
              accessibilityRole="button" onPress={() => { setSelection(item); setStep('time'); }} style={styles.choice}>
              <Text style={styles.choiceText}>{item.label}</Text></Pressable>)}</View></> : null}
          {predefinedChoices.length ? <><Text style={styles.sectionTitle}>More ideas</Text>
            <View style={styles.choices}>{predefinedChoices.map(item => <Pressable key={item.suggestion_id}
              accessibilityRole="button" onPress={() => { setSelection(item); setStep('time'); }} style={styles.choice}>
              <Text style={styles.choiceText}>{item.label}</Text></Pressable>)}</View></> : null}
          <View style={styles.inputRow}><Field label="Your own activity idea"
            value={selection?.origin === 'own_idea' ? selection.label : ''}
            onChangeText={value => setSelection({ origin: 'own_idea', label: value, suggestion_id: null, source_ids: [] })}
            placeholder="Or tell me your own idea…" maxLength={200} />
            <Pressable accessibilityRole="button" accessibilityLabel="Use my idea"
              disabled={selection?.origin !== 'own_idea' || !selection.label.trim()}
              onPress={() => { Keyboard.dismiss(); setStep('time'); }}
              style={[styles.send, (selection?.origin !== 'own_idea' || !selection?.label.trim()) && styles.disabled]}>
              <Text style={styles.sendText}>↑</Text></Pressable></View>
        </> : null}

        {step === 'time' ? <>
          <Text style={styles.body}>{selection?.label}</Text>
          <Field label="Planned time in minutes" showLabel value={plannedInput} onChangeText={setPlannedInput}
            placeholder="e.g. 15" numeric maxLength={4} />
          {plannedMinutes === undefined ? <Text accessibilityRole="alert" style={styles.error}>Enter 1 to 1440 minutes, or leave it blank.</Text> : null}
        </> : null}

        {step === 'ready' ? <>
          <Text style={styles.body}>{selection?.label} · {plannedMinutes ? `${plannedMinutes} min planned` : 'No set time'}</Text>
          {timerStartedAt !== null || elapsedSeconds > 0 ? <Text style={styles.timer}>{formatElapsed(elapsedSeconds)}</Text> : null}
          <Text style={styles.hint}>The timer is optional. You can report the activity whenever you’re ready.</Text>
        </> : null}

        {step === 'outcome' ? <>
          <Text style={styles.body}>Choose what fits best. The rest is optional.</Text>
          <View style={styles.choices}>{outcomeOrder.map(value => <Pressable key={value} accessibilityRole="button"
            accessibilityState={{ selected: outcome === value }} onPress={() => setOutcome(value)}
            style={[styles.choice, outcome === value && styles.chosen]}>
            <Text style={styles.choiceText}>{outcomeLabels[value]}</Text></Pressable>)}</View>
          <SessionDateTimeFields dark dateOnly dateLabel="Activity date" maximumDate={localCalendarDate(today)} disabled={busy}
            schedule={{ date: activityDate, time: null }} onChange={({ date }) => setActivityDate(date)} />
          <Field label="What happened?" showLabel value={howItWent} onChangeText={setHowItWent}
            placeholder="e.g. I stopped after 5 minutes" multiline maxLength={2000} />
          <Field label="About how many minutes?" showLabel value={actualInput} onChangeText={setActualInput}
            placeholder="Optional" numeric maxLength={4} />
          {actualInput.trim() && actualMinutes === undefined ? <Text accessibilityRole="alert" style={styles.error}>Enter 1 to 1440 minutes, or leave it blank.</Text> : null}
        </> : null}

        {step === 'feelings' ? <>
          <Text style={styles.body}>If you’d like, describe how you felt after the activity.</Text>
          <Field label="How did you feel afterward?" value={feelingsAfter}
            onChangeText={setFeelingsAfter} placeholder="How did you feel afterward?" multiline maxLength={1000} />
        </> : null}

        {step === 'review' ? <>
          <Text style={styles.body}>Here’s what I’ll save.</Text>
          <AgreedDetails dark details={summary} />
        </> : null}

        {step === 'saved' ? <Text style={styles.body}>{selection?.label} · {outcome ? outcomeLabels[outcome] : ''}. You’ll find it in Journey.</Text> : null}
      </> : <Text accessibilityRole="alert" style={styles.error}>{error ?? 'This activity is unavailable.'}</Text>}
      {error && action ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </ScrollView>
    {footer ? <GuidedActionFooter>{footer}</GuidedActionFooter> : null}
  </View>;
}

const styles = StyleSheet.create({
  content: guidedStyles.content,
  link: { color: theme.colors.panelAccent, ...theme.type.secondary, fontWeight: '600' },
  title: guidedStyles.title,
  body: guidedStyles.body,
  hint: guidedStyles.caption,
  sectionTitle: { color: theme.colors.panelMuted, ...theme.type.caption, fontWeight: '800' },
  card: guidedStyles.card,
  answer: { color: theme.colors.panelText, ...theme.type.body, fontWeight: '700' },
  field: { flexShrink: 1, flexGrow: 1, minWidth: 0, gap: theme.spacing.tiny },
  fieldLabel: { ...theme.type.label, color: theme.colors.panelText },
  input: guidedStyles.input,
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  inputRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  send: { width: 48, height: 48, borderRadius: 12, backgroundColor: theme.colors.panelAccent,
    alignItems: 'center', justifyContent: 'center' },
  sendText: { color: theme.colors.panelInk, fontSize: 25 },
  disabled: { opacity: 0.4 },
  timer: { color: theme.colors.panelAccent, fontSize: 36, fontWeight: '800', textAlign: 'center' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: guidedStyles.choice,
  chosen: guidedStyles.chosen,
  choiceText: guidedStyles.choiceText,
  historyRow: { borderTopWidth: 1, borderTopColor: theme.colors.panelLine, paddingTop: 10, gap: 3 },
  error: guidedStyles.error,
});
