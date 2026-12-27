import { useEffect, useEffectEvent, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FadeIn } from '@/ui/FadeIn';
import { theme } from '@/ui/theme';
import type { RatingAction, RatingEntry } from '../actions/actionTypes';
import { MoodConversationSummary } from '../actions/MoodConversationSummary';
import { otherMeasures } from '../actions/moodMeasures';
import { captureReflectionDraft, hasMoodSummaryContent } from '../actions/moodReflectionDomain';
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

const ANSWER_LENGTH = 750;

/**
 * The mood check-in as a conversation. Everything it knows and does comes from `useMoodCheckIn`, shared with the guided
 * screen. What was answered steps back into the chat's own bubbles, so only the open question has a control.
 */
export function WaveMoodTool({ id, action, draft, active, reduceMotion, onStep, onAnswer }: WaveToolProps & {
  action: RatingAction; draft: RatingEntry;
}) {
  const { finishTool, waveConversation: { describeTool, setDraft } } = useMoodiPanel();
  const tap = useSingleTaps();
  const checkIn = useMoodCheckIn({ action, draft, onClose: saved => {
    if (!saved) return;
    const today = saved.values.relevant_date === calendarDateValue(appNow());
    finishTool([...lines, savedLine(today ? 'Logged today’s mood.' : 'Logged your mood.', moodReceipt(saved))]);
  } });
  const { values, step, prepared, preparation, introduction, ratingPrompt, extraRatings, zone, busy, locked, error, missingMood } = checkIn;
  const lines = moodLines(values, { introduction, prompt: ratingPrompt, ratings: extraRatings, step, timeZone: zone });
  const untouched = missingMood && step === 'mood';

  async function leave() {
    if (!untouched && !await checkIn.saveDraft()) return false;
    // Words still in the message box were an answer, and are in the draft now.
    if (step === 'reflection') setDraft('');
    finishTool([...(prepared ? lines : []), leftLine(!untouched)]);
    return true;
  }
  useToolLife(!untouched, leave);
  const day = values.relevant_date;
  useEffect(() => { describeTool(id, { text: prepared ? ratingPrompt : '', title: 'Mood check-in', day }); }, [day, describeTool, id, prepared, ratingPrompt]);
  const stage = prepared ? step : 'preparing';
  const onStage = useEffectEvent(onStep);
  useEffect(() => { onStage(); }, [stage]);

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
        onStep={onStep} onAnswer={onAnswer} tap={tap} problem={problem} later={later} />
      : <MoodiLine>
        <Text accessibilityLiveRegion="polite" style={turnStyles.text}>Does this look right?</Text>
        <Draft open draft={{ kind: 'mood', title: 'Mood check-in', day: values.relevant_date, lines: [
          { label: 'Mood', value: values.mood_label ?? `${values.mood_value}/10` },
          ...otherMeasures(values).map(measure => ({ label: measure.replace(/ \S+$/, ''), value: measure.replace(/^.* /, '') })),
          ...(values.session_note ? [{ label: 'For your next session', value: values.session_note }] : []),
        ] }}>
          {hasMoodSummaryContent(values) ? <MoodConversationSummary actionId={action.id} entryId={checkIn.entryId} values={values}
            writer={checkIn.writer} locked={locked} allowAI={!checkIn.continueWithoutAI} showRatings={false} /> : null}
        </Draft>
        {problem}
        <View style={turnStyles.choices}>
          <Reply primary label={busy ? 'Saving…' : checkIn.confirmAttempted ? 'Try saving again' : 'Save'} disabled={busy || missingMood}
            onPress={tap(() => void checkIn.finish(true))} />
          <Reply label="Edit ratings" disabled={locked} onPress={tap(() => checkIn.move('mood'))} />
          {later}
        </View>
      </MoodiLine>}
    </FadeIn>
  </View>;
}

/** Moodi's own follow-up, answered in the message box. Mounted once per answer, so each one is asked for a single time. */
function FollowUp({ checkIn, actionId, active, reduceMotion, onStep, onAnswer, tap, problem, later }: Pick<WaveToolProps,
  'active' | 'reduceMotion' | 'onStep' | 'onAnswer'> & {
  checkIn: MoodCheckIn; actionId: string; tap: ReturnType<typeof useSingleTaps>; problem: React.ReactNode; later: React.ReactNode;
}) {
  const { waveConversation: { draft, setDraft } } = useMoodiPanel();
  const { values, entryId, writer, zone, locked, update, reviewFrom, manualReflection: manual } = checkIn;
  const review = (next: typeof values) => { setDraft(''); reviewFrom('reflection', next); };
  const { question, pending, unavailable, proposed, complete, canAddNote, answers, saveFailed, ...reflection } = useMoodReflection({ actionId, entryId, writer,
    values, initial: checkIn.initialReflection, timeZone: zone, manual, locked, update, onReview: review });
  const asked = Boolean(question) || canAddNote;
  const nothingLeft = (complete && !proposed) || (manual && answers.length > 0);

  const latest = useRef({ write, send });
  function write(text: string) {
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
    onAnswer({ placeholder, maxLength: ANSWER_LENGTH, waiting: !asked,
      onText: text => latest.current.write(text), onSend: text => latest.current.send(text) });
    return () => onAnswer(null);
  }, [active, asked, onAnswer, pending, placeholder]);

  const onAsked = useEffectEvent(() => {
    // An answer left in the draft comes back to the box. Words written while waiting are already there.
    if (!draft.trim() && values.reflection_draft) setDraft(values.reflection_draft);
    onStep();
  });
  useEffect(() => { if (asked && active) onAsked(); }, [asked, active]);
  const onNothingLeft = useEffectEvent(() => review({ ...values, reflection_draft: null }));
  useEffect(() => { if (nothingLeft) onNothingLeft(); }, [nothingLeft]);

  if (pending || nothingLeft) return <MoodiLine>
    <Typing still={reduceMotion} />
    {pending ? <View style={turnStyles.choices}><Reply quiet label="Skip" disabled={locked} onPress={tap(reflection.review)} />{later}</View> : null}
  </MoodiLine>;
  return <MoodiLine>
    <Text accessibilityLiveRegion="polite" style={turnStyles.text}>
      {question ?? (proposed ? 'Want to bring this to your next session?'
        : unavailable ? saveFailed ? 'I couldn’t save your check-in, so I can’t reply yet.' : 'I couldn’t think of a reply. Your answers are still here.'
        : 'Anything you’d like to add?')}
    </Text>
    {proposed ? <View style={turnStyles.draft}><Text style={turnStyles.draftValue}>{proposed}</Text></View> : null}
    {problem}
    <View style={turnStyles.choices}>
      {proposed ? <>
        <Reply primary label="Bring it" disabled={locked} onPress={tap(() => review({ ...values, reflection_draft: null, session_note: proposed }))} />
        <Reply label="Leave it out" disabled={locked} onPress={tap(() => review({ ...values, reflection_draft: null, session_note: null }))} />
      </> : <>
        {unavailable ? <Reply primary label="Try again" disabled={locked} onPress={tap(reflection.retry)} /> : null}
        <Reply quiet={!unavailable} label={unavailable || values.reflection_draft?.trim() ? 'Review' : 'Skip'} disabled={locked}
          onPress={tap(reflection.review)} />
      </>}
      {later}
    </View>
  </MoodiLine>;
}

const styles = StyleSheet.create({
  turns: { gap: theme.spacing.medium },
  scales: { gap: theme.spacing.small },
});
