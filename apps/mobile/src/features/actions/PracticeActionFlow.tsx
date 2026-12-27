import type { ScheduledReminderDay } from '../reminders/reminderTypes';
import { Button } from '@/ui/components';
import { PracticeSummary, practiceStyles } from './PracticeUI';
import { practiceDetails } from './actionPresentation';
import { GuidedActionFooter, GuidedActionLoading, GuidedActionNavigation, GuidedAgreement, guidedStyles } from './GuidedActionUI';
import { useLayoutEffect, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { formatElapsed, outcomeLabels } from './activityFlowDomain';
import type { ActivityOutcome } from './activityTypes';
import type { BreathingGuide } from './BreatheWithMoodi';
import { BreathSoundToggle } from './BreathSoundToggle';
import { FeelingNow, FeelingRecall } from './PracticeRatings';
import { feelingQuestions, parsePracticeMinutes, practiceDraftLabel, practiceEntryTitle, practiceTitle, practiceLogTime } from './practiceFlowDomain';
import type { PracticeAttempt } from './practiceTypes';
import { nothingStarted, usePracticeCheckIn } from './usePracticeCheckIn';
import { PracticeAttemptDetail } from '../journey/PracticeAttemptDetail';
import { appNow } from '../demo/appClock';

export function PracticeActionFlow({ actionId, initialAttemptId, reminderDay, visible, onClose, onSaved, onStartedChange, onDraftChange, onBreathe, onReturnToChat }: {
  actionId: string; initialAttemptId?: string; reminderDay?: ScheduledReminderDay; onClose: () => void; onSaved: () => void;
  visible: boolean;
  onStartedChange: (started: boolean) => void;
  onDraftChange: (id: string | null) => void;
  onReturnToChat: () => void;
  /** Shows the breathing guide over the whole app, or takes it away. */
  onBreathe: (guide: BreathingGuide | null) => void;
}) {
  const [selectedHistory, setSelectedHistory] = useState<PracticeAttempt | null>(null);
  const { action, history, attempt, data, setData, step, minutesInput, setMinutes, loading, reload, busy, error, setError,
    started, ticking, elapsed, breathing, draftStep, tensionNow, setTensionNow, justBreathed, afterOnly, rate, breathe, startBreathing, go, next, back, close, edit,
    startTimer, resumeTimer, pauseTimer, stopped, confirm,
  } = usePracticeCheckIn({ actionId, initialAttemptId, reminderDay, visible, onClose, onSaved, onBreathe });
  useLayoutEffect(() => { onStartedChange(started); }, [onStartedChange, started]);
  const draftId = !nothingStarted(step) && attempt?.status === 'draft' ? attempt.id : null;
  useLayoutEffect(() => { onDraftChange(draftId); }, [draftId, onDraftChange]);
  const title = step === 'agreement' ? action ? practiceTitle(action.settings) : 'Practice breathing'
    : step === 'before' ? feelingQuestions.before : step === 'choice' ? 'Have you already practiced?' : step === 'timer' ? 'Your practice timer'
    : step === 'outcome' ? 'How did it go?' : step === 'tension' ? afterOnly ? justBreathed ? feelingQuestions.now : feelingQuestions.afterward : 'How did you feel?'
    : step === 'notes' ? 'Anything you noticed?' : 'Did I get that right?';
  const footer = !action ? null :
    step === 'agreement' ? <>
      {draftStep || !breathing ? <Button agent label={draftStep ? practiceDraftLabel(action.settings) : 'Log relaxation practice'}
        disabled={busy || action.state !== 'active'} onPress={() => void go(draftStep ?? 'choice')} /> : null}
      {breathing ? <Button agent secondary={Boolean(draftStep)} label="Breathe with Moodi"
        disabled={busy || action.state !== 'active'} onPress={breathe} /> : null}
      {breathing && !draftStep ? <Button agent variant="tertiary" label="I already did it"
        disabled={busy || action.state !== 'active'} onPress={() => void go('outcome')} /> : null}
    </> :
    step === 'before' ? <Button agent label="Start breathing" onPress={startBreathing} /> :
    step === 'choice' ? <>
      <Button agent label="Start timer" disabled={busy} onPress={() => void startTimer()} />
      <Button agent label="Log how it went" secondary disabled={busy} onPress={() => void go('outcome')} />
    </> : step === 'timer' ? <>
      <Button agent label={ticking ? 'Pause timer' : 'Resume timer'} disabled={busy}
        onPress={() => ticking ? void pauseTimer() : resumeTimer()} />
      <Button agent label="Stop and log how it went" secondary disabled={busy} onPress={() => void go('outcome', stopped())} />
    </> : step === 'outcome' ?
      <Button agent label="Continue" disabled={busy || !data.outcome || parsePracticeMinutes(minutesInput) === undefined}
        onPress={() => void next()} /> :
    step === 'tension' ? <Button agent label="Continue" disabled={busy} onPress={() => void next()} /> :
    step === 'notes' ? <Button agent label="Review outcome" disabled={busy} onPress={() => void next()} /> :
      <Button agent label={busy ? 'Saving…' : 'Save outcome'} disabled={busy} onPress={() => void confirm()} />;
  const resource = action?.settings.resource_url ? <Pressable accessibilityRole="link" onPress={() => {
    const url = action.settings.resource_url!;
    if (/^https?:\/\//i.test(url)) void Linking.openURL(url).catch(() => setError('Could not open the original resource.'));
  }}><Text style={practiceStyles.link}>Original resource ↗</Text></Pressable> : null;
  return <View style={guidedStyles.sheet}>
    <GuidedActionNavigation onReturnToChat={onReturnToChat}
      back={step !== 'agreement' ? { label: '‹ Back', accessibilityLabel: 'Back', disabled: busy,
        onPress: () => void back() } : undefined}
      save={!nothingStarted(step) && attempt?.status !== 'confirmed' ? {
        label: 'Save draft', disabled: busy, onPress: () => void close(),
      } : undefined} />
    <ScrollView key={step} style={guidedStyles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={practiceStyles.content}>
      {loading ? <GuidedActionLoading label="Loading practice" /> : action ? <>
        <Text accessibilityRole="header" style={practiceStyles.title}>{title}</Text>
        {step === 'agreement' ? <>
          {action.state !== 'active' ? <Text style={practiceStyles.body}>This action is paused.</Text> : null}
          {/* Breathing needs only the step and its length: Moodi guides the rest, and the full agreement is in the session review. */}
          {breathing ? <View style={practiceStyles.highlight}>
            <Text style={practiceStyles.highlightText}>{action.settings.exact_task}</Text>
            {action.settings.duration_minutes !== null ? <Text style={practiceStyles.periodBadge}>{action.settings.duration_minutes} min</Text> : null}
            {resource}
          </View> : <GuidedAgreement task={action.settings.exact_task} details={practiceDetails({ ...action.settings, frequency: null, timing: null })} excerpt={action.source_excerpt}>
            {resource ?? <Text style={practiceStyles.hint}>Your therapist’s recording is not attached. You can log a practice you did on your own.</Text>}
          </GuidedAgreement>}
          {!breathing && history.some(item => item.status === 'confirmed') ? <View style={practiceStyles.historySection}>
            <Text accessibilityRole="header" style={practiceStyles.historyTitle}>Past entries</Text>
            <View style={practiceStyles.history}>
            {history.filter(item => item.status === 'confirmed').map((item, index) => {
              const dateLabel = new Date(`${item.relevant_date}T12:00:00`).toLocaleDateString(undefined, {
                month: 'short', day: 'numeric', year: 'numeric',
              });
              return <Pressable key={item.id}
              accessibilityRole="button" accessibilityLabel={`Review practice, ${dateLabel}, ${outcomeLabels[item.outcome!]}`}
              disabled={busy} accessibilityState={{ disabled: busy }} onPress={() => setSelectedHistory(item)}
              style={({ pressed }) => [practiceStyles.historyRow, index > 0 && practiceStyles.historyDivider,
                (pressed || busy) && { opacity: 0.5 }]}>
              <Text style={practiceStyles.historyText}>{dateLabel} · {outcomeLabels[item.outcome!]}</Text>
              <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} size={16} tintColor="#C9B7FF" />
            </Pressable>; })}
            </View>
          </View> : null}
        </> : null}
        {step === 'choice' ? <>
          <Text style={practiceStyles.body}>If you have the practice your therapist showed you, you can use a simple timer or tell me how it went.</Text>
        </> : null}
        {step === 'timer' ? <>
          <Text style={practiceStyles.body}>Use the practice you agreed to. You can pause or stop whenever you like.</Text>
          <Text style={practiceStyles.timer}>{formatElapsed(elapsed)}</Text>
          {action.settings.duration_minutes !== null ? <Text style={practiceStyles.hint}>Agreed duration · {action.settings.duration_minutes} min{elapsed >= action.settings.duration_minutes * 60 ? ' · Time elapsed' : ''}</Text> : null}
        </> : null}
        {step === 'outcome' ? <>
          <Text style={practiceStyles.body}>Choose what fits best. The rest is optional.</Text>
          <View style={practiceStyles.choices}>
            {(['completed', 'partly_completed', 'skipped', 'stopped_early'] as ActivityOutcome[]).map(outcome => <Pressable key={outcome}
              accessibilityRole="button" disabled={busy} accessibilityState={{ selected: data.outcome === outcome, disabled: busy }}
              onPress={() => setData({ ...data, outcome })}
              style={[practiceStyles.choice, data.outcome === outcome && practiceStyles.chosen, busy && { opacity: 0.5 }]}>
              <Text style={practiceStyles.choiceText}>{outcomeLabels[outcome]}</Text></Pressable>)}
          </View>
          <Text style={practiceStyles.label}>What happened?</Text>
          <TextInput accessibilityLabel="What happened?" editable={!busy} multiline value={data.notes ?? ''} maxLength={2000}
            onChangeText={notes => setData({ ...data, notes: notes || null })} placeholder="e.g. I stopped after 5 minutes"
            placeholderTextColor="#AAA5B5" style={[practiceStyles.input, practiceStyles.multiline]} />
          <Text style={practiceStyles.label}>About how many minutes?</Text>
          <TextInput accessibilityLabel="Actual practice minutes" keyboardType="decimal-pad" editable={!busy} value={minutesInput}
            onChangeText={setMinutes}
            placeholder="Leave blank if you’re not sure" placeholderTextColor="#AAA5B5" style={practiceStyles.input} />
          {parsePracticeMinutes(minutesInput) === undefined ? <Text accessibilityRole="alert" style={practiceStyles.error}>Enter minutes or leave this blank.</Text> : null}
        </> : null}
        {step === 'before' ? <View>
          <FeelingNow label="Before breathing" hint="Optional. You can stop any time." disabled={busy}
            tension={tensionNow} onChange={setTensionNow} />
          <BreathSoundToggle />
        </View> : null}
        {step === 'tension' ? afterOnly ? <FeelingNow label="After breathing" disabled={busy} tension={data.tension_after}
          onChange={value => rate({ tension_after: value })} /> : <FeelingRecall data={data} disabled={busy} onChange={rate} /> : null}
        {step === 'notes' ? <>
          <Text style={practiceStyles.body}>You can add a few words, or leave this blank.</Text>
          <TextInput accessibilityLabel="Anything you noticed?" editable={!busy} multiline value={data.notes ?? ''} maxLength={2000}
            onChangeText={notes => setData({ ...data, notes: notes || null })} placeholder="Anything you noticed…"
            placeholderTextColor="#AAA5B5" style={[practiceStyles.input, { minHeight: 110, textAlignVertical: 'top' }]} />
        </> : null}
        {step === 'review' ? <>
          <Text style={practiceStyles.body}>{action.settings.technique ?? action.settings.exact_task}</Text>
          <PracticeSummary data={data} loggedAt={attempt?.status === 'confirmed' ? practiceLogTime(attempt) : appNow().toISOString()} />
        </> : null}
      </> : <Button agent label="Retry loading practice" onPress={reload} />}
      {error ? <Text accessibilityRole="alert" style={practiceStyles.error}>{error}</Text> : null}
    </ScrollView>
    {!loading && action ? <GuidedActionFooter>{footer}</GuidedActionFooter> : null}
    {selectedHistory ? <PracticeAttemptDetail attempt={selectedHistory} title={practiceEntryTitle(action?.settings)} onClose={() => setSelectedHistory(null)}
      onEdit={() => { setSelectedHistory(null); edit(selectedHistory); }} /> : null}
  </View>;
}
