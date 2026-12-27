import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { ActionScheduleCard } from './ActionScheduleCard';
import { SavedActionSchedule } from './SavedActionSchedule';
import { initialSchedule, needsTime, schedulePayload, scheduleReady } from './actionSchedule';
import { ActionReviewButtons, actionSetupLight as light, type ActionSetupLayout } from './ActionSetupLayout';
import { AgreedDetails } from './AgreedDetails';
import { agreedScheduleDetails } from './actionPresentation';
import { AgreedTask } from './AgreedTask';
import { getTodoCandidateResolution, reviewTodoCandidate } from './actionsApi';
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
  const [schedule, setSchedule] = useState(() => initialSchedule(candidate, { sessionDate, fictional }));
  const [approvedAction, setApprovedAction] = useState<TodoAction | null>(null);
  const [error, setError] = useState<string | null>(ready ? null : 'Refresh this session before reviewing the To-do.');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const timeRequired = needsTime(candidate);
  const planned = scheduleReady(schedule, 'todo', timeRequired);

  const approvedTitle = approvedAction ? todoTitle(approvedAction.title, approvedAction.settings.exact_task) : undefined;
  useEffect(() => { onStatusChange(status, approvedTitle); }, [approvedTitle, onStatusChange, status]);
  useEffect(() => {
    if (!recordingId || !ready) return;
    let current = true;
    void getTodoCandidateResolution(recordingId, candidate.id).then(result => {
      if (!current) return;
      if (result.action) {
        setApprovedAction(result.action);
      }
      setStatus(result.status === 'activated' ? 'active' : result.status === 'rejected' ? 'not_added' : 'needs_setup');
    }, cause => {
      if (!current) return;
      setError(cause instanceof Error ? cause.message : 'Could not load the To-do.');
      setStatus('error');
    });
    return () => { current = false; };
  }, [candidate.id, draftId, ready, recordingId, retry, sourceVersion]);

  async function submit(intent: 'approve' | 'skip') {
    if (!recordingId || !draftId || !sourceVersion || submitting.current) return;
    const title = draftTitle.trim();
    const exactTask = draftDescription.trim();
    const includeTitle = title !== suggestedTitle || (!candidate.title && exactTask !== candidate.exact_task);
    if (intent === 'approve' && !planned) return;
    if (intent === 'approve' && (!title || !exactTask)) {
      setError('Enter a title and description.');
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const action = await reviewTodoCandidate({
        recordingId, candidateId: candidate.id, draftId, sourceVersion,
        settings: intent === 'approve' ? {
          exact_task: exactTask, due_date: schedule.date,
          ...(includeTitle ? { title } : {}),
        } : null,
        schedule: intent === 'approve' ? schedulePayload(schedule) : undefined,
      });
      const nextStatus = action ? 'active' : 'not_added';
      setStatus(nextStatus);
      if (action) {
        setApprovedAction(action);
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
    <ActionReviewButtons busy={busy} canAdd={Boolean(title && description) && planned}
      onAdd={() => void submit('approve')} onSkip={() => void submit('skip')} /> : undefined;
  const editingNow = status === 'needs_setup' && editingText;
  const sourceLink = layout ? undefined : onViewSource;
  const canEditText = status === 'needs_setup' && !editingText;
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
    {!editingNow ? <AgreedDetails details={agreedScheduleDetails(candidate, schedule)} /> : null}
    {onViewSource ? null : <Text style={typography.body}>“{candidate.source_excerpt}”</Text>}
    {sourceLink || canEditText ? <View style={styles.links}>
      {sourceLink ? <Button label="View transcript" variant="tertiary" onPress={sourceLink} /> : null}
      {canEditText ? <Button label="Edit" accessibilityLabel="Edit title and description"
        variant="tertiary" disabled={busy} onPress={() => setEditingText(true)} /> : null}
    </View> : null}
    </View></Card>
    {status === 'needs_setup' ? <ActionScheduleCard kind="todo" value={schedule} timeRequired={timeRequired} disabled={busy}
      onChange={value => { setSchedule(value); setError(null); }} /> : null}
    {status === 'active' && approvedAction && !approvedAction.completed_at ?
      <SavedActionSchedule id={approvedAction.id} /> : null}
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
  // A short label sits in the middle of its 44-point target. Pull it back so it lines up with the text.
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.spacing.medium, marginLeft: -theme.spacing.small },
  field: { gap: 6 },
  label: { color: theme.colors.ink, fontSize: 14, fontWeight: '600' },
  input: { minHeight: 44, padding: 10, color: theme.colors.ink, fontSize: 16,
    borderColor: theme.colors.line, borderWidth: 1, borderRadius: theme.radius.button },
  description: { minHeight: 200, textAlignVertical: 'top' },
});
