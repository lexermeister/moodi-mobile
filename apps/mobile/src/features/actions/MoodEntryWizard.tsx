import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';
import { useLayoutEffect, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { RatingAction, RatingEntry, RatingEntryValues } from './actionTypes';
import { FEELINGS, MEASUREMENTS, type MoodStep } from './moodWizardDomain';
import { MoodOpeningCard, MoodPreparationWait } from './MoodOpeningCard';
import { contextualMoodQuestionText, formatMoodOpening, moodQuestionText, type MoodQuestionTarget } from './moodPreparationDomain';
import { MoodScale } from './MoodScale';
import { MoodConversationSummary } from './MoodConversationSummary';
import { MoodReflectionStep } from './MoodReflectionStep';
import { captureReflectionDraft } from './moodReflectionDomain';
import { capturedDate, useMoodCheckIn } from './useMoodCheckIn';
import { MoodiWave } from '@/ui/MoodiWave';
import { GuidedActionFooter, GuidedActionNavigation, GuidedActionProgress, guidedStyles } from './GuidedActionUI';
import { MoodCrisisPrompt } from '../shell/WaveCrisisSupport';

const titles: Record<Exclude<MoodStep, 'reflection'>, string> = {
  mood: 'How do you feel today?', additional_ratings: 'A few more ratings',
  feelings: 'Want to say a little more about how you felt?', intensity: 'How strong was that feeling?',
  context: 'What was happening?', thoughts: 'What went through your mind?',
  actions_taken: 'What did you do?', review: 'Review your entry',
};

function dateLabel(values: RatingEntryValues) {
  return capturedDate(values).toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC',
  });
}

export function MoodEntryWizard({ action, draft, onClose, onReturnToChat, onStartedChange }: {
  action: RatingAction; draft: RatingEntry; onClose: () => void;
  onReturnToChat?: () => void; onStartedChange?: (started: boolean) => void;
}) {
  const { entryId, adaptive, writer, values, update, zone, ratingPrompt, preparation, retryPreparation, prepared, skipAI,
    steps, step, stepIndex, move, back, next, reviewFrom, changeDate, extraRatings, lastRating, missingMood,
    reflectionKey, initialReflection, manualReflection, busy, error, confirmAttempted, locked, finish, saveDraft, hasAnswers,
    review, interruption, openingCrisis, acknowledgeReview, acknowledgeInterruption,
  } = useMoodCheckIn({ action, draft, onClose });
  const question = (target: MoodQuestionTarget, fallback: string) => moodQuestionText(preparation, target, fallback, zone);
  const [editingDate, setEditingDate] = useState(false);
  const [dateInput, setDateInput] = useState(() => capturedDate(values).toISOString().slice(0, 10));
  const [timeInput, setTimeInput] = useState(() => capturedDate(values).toISOString().slice(11, 16));
  const [dateError, setDateError] = useState<string | null>(null);
  const started = hasAnswers || busy || Boolean(interruption) || values.entry_time !== draft.values.entry_time ||
    (editingDate && (dateInput !== capturedDate(values).toISOString().slice(0, 10) || timeInput !== capturedDate(values).toISOString().slice(11, 16)));
  useLayoutEffect(() => { onStartedChange?.(started); }, [onStartedChange, started]);
  const labelInput = action.settings.configuration.input_kind === 'label';
  async function saveDate() {
    const problem = await changeDate(dateInput, timeInput);
    setDateError(problem);
    if (!problem) setEditingDate(false);
  }
  const textInput = (label: string, field: 'custom_feeling' | 'context' | 'thoughts' | 'actions_taken', placeholder: string, maxLength: number) =>
    <View style={styles.inputRow}><TextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor="#AAA5B5" value={values[field] ?? ''}
      onChangeText={text => update({ [field]: text })} maxLength={maxLength} returnKeyType="done" onSubmitEditing={() => next()}
      editable={!locked} style={[styles.input, styles.grow]} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Save ${label} and continue`} disabled={locked} onPress={() => next()}
        style={[styles.send, locked && styles.disabled]}><Text style={styles.sendText}>↑</Text></Pressable></View>;
  const button = (label: string, press: () => void, secondary = false, disabled = false) =>
    <View style={secondary ? styles.optional : styles.main}>
      <Button agent variant={secondary ? 'tertiary' : 'primary'} label={label} disabled={disabled} onPress={press} />
    </View>;
  const reviewItem = (label: string, answer: string) => <View key={label} style={styles.reviewRow}>
    <View style={styles.answer}><Text style={styles.hint}>{label}</Text><Text style={styles.body}>{answer}</Text></View>
  </View>;
  const exit = onReturnToChat ?? onClose;
  const exitLabel = onReturnToChat ? 'Back to Moodi chat' : 'Close check-in';
  if (interruption) return <ScrollView style={guidedStyles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <MoodCrisisPrompt support={interruption} onExit={exit} exitLabel={exitLabel}
      onContinue={acknowledgeInterruption} continueLabel={openingCrisis ? 'Continue check-in' : 'Review check-in'} />
  </ScrollView>;
  return <View style={guidedStyles.sheet}>
    <GuidedActionNavigation onReturnToChat={onReturnToChat}
      back={prepared && (stepIndex > 0 || step === 'reflection') ? {
        label: step === 'reflection' ? '‹ Back to ratings' : '‹ Back', disabled: locked,
        onPress: back,
      } : undefined}
      save={{ label: 'Save draft', accessibilityLabel: 'Save and close mood check-in', disabled: busy,
        onPress: () => void finish(false) }} />
    {prepared && stepIndex >= 0 ? <GuidedActionProgress step={stepIndex + 1} total={steps.length} /> : null}
    {!prepared ? <MoodPreparationWait preparation={preparation} onRetry={retryPreparation} onContinueWithoutAI={skipAI} /> : step === 'reflection' ?
      <MoodReflectionStep key={reflectionKey} actionId={action.id} entryId={entryId} writer={writer}
        values={values} initial={initialReflection} timeZone={zone} ratingPrompt={ratingPrompt}
        manual={manualReflection}
        locked={locked} error={error} update={update}
        onReview={answers => reviewFrom('reflection', answers)} onSupportExit={exit} supportExitLabel={exitLabel}
        onReviewSupport={support => { acknowledgeReview(support); reviewFrom('reflection', values); }} /> : <>
    <ScrollView key={step} style={guidedStyles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      {step === 'mood' ? <>
        <Pressable accessibilityRole="button" accessibilityLabel="Edit entry date and time" onPress={() => setEditingDate(value => !value)} style={styles.dateChip}>
          <SymbolView name={{ ios: 'calendar', android: 'calendar_today', web: 'calendar_today' }} size={16} tintColor={theme.colors.panelMuted} />
          <Text style={styles.dateText}>{dateLabel(values)}</Text>
          <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} size={16} tintColor={theme.colors.panelAccent} />
        </Pressable>
        {editingDate ? <View style={styles.dateEditor}>
          <TextInput accessibilityLabel="Entry date" value={dateInput} onChangeText={setDateInput} editable={!locked} placeholder="YYYY-MM-DD" placeholderTextColor="#AAA5B5" style={styles.dateField} />
          <TextInput accessibilityLabel="Entry time" value={timeInput} onChangeText={setTimeInput} editable={!locked} placeholder="HH:MM" placeholderTextColor="#AAA5B5" style={styles.dateField} />
          <Button agent disabled={locked} label="Save date and time" onPress={() => void saveDate()} />
          {dateError ? <Text accessibilityRole="alert" style={styles.error}>{dateError}</Text> : null}
        </View> : null}
      </> : !adaptive && step !== 'additional_ratings' ? <Text style={styles.savedBadge}>✓  Mood saved{values.mood_value !== null ? ` · ${values.mood_value}/10` : ''}</Text> : null}
      {step === 'mood' ? <MoodOpeningCard preparation={preparation} timeZone={zone} compact={adaptive} /> : null}
      {step !== 'additional_ratings' ? <Text accessibilityRole="header" style={styles.title}>{step === 'mood' ? ratingPrompt : step === 'review' ? titles[step] : question(step, titles[step])}</Text> : null}
      {step === 'mood' ? <>{adaptive ? null : <Text style={styles.body}>Think about how the day felt overall.</Text>}
        {labelInput ? <View style={styles.inputRow}>
          <TextInput accessibilityLabel="Mood in your own words" editable={!locked} maxLength={120}
            value={values.mood_label ?? ''} placeholder="In your own words…" placeholderTextColor="#AAA5B5"
            style={[styles.input, styles.grow]} onChangeText={text => update({ mood_label: text || null })} />
        </View> : <MoodScale label="Whole-day mood" low="Worst" high="Best" value={values.mood_value} disabled={locked} prominent
          presentation="endpoints"
          onChange={mood_value => update({ mood_value, mood_label: null, scale_id: action.settings.configuration.scale?.id ?? null })} />}
        {labelInput && action.settings.configuration.context_enabled ?
          <TextInput accessibilityLabel="Optional context" style={styles.input} editable={!locked}
            placeholder="Anything you’d like to add?" placeholderTextColor="#AAA5B5" maxLength={2000}
            value={values.context ?? ''} onChangeText={context => update({ context })} /> : null}
        </> : null}
      {step === 'additional_ratings' ? <>
        <Text accessibilityRole="header" style={styles.title}>{extraRatings.length === 1
          ? `How was your ${extraRatings[0].label.toLowerCase()}?` : titles.additional_ratings}</Text>
        <Text style={styles.hint}>{adaptive ? `Mood · ${values.mood_label ?? `${values.mood_value}/10`}. ` : ''}You can skip this.</Text>
        {extraRatings.map(item =>
            <MoodScale key={item.id} label={item.label} value={values[item.field] ?? null} disabled={locked} presentation="compact"
              description={adaptive ? null : contextualMoodQuestionText(preparation, item.id, zone)}
              low={item.id === 'sleep_quality' ? 'Poor' : 'Low'} high={item.id === 'sleep_quality' ? 'Good' : 'High'}
              onChange={score => update({ [item.field]: score })} />)}</> : null}
      {step === 'feelings' ? <><Text style={styles.body}>Tell me in your own words. You can include what happened or what you did.</Text>
        <View style={styles.chips}>{FEELINGS.map(feeling => {
          const checked = values.feelings?.includes(feeling) ?? false;
          return <Pressable key={feeling} accessibilityRole="checkbox" accessibilityLabel={feeling}
            accessibilityState={{ checked, disabled: locked }} disabled={locked}
            onPress={() => update({ feelings: checked ? values.feelings?.filter(item => item !== feeling) : [...values.feelings ?? [], feeling] })}
            style={[styles.chip, checked && styles.selected]}><Text style={checked ? styles.selectedText : styles.body}>{feeling}</Text></Pressable>;
        })}</View>{textInput('Feeling in your own words', 'custom_feeling', 'I felt…', 500)}</> : null}
      {step === 'intensity' ? <><Text style={styles.body}>{[...values.feelings ?? [], values.custom_feeling].filter(Boolean).join(', ')}</Text>
        <MoodScale label="Feeling intensity" low="Not strong" high="Very strong" value={values.feeling_intensity ?? null} disabled={locked} allowDirectEntry onChange={feeling_intensity => update({ feeling_intensity })} /></> : null}
      {step === 'context' && preparation?.status === 'ready' && preparation.opening?.reflection_prompt ?
        <Text style={styles.body}>{formatMoodOpening(preparation.opening.reflection_prompt, zone)}</Text> : null}
      {step === 'context' ? textInput('What was happening?', 'context', 'What was going on at the time?', 2000) : null}
      {step === 'thoughts' ? textInput('What went through your mind?', 'thoughts', 'Write whatever you remember…', 2000) : null}
      {step === 'actions_taken' ? textInput('What did you do?', 'actions_taken', 'What did you do next?', 2000) : null}
      {step === 'review' ? <View style={styles.review}>
        <View style={styles.reviewMood}><View style={styles.waveIcon}><MoodiWave width={20} /></View><Text style={styles.reviewMoodTitle}>Whole-day mood</Text>
          <Text style={styles.reviewScore}>{values.mood_label ?? values.mood_value ?? '—'}{!labelInput && <Text style={styles.reviewOutOf}> / 10</Text>}</Text></View>
        <Text style={styles.reviewDate}>{dateLabel(values)}</Text>
        {MEASUREMENTS.filter(item => action.settings.what_to_record.includes(item.id)).map(item => {
          const score = values[item.field];
          if (adaptive && score == null) return null;
          return reviewItem(item.label, score == null ? 'Skipped' : `${score} / 10`);
        })}
        {!adaptive && values.feeling_intensity != null
          ? reviewItem('Feeling intensity', `${values.feeling_intensity} / 10`) : null}
        <MoodConversationSummary draft={draft} values={values} locked={locked} review={review} />
      </View> : null}
      {error ? <><Text accessibilityRole="alert" style={styles.error}>{error}</Text>
        {!confirmAttempted ? button('Retry saving draft', () => void saveDraft(), true, busy) : null}</> : null}
    </ScrollView>
    <GuidedActionFooter horizontal>
      {step === 'review' ? <>
        {button(adaptive ? 'Edit ratings' : 'Edit entry', () => move('mood'), true, locked)}
        <View style={styles.main}>
          <Button agent label={confirmAttempted ? 'Retry confirmation' : adaptive ? 'Finish check-in' : 'Confirm entry'}
            disabled={busy || missingMood || review.pending} onPress={() => void finish(true)} />
        </View>
      </> : adaptive ? <>
        {lastRating ? button('Review check-in', () => reviewFrom(step, captureReflectionDraft(values)), true, locked || missingMood) : null}
        {!confirmAttempted ? button('Continue', () => next(), false, locked || missingMood) : null}
      </> : <>
        {step !== 'mood' ? button('Skip', () => next(true), true, locked) : null}
        {button('Continue', () => next(), false, locked || (step === 'mood' && values.mood_value === null))}
        {button('Review now', () => move('review'), true, locked || missingMood)}
      </>}
    </GuidedActionFooter>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  content: guidedStyles.content, title: guidedStyles.title,
  body: guidedStyles.body, hint: guidedStyles.caption,
  savedBadge: { alignSelf: 'flex-start', backgroundColor: '#2D473D', color: '#ACE3C8', fontWeight: '800', overflow: 'hidden', paddingHorizontal: 11, paddingVertical: 8, borderRadius: 16 },
  dateChip: { alignSelf: 'flex-start', minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small, borderWidth: 1, borderColor: theme.colors.panelLine, backgroundColor: theme.colors.panelSurface, padding: theme.spacing.compact, borderRadius: theme.radius.pill },
  dateText: { color: theme.colors.panelMuted, fontWeight: '700', fontSize: 13 }, dateEditor: { gap: 8 },
  dateField: guidedStyles.input,
  inputRow: { flexDirection: 'row', gap: theme.spacing.small },
  input: guidedStyles.input,
  grow: { flex: 1, minWidth: 0 },
  send: { width: 47, minHeight: 48, borderRadius: 12, backgroundColor: theme.colors.panelAccent, alignItems: 'center', justifyContent: 'center' },
  sendText: { color: theme.colors.panelInk, fontSize: 25 }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: theme.control.target, justifyContent: 'center', borderWidth: 1, borderColor: theme.colors.panelLine, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 22 }, selected: { backgroundColor: theme.colors.panelAccent },
  selectedText: { color: theme.colors.panelInk, fontWeight: '700' }, review: { padding: 14, backgroundColor: theme.colors.panelSurface, borderRadius: 15, gap: 4, borderWidth: 1, borderColor: theme.colors.panelLine },
  reviewMood: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingBottom: 12 }, waveIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.panelSelected },
  reviewMoodTitle: { flex: 1, color: theme.colors.panelText, ...theme.type.secondary, fontWeight: '600' }, reviewScore: { color: theme.colors.panelAccent, fontSize: 28, fontWeight: '800' }, reviewOutOf: { color: theme.colors.panelMuted, ...theme.type.caption, fontWeight: '500' },
  reviewDate: { color: theme.colors.panelMuted, ...theme.type.caption, paddingVertical: 9, borderTopWidth: 1, borderTopColor: theme.colors.panelLine },
  reviewRow: { flexDirection: 'row', gap: 10, alignItems: 'center', borderTopWidth: 1, borderTopColor: theme.colors.panelLine, paddingVertical: 9 },
  answer: { flex: 1, gap: 2 },
  main: { flex: 1, minWidth: 92 },
  optional: { flexShrink: 1, minWidth: 52 },
  disabled: { opacity: 0.4 }, error: guidedStyles.error,
});
