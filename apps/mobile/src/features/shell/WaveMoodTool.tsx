import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FadeIn } from '@/ui/FadeIn';
import { theme } from '@/ui/theme';
import type { RatingAction, RatingEntry } from '../actions/actionTypes';
import { MoodConversationSummary } from '../actions/MoodConversationSummary';
import { otherMeasures } from '../actions/moodMeasures';
import { captureReflectionDraft } from '../actions/moodReflectionDomain';
import { MoodScale } from '../actions/MoodScale';
import { calendarDateValue } from '../journey/upcomingSessionDateTime';
import { appNow } from '../demo/appClock';
import { useMoodCheckIn, type MoodCheckIn } from '../actions/useMoodCheckIn';
import { useMoodReflection } from '../actions/useMoodReflection';
import { useMoodiPanel } from './MoodiPanel';
import { useToolLife, useSingleTaps, type WaveToolProps } from './useToolTurn';
import { moodReceipt } from './waveReceipt';
import { leftLine, moodLines, savedLine } from './waveTool';
import { Draft, MoodiLine, PersonLine, Reply, turnStyles, Typing } from './WaveTurn';
import { MoodCrisisPrompt } from './WaveCrisisSupport';

const ANSWER_LENGTH = 750;

/**
 * The mood check-in as a conversation. Everything it knows and does comes from `useMoodCheckIn`, shared with the guided
 * screen. What was answered steps back into the chat's own bubbles, so only the open question has a control.
 */
export function WaveMoodTool({ id, action, draft, active, reduceMotion, onStep, onAnswer, onReturnToChat }: WaveToolProps & {
  action: RatingAction; draft: RatingEntry;
  onReturnToChat: () => void;
}) {
  const { finishTool, waveConversation: { describeTool } } = useMoodiPanel();
  const tap = useSingleTaps();
  const checkIn = useMoodCheckIn({ action, draft, onClose: saved => {
    if (!saved) return;
    const today = saved.values.relevant_date === calendarDateValue(appNow());
    finishTool([...lines, savedLine(today ? 'Logged today’s mood.' : 'Logged your mood.', moodReceipt(saved))]);
  } });
  const { values, step, prepared, preparation, introduction, ratingPrompt, extraRatings, zone, busy, locked, error, missingMood, hasAnswers } = checkIn;
  const lines = moodLines(values, { introduction, prompt: ratingPrompt, ratings: extraRatings, step, timeZone: zone });
  const untouched = !hasAnswers && step === 'mood' && !checkIn.interruption;

  async function leave() {
    if (!untouched && !await checkIn.saveDraft()) return false;
    finishTool([...(prepared ? lines : []), leftLine(!untouched)]);
    return true;
  }
  useToolLife(busy || !untouched, async () => !busy && await leave());
  const day = values.relevant_date;
  useEffect(() => { describeTool(id, { text: prepared ? ratingPrompt : '', title: 'Mood check-in', day }); }, [day, describeTool, id, prepared, ratingPrompt]);
  const stage = checkIn.interruption ? 'support' : prepared ? step : 'preparing';
  const onStage = useEffectEvent(onStep);
  useEffect(() => { onStage(); }, [stage]);

  if (checkIn.interruption) return <MoodiLine>
    <MoodCrisisPrompt support={checkIn.interruption} onExit={onReturnToChat}
      onContinue={checkIn.acknowledgeInterruption} continueLabel={checkIn.openingCrisis ? 'Continue check-in' : 'Review check-in'} />
  </MoodiLine>;

  const later = <Reply quiet label={untouched ? 'Not now' : 'Finish later'} disabled={busy} onPress={tap(() => void leave())} />;
  if (!prepared) {
    const loading = preparation === undefined || preparation?.status === 'pending';
    return <MoodiLine>
      {loading ? <Typing still={reduceMotion} label="Moodi is getting your check-in ready" /> : <>
        <Text accessibilityRole="alert" style={turnStyles.text}>I couldn’t prepare your check-in. You can try again, or go on without AI.</Text>
        <View style={turnStyles.choices}>
          <Reply primary label="Try again" onPress={tap(checkIn.retryPreparation)} />
          <Reply label="Continue without AI" onPress={tap(checkIn.skipAI)} />
          {later}
        </View>
      </>}
    </MoodiLine>;
  }

  const problem = error ? <View>
    <Text accessibilityRole="alert" style={turnStyles.error}>{error}</Text>
    {!checkIn.confirmAttempted ? <View style={turnStyles.choices}>
      <Reply quiet label="Retry saving draft" disabled={busy} onPress={tap(() => void checkIn.saveDraft())} />
    </View> : null}
  </View> : null;
  const asking = step === 'mood' || step === 'additional_ratings' ? lines.at(-1)?.text : null;
  const said = asking ? lines.slice(0, -1) : lines;
  return <View style={styles.turns}>
    {said.map((line, index) => line.role === 'user' ? <PersonLine key={index}>{line.text}</PersonLine>
      : <MoodiLine key={index}><Text style={turnStyles.text}>{line.text}</Text></MoodiLine>)}
    <FadeIn key={step === 'reflection' ? checkIn.reflectionKey : step} still={reduceMotion}>
      {step === 'mood' ? <MoodiLine>
        <Text accessibilityLiveRegion="polite" style={turnStyles.text}>{asking}</Text>
        {values.context ? <View style={styles.context}>
          <Text style={turnStyles.text}>Already shared: {values.context}</Text>
          <Reply quiet label="Leave out" disabled={locked} onPress={tap(() => checkIn.update({ context: null }))} />
        </View> : null}
        <MoodScale label="Whole-day mood" low="Worst" high="Best" value={values.mood_value} disabled={locked} prominent presentation="endpoints"
          onChange={mood_value => checkIn.update({ mood_value, mood_label: null, scale_id: action.settings.configuration.scale?.id ?? null })} />
        {problem}
        <View style={turnStyles.choices}>
          <Reply primary label="Continue" disabled={locked || missingMood} onPress={tap(() => checkIn.next())} />
          {later}
        </View>
      </MoodiLine> : step === 'additional_ratings' ? <MoodiLine>
        <Text accessibilityLiveRegion="polite" style={turnStyles.text}>{asking}</Text>
        <View style={styles.scales}>
          {extraRatings.map(item => <MoodScale key={item.id} label={item.label} value={values[item.field] ?? null} disabled={locked}
            presentation="compact" low={item.id === 'sleep_quality' ? 'Poor' : 'Low'} high={item.id === 'sleep_quality' ? 'Good' : 'High'}
            onChange={score => checkIn.update({ [item.field]: score })} />)}
        </View>
        {problem}
        <View style={turnStyles.choices}>
          <Reply primary label="Continue" disabled={locked || extraRatings.every(item => values[item.field] == null)} onPress={tap(() => checkIn.next())} />
          <Reply label="Skip" disabled={locked} onPress={tap(() => checkIn.next(true))} />
          {later}
        </View>
      </MoodiLine> : step === 'reflection' ? <FollowUp checkIn={checkIn} actionId={action.id} active={active} reduceMotion={reduceMotion}
        onStep={onStep} onAnswer={onAnswer} tap={tap} problem={problem} later={later} onReturnToChat={onReturnToChat} />
      : <MoodiLine>
        <Text accessibilityLiveRegion="polite" style={turnStyles.text}>Does this look right?</Text>
        <Draft open draft={{ kind: 'mood', title: 'Mood check-in', day: values.relevant_date, lines: [
          { label: 'Mood', value: values.mood_label ?? `${values.mood_value}/10` },
          ...otherMeasures(values).map(measure => ({ label: measure.replace(/ \S+$/, ''), value: measure.replace(/^.* /, '') })),
        ] }}>
          <MoodConversationSummary draft={draft} values={values} locked={locked} review={checkIn.review} />
        </Draft>
        {problem}
        <View style={turnStyles.choices}>
          <Reply primary label={busy ? 'Saving…' : checkIn.confirmAttempted ? 'Try saving again' : 'Save'} disabled={busy || missingMood || checkIn.review.pending}
            onPress={tap(() => void checkIn.finish(true))} />
          <Reply label="Edit ratings" disabled={locked} onPress={tap(() => checkIn.move('mood'))} />
          {later}
        </View>
      </MoodiLine>}
    </FadeIn>
  </View>;
}

/** Moodi's own follow-up, answered in the message box. Mounted once per answer, so each one is asked for a single time. */
function FollowUp({ checkIn, actionId, active, reduceMotion, onStep, onAnswer, tap, problem, later, onReturnToChat }: Pick<WaveToolProps,
  'active' | 'reduceMotion' | 'onStep' | 'onAnswer'> & {
  checkIn: MoodCheckIn; actionId: string; tap: ReturnType<typeof useSingleTaps>; problem: React.ReactNode; later: React.ReactNode;
  onReturnToChat: () => void;
}) {
  const { values, entryId, writer, zone, locked, update, reviewFrom, manualReflection: manual } = checkIn;
  const [draft, setDraft] = useState(values.reflection_draft ?? '');
  const review = (next: typeof values) => reviewFrom('reflection', next);
  const { support, question, pending, unavailable, complete, canAddNote, answers, saveFailed, ...reflection } = useMoodReflection({ actionId, entryId, writer,
    values, initial: checkIn.initialReflection, timeZone: zone, manual, locked, update, onReview: review });
  const asked = Boolean(question) || canAddNote;
  const nothingLeft = !support && (complete || (manual && answers.length > 0));

  const latest = useRef({ write, send });
  function write(text: string) {
    setDraft(text);
    // Until the question is here nothing is stored: a new revision would make the server start its reply again.
    if (asked) update({ reflection_draft: text || null });
  }
  function send(text: string) {
    if (locked) return;
    if (!question) { review(captureReflectionDraft({ ...values, reflection_draft: text }, null)); return; }
    setDraft('');
    reflection.send(text);
  }
  useEffect(() => { latest.current = { write, send }; });
  const placeholder = canAddNote ? 'Add a note' : 'Answer Moodi';
  useEffect(() => {
    if (!active || (!asked && !pending)) return;
    onAnswer({ draft, placeholder, maxLength: ANSWER_LENGTH, waiting: !asked,
      onText: text => latest.current.write(text), onSend: text => latest.current.send(text) });
    return () => onAnswer(null);
  }, [active, asked, draft, onAnswer, pending, placeholder]);

  const onAsked = useEffectEvent(() => {
    // Words typed while waiting can be stored once the question has arrived.
    if (draft !== (values.reflection_draft ?? '')) update({ reflection_draft: draft || null });
    onStep();
  });
  useEffect(() => { if (asked && active) onAsked(); }, [asked, active]);
  const supportKind = support?.kind;
  const onSupportShown = useEffectEvent(onStep);
  useEffect(() => { if (supportKind && active) onSupportShown(); }, [supportKind, active]);
  const onNothingLeft = useEffectEvent(() => review({ ...values, reflection_draft: null }));
  useEffect(() => { if (nothingLeft) onNothingLeft(); }, [nothingLeft]);

  if (support) return <MoodiLine>
    <MoodCrisisPrompt support={support} onExit={onReturnToChat} continueLabel="Review check-in"
      onContinue={() => { checkIn.acknowledgeReview(support); review(values); }} />
  </MoodiLine>;

  if (pending || nothingLeft) return <MoodiLine>
    <Typing still={reduceMotion} />
    {pending ? <View style={turnStyles.choices}><Reply quiet label="Skip" disabled={locked} onPress={tap(reflection.review)} />{later}</View> : null}
  </MoodiLine>;
  return <MoodiLine>
    <Text accessibilityLiveRegion="polite" style={turnStyles.text}>
      {question ?? (unavailable ? saveFailed ? 'I couldn’t save your check-in, so I can’t reply yet.' : 'I couldn’t think of a reply. Your answers are still here.'
        : 'Anything you’d like to add?')}
    </Text>
    {problem}
    <View style={turnStyles.choices}>
      {unavailable ? <Reply primary label="Try again" disabled={locked} onPress={tap(reflection.retry)} /> : null}
      <Reply quiet={!unavailable} label={unavailable || values.reflection_draft?.trim() ? 'Review' : 'Skip'} disabled={locked}
        onPress={tap(reflection.review)} />
      {later}
    </View>
  </MoodiLine>;
}

const styles = StyleSheet.create({
  context: { gap: 4 },
  turns: { gap: theme.spacing.medium },
  scales: { gap: theme.spacing.small },
});
