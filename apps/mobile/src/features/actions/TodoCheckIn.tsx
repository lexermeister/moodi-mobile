import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';
import { AgreedTask } from './AgreedTask';
import { GuidedActionFooter, guidedStyles } from './GuidedActionUI';
import { saveTodoOutcome } from './actionsApi';
import { dayInZone } from './moodSchedule';
import { canReportTodoDate, todoOccurrenceDate, todoOccurrenceCompleted, todoDueDateLabel, todoScheduleLabel } from './todoDates';
import { latestTodoOutcome, todoOutcomeLabels, todoTitle, type TodoAction, type TodoOutcomeStatus } from './todoTypes';
import { appNow } from '../demo/appClock';

export function TodoCheckIn({ action, occurrenceDate, onSaved }: {
  action: TodoAction;
  occurrenceDate?: string | null;
  onSaved: (action: TodoAction) => void;
}) {
  const recurring = Boolean(action.schedule?.repeat);
  const timeZone = action.schedule?.time_zone ?? action.reminder?.time_zone ??
    Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = dayInZone(appNow(), timeZone).key;
  const initialDate = occurrenceDate ?? todoOccurrenceDate(action) ?? (recurring ? '' : today);
  const [date, setDate] = useState(initialDate);
  const [editing, setEditing] = useState(false);
  const [outcome, setOutcome] = useState<TodoOutcomeStatus | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const occurrence = recurring ? date : null;
  const recorded = latestTodoOutcome(action, occurrence);
  const completed = Boolean(action.completed_at || (occurrence && todoOccurrenceCompleted(action, occurrence)));
  const validDate = canReportTodoDate(action, date, today, occurrenceDate);
  const canSave = validDate && !completed;
  const title = todoTitle(action.title, action.settings.exact_task);
  const description = action.settings.exact_task.trim();
  const schedule = todoScheduleLabel(action, validDate ? occurrence : null);

  async function save(status: TodoOutcomeStatus, text = '') {
    if (!canSave || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveTodoOutcome(action, { outcome: status, date, occurrence, note: text, timeZone }));
      setEditing(false);
      setOutcome(null);
      setNote('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the outcome. Try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const status = completed ? 'Completed' : recorded && todoOutcomeLabels[recorded.outcome];
  return <View style={guidedStyles.sheet}>
    <ScrollView style={guidedStyles.scroll} contentContainerStyle={guidedStyles.content} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={guidedStyles.title}>{title}</Text>
      {description.toLowerCase().replace(/[.!?]$/, '') !== title.toLowerCase() ?
        <AgreedTask dark task={description} /> : null}
      {editing ? <>
        <View style={styles.field}>
          <Text style={guidedStyles.caption}>Outcome date</Text>
          <TextInput accessibilityLabel="Outcome date" value={date} onChangeText={setDate} editable={!busy}
            placeholder="YYYY-MM-DD" placeholderTextColor={theme.colors.panelMuted} maxLength={10}
            style={guidedStyles.input} />
          {date && !validDate ? <Text style={guidedStyles.secondary}>
            {recurring ? 'Choose a scheduled date that’s available to log.' : 'Choose today or an earlier date (YYYY-MM-DD).'}
          </Text> : null}
        </View>
        {completed ? <Text style={guidedStyles.body}>Completed for this date</Text> : <View style={styles.field}>
          <Text style={guidedStyles.caption}>How did it go?</Text>
          <View style={styles.choices}>
            {(Object.keys(todoOutcomeLabels) as TodoOutcomeStatus[]).map(value => <Pressable key={value}
              accessibilityRole="radio" accessibilityState={{ checked: outcome === value, disabled: busy }}
              disabled={busy} onPress={() => setOutcome(value)}
              style={[guidedStyles.choice, outcome === value && guidedStyles.chosen]}>
              <Text style={guidedStyles.choiceText}>{todoOutcomeLabels[value]}</Text>
            </Pressable>)}
          </View>
          <TextInput accessibilityLabel="Note (optional)" placeholder="Note (optional)" value={note} onChangeText={setNote}
            placeholderTextColor={theme.colors.panelMuted} editable={!busy} multiline maxLength={2000}
            style={[guidedStyles.input, styles.note]} />
        </View>}
      </> : <>
        {status ? <Text accessibilityLiveRegion="polite" style={styles.status}>
          {status}{recorded ? ' · ' + todoDueDateLabel(recorded.relevant_date) :
            occurrence ? ' · ' + todoDueDateLabel(occurrence) : ''}
        </Text> : schedule ? <Text style={guidedStyles.body}>{schedule}</Text> : null}
        {recorded?.note ? <Text style={guidedStyles.body}>{recorded.note}</Text> : null}
      </>}
      {error ? <Text accessibilityRole="alert" style={guidedStyles.error}>{error}</Text> : null}
    </ScrollView>
    {editing || recurring || !completed ? <GuidedActionFooter horizontal>
      {editing ? <>
        <Button agent secondary label="Back" disabled={busy} onPress={() => {
          setDate(initialDate); setOutcome(null); setNote(''); setError(null); setEditing(false);
        }} />
        <Button agent label={busy ? 'Saving…' : 'Save outcome'} disabled={busy || !canSave || !outcome}
          onPress={() => { if (outcome) void save(outcome, note); }} />
      </> : <>
        <Button agent secondary={canSave} label={completed ? 'Log another date' : recorded ? 'Update outcome' : 'Log outcome'}
          disabled={busy} onPress={() => { setError(null); if (completed) setDate(''); setEditing(true); }} />
        {canSave ? <Button agent label={busy ? 'Saving…' : 'Mark as done'} disabled={busy}
          onPress={() => void save('completed')} /> : null}
      </>}
    </GuidedActionFooter> : null}
  </View>;
}

const styles = StyleSheet.create({
  status: { color: theme.colors.lavender, ...theme.type.label },
  field: { gap: theme.spacing.small },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small },
  note: { minHeight: 72, textAlignVertical: 'top' },
});
