import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { SessionDateTimeFields } from '../journey/SessionDateTimeFields';
import { isCalendarDate, type SessionDateTimeFieldsHandle } from '../journey/upcomingSessionDateTime';
import { initialTodoReminder, validTodoReminder } from '../reminders/actionReminderRules';
import { TodoReminderEditor } from '../reminders/TodoReminderEditor';
import { ActionReminderRow, ActionReviewReminder } from './ActionReviewReminder';
import { ActionReviewButtons, actionSetupLight as light, type ActionSetupLayout } from './ActionSetupLayout';
import { AgreedDetails } from './AgreedDetails';
import { AgreedTask } from './AgreedTask';
import { getTodoCandidateResolution, reviewTodoCandidate, updateTodoDueDate } from './actionsApi';
import { suggestedTodoDueDate } from './todoDates';
import { todoTitle, type TodoAction, type TodoCandidate } from './todoTypes';

export type TodoReviewState = 'loading' | 'needs_setup' | 'active' | 'not_added' | 'error';

type Props = {
  candidate: TodoCandidate;
  recordingId?: string;
  draftId?: string;
  sourceVersion?: string;
  sessionDate?: string | null;
  fictional?: boolean;
  layout?: ActionSetupLayout;
  onStatusChange: (status: TodoReviewState, approvedTitle?: string) => void;
  onResolved?: () => void;
  onViewSource?: () => void;
};

export function TodoSetupCard({ candidate, recordingId, draftId, sourceVersion, sessionDate, fictional, layout,
  onStatusChange, onResolved, onViewSource }: Props) {
  const ready = Boolean(recordingId && draftId && sourceVersion);
  const suggestedTitle = todoTitle(candidate.title, candidate.exact_task);
  const [status, setStatus] = useState<TodoReviewState>(ready ? 'loading' : 'error');
  const [draftTitle, setDraftTitle] = useState(suggestedTitle);
  const [draftDescription, setDraftDescription] = useState(candidate.exact_task);
  const [editingText, setEditingText] = useState(false);
  const [dueDate, setDueDate] = useState(() => suggestedTodoDueDate(candidate.timing, { sessionDate, fictional }) ?? '');
  const [reminder, setReminder] = useState(() => initialTodoReminder(candidate.timing, { sessionDate, fictional }));
  const [approvedAction, setApprovedAction] = useState<TodoAction | null>(null);
  const [error, setError] = useState<string | null>(ready ? null : 'Refresh this session before reviewing the To-do.');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const fields = useRef<SessionDateTimeFieldsHandle>(null);
  const reminderReady = reminder.state !== 'enabled' || validTodoReminder(reminder);
  const updateRevision = useCallback((revision: number) => {
    setApprovedAction(action => action ? { ...action, revision } : action);
  }, []);

  const approvedTitle = approvedAction ? todoTitle(approvedAction.title, approvedAction.settings.exact_task) : undefined;
  useEffect(() => { onStatusChange(status, approvedTitle); }, [approvedTitle, onStatusChange, status]);
  useEffect(() => {
    if (!recordingId || !ready) return;
    let current = true;
    void getTodoCandidateResolution(recordingId, candidate.id).then(result => {
      if (!current) return;
      if (result.action) {
        setApprovedAction(result.action);
        setDueDate(result.action.settings.due_date ?? '');
      }
      setStatus(result.status === 'activated' ? 'active' : result.status === 'rejected' ? 'not_added' : 'needs_setup');
    }, cause => {
      if (!current) return;
      setError(cause instanceof Error ? cause.message : 'Could not load the To-do.');
      setStatus('error');
    });
    return () => { current = false; };
  }, [candidate.id, draftId, ready, recordingId, retry, sourceVersion]);

  async function submit(intent: 'approve' | 'skip' | 'update_date') {
    if (!recordingId || !draftId || !sourceVersion || submitting.current) return;
    const date = fields.current?.read().date ?? dueDate;
    const title = draftTitle.trim();
    const exactTask = draftDescription.trim();
    const includeTitle = title !== suggestedTitle || (!candidate.title && exactTask !== candidate.exact_task);
    if (intent === 'approve' && !reminderReady) return;
    if (intent === 'approve' && (!title || !exactTask)) {
      setError('Enter a title and description.');
      return;
    }
    if (intent !== 'skip' && date && !isCalendarDate(date)) {
      setError('Choose a valid due date or clear the date.');
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      if (intent === 'update_date') {
        if (approvedAction) {
          const action = await updateTodoDueDate(approvedAction, date || null);
          setApprovedAction(action);
          setDueDate(action.settings.due_date ?? '');
        }
        return;
      }
      const action = await reviewTodoCandidate({
        recordingId, candidateId: candidate.id, draftId, sourceVersion,
        settings: intent === 'approve' ? {
          exact_task: exactTask, due_date: date || null,
          ...(includeTitle ? { title } : {}),
        } : null,
        reminder: intent === 'approve' && reminder.state === 'enabled' ?
          { ...reminder, time_zone: reminder.time_zone.trim() } : undefined,
      });
      const nextStatus = action ? 'active' : 'not_added';
      setStatus(nextStatus);
      if (action) {
        setApprovedAction(action);
        setDueDate(action.settings.due_date ?? '');
      }
      onStatusChange(nextStatus, action ? todoTitle(action.title, action.settings.exact_task) : undefined);
      onResolved?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not review the To-do.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (status === 'loading') {
    const indicator = <ActivityIndicator accessibilityLabel="Loading To-do" />;
    return layout ? layout(indicator) : indicator;
  }

  const title = approvedTitle ?? draftTitle.trim();
  const description = (approvedAction?.settings.exact_task ?? draftDescription).trim();
  const sameDescription = title.toLowerCase() === description.toLowerCase().replace(/[.!?]$/, '');
  const controls = status === 'needs_setup' ?
    <ActionReviewButtons busy={busy} canAdd={Boolean(title && description) && reminderReady}
      onAdd={() => void submit('approve')} onSkip={() => void submit('skip')} /> :
    approvedAction && dueDate !== (approvedAction.settings.due_date ?? '') ?
      <Button label={busy ? 'Saving…' : 'Save due date'} disabled={busy} onPress={() => void submit('update_date')} /> : undefined;
  const editingNow = status === 'needs_setup' && editingText;
  const content = <View style={styles.page}>
    <Text accessibilityRole="header" style={typography.detail}>{editingNow ? 'Edit to-do' : title}</Text>
    <Card><View style={styles.card}>
    {editingNow ? <>
      <View style={styles.field}>
        <Text style={styles.label}>Title</Text>
        <TextInput accessibilityLabel="Title" autoFocus editable={!busy} maxLength={44}
          style={styles.input} value={draftTitle} onChangeText={setDraftTitle} />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>Description</Text>
        <TextInput accessibilityLabel="Description" editable={!busy} multiline maxLength={1000}
          style={[styles.input, styles.description]} value={draftDescription} onChangeText={setDraftDescription} />
      </View>
    </> : <>
      <Text style={light.link}>{status === 'active' ? 'Added' : status === 'not_added' ? 'Skipped' : 'Agreed in session'}</Text>
      {!sameDescription ? <AgreedTask task={description} /> :
        onViewSource ? <Text style={typography.body}>“{candidate.source_excerpt}”</Text> : null}
    </>}
    {candidate.timing ? <AgreedDetails details={[['When', candidate.timing]]} /> : null}
    {onViewSource ? null : <Text style={typography.body}>“{candidate.source_excerpt}”</Text>}
    <View style={styles.links}>
      {onViewSource ? <Button label="View transcript" variant="tertiary" onPress={onViewSource} /> : null}
      {status === 'needs_setup' && !editingText ? <Button label="Edit" accessibilityLabel="Edit title and description"
        variant="tertiary" disabled={busy} onPress={() => setEditingText(true)} /> : null}
    </View>
    </View></Card>
    {status === 'needs_setup' || status === 'active' ? <View style={styles.date}>
      <SessionDateTimeFields ref={fields} dateOnly dateOptional dateLabel="Due date (optional)"
        schedule={{ date: dueDate, time: null }} onChange={({ date }) => setDueDate(date)} disabled={busy} />
      {dueDate ? <Button label="Clear due date" variant="tertiary" disabled={busy} onPress={() => setDueDate('')} /> : null}
    </View> : null}
    {status === 'needs_setup' ? <ActionReviewReminder kind="todo" rule={reminder} disabled={busy}
      onChange={value => { setReminder(value); setError(null); }} /> : null}
    {status === 'active' && approvedAction && !approvedAction.completed_at ? <ActionReminderRow>
      <TodoReminderEditor id={approvedAction.id} dueDate={approvedAction.settings.due_date} onSaved={updateRevision} />
    </ActionReminderRow> : null}
    {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
    {status === 'error' && ready ? <Button label="Retry" secondary onPress={() => {
      setError(null);
      setStatus('loading');
      setRetry(value => value + 1);
    }} /> : null}
    {layout ? null : controls}
  </View>;
  return layout ? layout(content, controls) : content;
}

const styles = StyleSheet.create({
  page: { gap: theme.spacing.compact },
  card: { gap: theme.spacing.compact },
  // Tertiary buttons carry their own side padding. Pull it back so the links line up with the text.
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.spacing.medium, marginLeft: -theme.spacing.tiny },
  date: { gap: theme.spacing.small },
  field: { gap: 6 },
  label: { color: theme.colors.ink, fontSize: 14, fontWeight: '600' },
  input: { minHeight: 44, padding: 10, color: theme.colors.ink, fontSize: 16,
    borderColor: theme.colors.line, borderWidth: 1, borderRadius: theme.radius.button },
  description: { minHeight: 200, textAlignVertical: 'top' },
});
