import { useEffect, useEffectEvent } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FadeIn } from '@/ui/FadeIn';
import { theme } from '@/ui/theme';
import type { ScheduledReminderDay } from '../reminders/reminderTypes';
import { formatElapsed, outcomeLabels } from '../actions/activityFlowDomain';
import type { ActivityOutcome } from '../actions/activityTypes';
import { BreathSoundToggle } from '../actions/BreathSoundToggle';
import { parsePracticeMinutes, practiceSummary, practiceTitle } from '../actions/practiceFlowDomain';
import { FeelingNow, FeelingRecall } from '../actions/PracticeRatings';
import type { PracticeAttemptData } from '../actions/practiceTypes';
import { nothingStarted, usePracticeCheckIn } from '../actions/usePracticeCheckIn';
import { useMoodiPanel } from './MoodiPanel';
import { useToolLife, useSingleTaps, type WaveToolProps } from './useToolTurn';
import { practiceName, practiceReceipt } from './waveReceipt';
import { answeredWith, leftLine, practiceLines, savedLine, spokenPractice } from './waveTool';
import { WaveOutcome } from './WaveOutcome';
import { MoodiLine, PersonLine, Reply, turnStyles, Typing } from './WaveTurn';

const outcomes = (['completed', 'partly_completed', 'stopped_early', 'skipped'] as const).map(value => [value, outcomeLabels[value]] as const);
const ignore = () => undefined;

/**
 * Breathing or relaxation as a turn in the chat. The timer, the draft and the confirmation are `usePracticeCheckIn`, shared
 * with the guided screen, and breathing opens the same full-screen guide.
 */
export function WavePracticeTool({ id, actionId, reminderDay, active, reduceMotion, onStep, onBreathe }: WaveToolProps & {
  actionId: string; reminderDay?: ScheduledReminderDay;
}) {
  const { finishTool, waveConversation: { describeTool, busy: answering } } = useMoodiPanel();
  const tap = useSingleTaps();
  const { action, data, setData, step, minutesInput, setMinutes, loading, busy, error, reload, started, ticking, elapsed, breathing, tensionNow,
    setTensionNow, justBreathed, afterOnly, rate, breathe, startBreathing, go, next, startTimer, resumeTimer, pauseTimer, stopped, confirm, saveDraft } = usePracticeCheckIn({ actionId, reminderDay, resume: true, visible: active, onBreathe,
    onClose: ignore, onSaved: saved => {
      if (!action) return;
      finishTool([...lines, answeredWith(outcomeLabels[saved.outcome!], saved.notes),
        savedLine(`Logged ${spokenPractice(action.settings, breathing)}.`, practiceReceipt(action, saved))]);
    } });
  const lines = action ? practiceLines(data, { settings: action.settings, breathing, step, justBreathed }) : [];
  const opening = lines[0]?.text ?? '';
  const untouched = nothingStarted(step);

  async function leave() {
    if (!untouched && !await saveDraft()) return false;
    // A question that was never answered goes with the check-in. What was done stays in the chat.
    finishTool([...(untouched ? lines.slice(0, 1) : lines), leftLine(!untouched)]);
    return true;
  }
  useToolLife(started, async () => busy || (untouched && started) ? false : leave());
  const title = action ? practiceTitle(action.settings) : 'Practice';
  const day = data.relevant_date;
  useEffect(() => { describeTool(id, { text: opening, title, day }); }, [day, describeTool, id, opening, title]);
  const stage = loading ? 'loading' : step;
  const onStage = useEffectEvent(onStep);
  useEffect(() => { onStage(); }, [stage]);
  // Clearing a rating takes the focused button away, and after a skipped practice both sliders with it.
  const rated = step === 'before' ? tensionNow !== null : data.tension_after !== null || (!afterOnly && data.tension_before !== null);
  useEffect(() => { if (!rated) onStage(); }, [rated]);

  const later = <Reply quiet label={untouched ? 'Not now' : 'Finish later'} disabled={busy} onPress={tap(() => void leave())} />;
  const problem = error ? <Text accessibilityRole="alert" style={turnStyles.error}>{error}</Text> : null;
  if (loading) return <MoodiLine><Typing still={reduceMotion} label="Opening your practice" /></MoodiLine>;
  if (!action) return <MoodiLine>
    <Text accessibilityRole="alert" style={turnStyles.text}>{error ?? 'I couldn’t open your practice.'}</Text>
    <View style={turnStyles.choices}><Reply primary label="Try again" onPress={tap(reload)} />{later}</View>
  </MoodiLine>;

  const paused = action.state !== 'active';
  // The guide and the timer have both stepped back into the chat by the time there is a result to check.
  const checking = !untouched && step !== 'timer' && !(step === 'tension' && afterOnly);
  const asking = step === 'agreement' || step === 'timer' ? null : lines.at(-1)?.text ?? null;
  return <View style={styles.turns}>
    <MoodiLine>
      <Text accessibilityLiveRegion="polite" style={turnStyles.text}>{paused ? 'This practice is paused in your plan.' : opening}</Text>
      {step === 'agreement' ? <>
        {problem}
        <View style={turnStyles.choices}>
          {paused ? null : <>
            <Reply primary label="Start" name={breathing ? 'Start breathing practice' : 'Start timer'} disabled={busy} onPress={tap(breathing ? breathe : () => void startTimer())} />
            <Reply label="I already did it" disabled={busy} onPress={tap(() => void go('outcome'))} />
          </>}
          {later}
        </View>
      </> : null}
    </MoodiLine>
    {lines.slice(1, asking === null ? undefined : -1).map((line, index) => line.role === 'user' ? <PersonLine key={index}>{line.text}</PersonLine>
      : <MoodiLine key={index}><Text style={turnStyles.text}>{line.text}</Text></MoodiLine>)}
    {step === 'before' ? <FadeIn still={reduceMotion}>
      <MoodiLine>
        <Text accessibilityLiveRegion="polite" style={turnStyles.text}>{asking}</Text>
        <View>
          <FeelingNow label="Before breathing" hint="Optional. You can stop any time." disabled={busy} tension={tensionNow} onChange={setTensionNow} />
          <BreathSoundToggle />
        </View>
        {problem}
        <View style={turnStyles.choices}>
          {/* The guide covers the chat, so it never opens over an answer still on its way: that answer may be about getting help. */}
          <Reply primary label="Start breathing" disabled={busy || answering} onPress={tap(startBreathing)} />
          {later}
        </View>
      </MoodiLine>
    </FadeIn> : null}
    {step === 'timer' ? <MoodiLine>
      <Text accessibilityLabel={`Practice time ${formatElapsed(elapsed)}`} style={styles.timer}>{formatElapsed(elapsed)}</Text>
      {problem}
      <View style={turnStyles.choices}>
        <Reply primary label="Finish" disabled={busy} onPress={tap(() => void go('outcome', stopped()))} />
        <Reply label={ticking ? 'Pause' : 'Resume'} disabled={busy} onPress={tap(ticking ? () => void pauseTimer() : resumeTimer)} />
        {later}
      </View>
    </MoodiLine> : null}
    {step === 'tension' && afterOnly ? <FadeIn still={reduceMotion}>
      <MoodiLine>
        <Text accessibilityLiveRegion="polite" style={turnStyles.text}>{asking}</Text>
        <FeelingNow label="After breathing" disabled={busy} tension={data.tension_after} onChange={value => rate({ tension_after: value })} />
        {problem}
        <View style={turnStyles.choices}>
          <Reply primary label="Continue" disabled={busy} onPress={tap(() => void next())} />
          {later}
        </View>
      </MoodiLine>
    </FadeIn> : null}
    {checking ? <FadeIn still={reduceMotion}>
      <WaveOutcome<ActivityOutcome> question={asking ?? ''} options={outcomes} outcome={data.outcome} tap={tap} onStep={onStep} later={later} error={error} busy={busy}
        draft={{ kind: 'practice', title: practiceName(action.settings), day: data.relevant_date }}
        onOutcome={outcome => setData({ ...data, outcome })} note={data.notes ?? ''} onNote={notes => setData({ ...data, notes: notes || null })}
        minutes={data.outcome === 'skipped' ? undefined
          : { text: minutesInput, onText: setMinutes, valid: parsePracticeMinutes(minutesInput) !== undefined }}
        canSave={data.outcome === 'skipped' || parsePracticeMinutes(minutesInput) !== undefined}
        onSave={() => void confirm(data.outcome === 'skipped' ? { ...data, actual_minutes: null } : data)}>
        {afterOnly ? <Felt data={data} busy={busy} onChange={tap(() => void go('tension'))} />
          // A skipped practice has nothing to rate, but ratings that are already there stay in view, because Save keeps them.
          : data.outcome === 'skipped' && data.tension_before === null && data.tension_after === null ? null
            : <View style={turnStyles.draftLine}><FeelingRecall data={data} disabled={busy} onChange={rate} /></View>}
      </WaveOutcome>
    </FadeIn> : null}
  </View>;
}

/** The two ratings given around a guided breath, as they will be saved. */
function Felt({ data, busy, onChange }: { data: PracticeAttemptData; busy: boolean; onChange: () => void }) {
  const { feeling } = practiceSummary(data);
  return <Pressable accessibilityRole="button" accessibilityLabel={`How you felt. ${feeling.map(item => item.spoken).join('. ')}. Change`} disabled={busy}
    onPress={onChange} style={({ pressed }) => [turnStyles.draftLine, styles.felt, pressed && turnStyles.pressed]}>
    <View style={styles.feltWords}>
      <Text style={turnStyles.draftLabel}>How you felt</Text>
      <Text style={turnStyles.draftValue}>{feeling.map(({ label, value }) => `${label}\u00a0${value === null ? 'not\u00a0rated' : `${value}/10`}`).join(' · ')}</Text>
    </View>
    <Text style={styles.change}>Change</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  turns: { gap: theme.spacing.medium },
  timer: { ...theme.type.page, color: theme.colors.panelText, fontVariant: ['tabular-nums'] },
  felt: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact },
  feltWords: { flex: 1, minWidth: 0, gap: 2 },
  change: { ...theme.type.label, color: theme.colors.panelAccent },
});
