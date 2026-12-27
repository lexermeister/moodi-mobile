import { useEffect, useEffectEvent } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FadeIn } from '@/ui/FadeIn';
import { theme } from '@/ui/theme';
import type { ScheduledReminderDay } from '../reminders/reminderTypes';
import { formatElapsed, outcomeLabels } from '../actions/activityFlowDomain';
import type { ActivityOutcome } from '../actions/activityTypes';
import { MoodScale } from '../actions/MoodScale';
import { parsePracticeMinutes, practiceTitle } from '../actions/practiceFlowDomain';
import type { PracticeAttemptData } from '../actions/practiceTypes';
import { usePracticeCheckIn } from '../actions/usePracticeCheckIn';
import { useMoodiPanel } from './MoodiPanel';
import { useToolLife, useSingleTaps, type WaveToolProps } from './useToolTurn';
import type { WaveLine } from './waveConversation';
import { practiceName, practiceReceipt } from './waveReceipt';
import { answeredWith, leftLine, moodiLine, practiceOpening, practiceQuestion, savedLine, spokenPractice } from './waveTool';
import { WaveOutcome } from './WaveOutcome';
import { MoodiLine, Reply, turnStyles, Typing } from './WaveTurn';

const outcomes = (['completed', 'partly_completed', 'stopped_early', 'skipped'] as const).map(value => [value, outcomeLabels[value]] as const);
const ignore = () => undefined;

/**
 * Breathing or relaxation as a turn in the chat. The timer, the draft and the confirmation are `usePracticeCheckIn`, shared
 * with the guided screen, and breathing opens the same full-screen guide.
 */
export function WavePracticeTool({ id, actionId, reminderDay, reduceMotion, onStep, onBreathe }: WaveToolProps & {
  actionId: string; reminderDay?: ScheduledReminderDay;
}) {
  const { finishTool, waveConversation: { describeTool } } = useMoodiPanel();
  const tap = useSingleTaps();
  const { action, data, setData, step, minutesInput, setMinutes, loading, busy, error, reload, ticking, elapsed, breathing, breathe, go,
    startTimer, resumeTimer, pauseTimer, stopped, confirm, saveDraft } = usePracticeCheckIn({ actionId, reminderDay, resume: true, onBreathe,
    onClose: ignore, onStepChange: ignore, onSaved: saved => {
      if (!action) return;
      finishTool([...lines, moodiLine(question), answeredWith(outcomeLabels[saved.outcome!], saved.notes),
        savedLine(`Logged ${spokenPractice(action.settings, breathing)}.`, practiceReceipt(action, saved))]);
    } });
  const opening = action ? practiceOpening(action.settings, breathing) : '';
  const lines: WaveLine[] = opening ? [{ role: 'assistant', text: opening, seen: true }] : [];
  const question = practiceQuestion(data, action?.settings.duration_minutes ?? null, breathing);
  const untouched = step === 'agreement';

  async function leave() {
    if (!untouched && !await saveDraft()) return false;
    finishTool([...lines, leftLine(!untouched)]);
    return true;
  }
  useToolLife(!untouched, leave);
  const title = action ? practiceTitle(action.settings) : 'Practice';
  const day = data.relevant_date;
  useEffect(() => { describeTool(id, { text: opening, title, day }); }, [day, describeTool, id, opening, title]);
  const stage = loading ? 'loading' : step;
  const onStage = useEffectEvent(onStep);
  useEffect(() => { onStage(); }, [stage]);

  const later = <Reply quiet label={untouched ? 'Not now' : 'Finish later'} disabled={busy} onPress={tap(() => void leave())} />;
  const problem = error ? <Text accessibilityRole="alert" style={turnStyles.error}>{error}</Text> : null;
  if (loading) return <MoodiLine><Typing still={reduceMotion} label="Opening your practice" /></MoodiLine>;
  if (!action) return <MoodiLine>
    <Text accessibilityRole="alert" style={turnStyles.text}>{error ?? 'I couldn’t open your practice.'}</Text>
    <View style={turnStyles.choices}><Reply primary label="Try again" onPress={tap(reload)} />{later}</View>
  </MoodiLine>;

  const paused = action.state !== 'active';
  // The guide and the timer have both stepped back into one line by the time there is a result to check.
  const checking = step !== 'agreement' && step !== 'timer';
  return <View style={styles.turns}>
    <MoodiLine>
      <Text accessibilityLiveRegion="polite" style={turnStyles.text}>{paused ? 'This practice is paused in your plan.' : opening}</Text>
      {untouched ? <>
        {problem}
        <View style={turnStyles.choices}>
          {paused ? null : <>
            <Reply primary label="Start" name={breathing ? 'Start breathing' : 'Start timer'} disabled={busy} onPress={tap(breathing ? breathe : () => void startTimer())} />
            <Reply label="I already did it" disabled={busy} onPress={tap(() => void go('outcome'))} />
          </>}
          {later}
        </View>
      </> : null}
    </MoodiLine>
    {step === 'timer' ? <MoodiLine>
      <Text accessibilityLabel={`Practice time ${formatElapsed(elapsed)}`} style={styles.timer}>{formatElapsed(elapsed)}</Text>
      {problem}
      <View style={turnStyles.choices}>
        <Reply primary label="Finish" disabled={busy} onPress={tap(() => void go('outcome', stopped()))} />
        <Reply label={ticking ? 'Pause' : 'Resume'} disabled={busy} onPress={tap(ticking ? () => void pauseTimer() : resumeTimer)} />
        {later}
      </View>
    </MoodiLine> : null}
    {checking ? <FadeIn still={reduceMotion}>
      <WaveOutcome<ActivityOutcome> question={question} options={outcomes} outcome={data.outcome} tap={tap} onStep={onStep} later={later} error={error} busy={busy}
        draft={{ kind: 'practice', title: practiceName(action.settings), day: data.relevant_date }}
        onOutcome={outcome => setData({ ...data, outcome })} note={data.notes ?? ''} onNote={notes => setData({ ...data, notes: notes || null })}
        minutes={data.outcome === 'skipped' ? undefined
          : { text: minutesInput, onText: setMinutes, valid: parsePracticeMinutes(minutesInput) !== undefined }}
        canSave={data.outcome === 'skipped' || parsePracticeMinutes(minutesInput) !== undefined}
        onSave={() => void confirm(data.outcome === 'skipped' ? { ...data, actual_minutes: null } : data)}>
        <Tension data={data} busy={busy} onStep={onStep} onChange={ratings => setData(current => ({ ...current, ...ratings }))} />
      </WaveOutcome>
    </FadeIn> : null}
  </View>;
}

/**
 * The guided screen's two ratings, in the card. Both can stay unset, and one set by accident can be cleared. A skipped
 * practice has nothing to rate, but ratings that are already there stay in view, because Save keeps them.
 */
function Tension({ data, busy, onChange, onStep }: {
  data: PracticeAttemptData; busy: boolean; onStep: () => void;
  onChange: (ratings: Partial<Pick<PracticeAttemptData, 'tension_before' | 'tension_after'>>) => void;
}) {
  const rated = data.tension_before !== null || data.tension_after !== null;
  const onCleared = useEffectEvent(onStep);
  useEffect(() => { if (!rated) onCleared(); }, [rated]);
  if (data.outcome === 'skipped' && !rated) return null;
  return <View role="group" accessibilityLabel="Tension before and after, optional" style={[turnStyles.draftLine, styles.tension]}>
    <View style={styles.tensionHead}>
      <View style={styles.tensionWords}>
        <Text style={turnStyles.draftLabel}>Looking back (optional)</Text>
        <Text style={turnStyles.draftDay}>0 relaxed, 10 very tense</Text>
      </View>
      {rated ? <Pressable accessibilityRole="button" accessibilityLabel="Clear tension ratings" disabled={busy}
        onPress={() => onChange({ tension_before: null, tension_after: null })} style={({ pressed }) => [styles.clear, pressed && turnStyles.pressed]}>
        <Text style={styles.clearText}>Clear</Text>
      </Pressable> : null}
    </View>
    <MoodScale label="Tension before" presentation="compact" low="Fully relaxed" high="Extremely tense" disabled={busy}
      value={data.tension_before} onChange={value => onChange({ tension_before: value })} />
    <MoodScale label="Tension after" presentation="compact" low="Fully relaxed" high="Extremely tense" disabled={busy}
      value={data.tension_after} onChange={value => onChange({ tension_after: value })} />
  </View>;
}

const styles = StyleSheet.create({
  turns: { gap: theme.spacing.medium },
  timer: { ...theme.type.page, color: theme.colors.panelText, fontVariant: ['tabular-nums'] },
  tension: { gap: theme.spacing.small },
  // As tall as Clear, with words short enough to stay beside it: the first rating must not move the slider under the finger.
  tensionHead: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact },
  tensionWords: { flex: 1, minWidth: 0 },
  clear: { minHeight: theme.control.target, justifyContent: 'center' },
  clearText: { ...theme.type.label, color: theme.colors.panelAccent },
});
