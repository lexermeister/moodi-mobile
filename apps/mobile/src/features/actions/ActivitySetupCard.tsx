import { ActionReviewButtons, agreementStyles as styles, actionSetupLight as light, type ActionSetupLayout } from './ActionSetupLayout';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { initialRecurringReminder, validRecurringReminder } from '../reminders/actionReminderRules';
import { RecurringReminderEditor } from '../reminders/RecurringReminderEditor';
import { ActionReminderRow, ActionReviewReminder } from './ActionReviewReminder';
import { getActivityCandidateResolution, reviewActivityCandidate } from './actionsApi';
import type { ActivityAction, ActivityCandidate, ActivitySettings } from './activityTypes';

export type ActivityReviewState = 'loading' | 'needs_setup' | 'active' | 'not_added' | 'error';
type Props = { candidate: ActivityCandidate; recordingId?: string; draftId?: string;
  sourceVersion?: string; onStatusChange?: (state: ActivityReviewState) => void;
  layout?: ActionSetupLayout;
  onResolved?: () => void; onViewSource?: () => void };

const activityTitle = 'Do an enjoyable activity';
const agreementText = 'You agreed to make time for one thing you enjoy or find meaningful. You can decide what it is when you’re ready.';

export function ActivitySetupCard({ candidate, recordingId, draftId, sourceVersion,
  onStatusChange, onResolved, onViewSource, layout }: Props) {
  const [status, setStatus] = useState<ActivityReviewState>(
    recordingId && draftId && sourceVersion ? 'loading' : 'error');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<ActivityAction | null>(null);
  const [reminder, setReminder] = useState(() => initialRecurringReminder(candidate.frequency, candidate.timing));
  const reminderReady = reminder.state !== 'enabled' || validRecurringReminder(reminder);
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(
    recordingId && draftId && sourceVersion ? null : 'Refresh this session before reviewing the action.');
  const [retry, setRetry] = useState(0);
  useEffect(() => { onStatusChange?.(status); }, [status, onStatusChange]);
  useEffect(() => {
    if (!recordingId || !draftId || !sourceVersion) return;
    let active = true;
    void getActivityCandidateResolution(recordingId, candidate.id).then(result => {
      if (!active) return;
      setAction(result.action);
      setStatus(result.status === 'activated' ? 'active' : result.status === 'rejected' ? 'not_added' : 'needs_setup');
    }).catch(cause => { if (active) { setError(cause instanceof Error ? cause.message : 'Could not load the action.'); setStatus('error'); } });
    return () => { active = false; };
  }, [recordingId, draftId, sourceVersion, candidate.id, retry]);

  async function submit(disposition: 'activate' | 'reject') {
    if (!recordingId || !draftId || !sourceVersion || submitting.current) return;
    if (disposition === 'activate' && !reminderReady) return;
    submitting.current = true;
    setBusy(true); setError(null);
    const settings: ActivitySettings | null = disposition === 'activate' ? {
      exact_task: candidate.exact_task, assignment_kind: candidate.assignment_kind,
      agreed_activity: candidate.agreed_activity, frequency: candidate.frequency,
      timing: candidate.timing, reference_period: candidate.reference_period,
      reminder_time: null, reminder_time_zone: null,
    } : null;
    try {
      const result = await reviewActivityCandidate({ recordingId, candidateId: candidate.id,
        draftId, sourceVersion, disposition, settings,
        reminder: disposition === 'activate' && reminder.state === 'enabled' ? reminder : undefined });
      setAction(result.action);
      const nextStatus = result.disposition === 'activated' ? 'active' : 'not_added';
      setStatus(nextStatus);
      onStatusChange?.(nextStatus);
      onResolved?.();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not review the action.'); }
    finally { submitting.current = false; setBusy(false); }
  }

  if (status === 'loading') {
    const indicator = <ActivityIndicator accessibilityLabel="Loading activity action" />;
    return layout ? layout(indicator) : indicator;
  }
  const content = <View style={styles.card}>
    <Text accessibilityRole="header" style={[styles.title, layout && light.title]}>{activityTitle}</Text>
    {!layout ? <Text style={styles.body}>Does this match what you agreed to?</Text> : null}
    <View style={[styles.agreement, layout && light.card]}>
      <Text style={[styles.badge, layout && light.link]}>{status === 'active' ? 'Active' : status === 'not_added' ? 'Not added' : 'Agreed in session'}</Text>
      <Text style={[styles.agreementText, layout && light.text]}>{layout ? candidate.exact_task : agreementText}</Text>
      {layout && candidate.frequency ? <Text style={light.muted}>Frequency · {candidate.frequency}</Text> : null}
      {layout && candidate.timing ? <Text style={light.muted}>When · {candidate.timing}</Text> : null}
      {layout && candidate.reference_period ? <Text style={light.muted}>Period · {candidate.reference_period}</Text> : null}
      {onViewSource ? <Pressable accessibilityRole="button" onPress={onViewSource} style={light.sourceButton}>
        <Text style={[styles.source, layout && light.link]}>View transcript{layout ? '' : ' · ' + candidate.source_ids.join(', ')}</Text>
      </Pressable> : <Text style={[styles.source, layout && light.link]}>From transcript {candidate.source_ids.join(', ')}</Text>}
    </View>
    {status === 'needs_setup' ? <ActionReviewReminder kind="recurring" rule={reminder} disabled={busy}
      onChange={value => { setReminder(value); setError(null); }} /> : null}
    {status === 'active' && action ? <ActionReminderRow><RecurringReminderEditor action={action} /></ActionReminderRow> : null}
    {status === 'needs_setup' && !layout ? <>
      <View style={styles.buttons}>
        <Pressable accessibilityRole="button" disabled={busy || !reminderReady}
          onPress={() => void submit('activate')} style={styles.primary}>
          <Text style={styles.primaryText}>{busy ? 'Saving…' : 'Activate'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void submit('reject')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Reject</Text>
        </Pressable>
      </View>
    </> : status === 'error' && recordingId && draftId && sourceVersion ? <Pressable accessibilityRole="button" onPress={() => { setError(null); setStatus('loading'); setRetry(value => value + 1); }} style={[styles.secondary, layout && light.choice]}>
      <Text style={[styles.secondaryText, layout && light.link]}>Retry</Text>
    </Pressable> : null}
    {error ? <Text accessibilityRole="alert" style={[styles.error, layout && light.error]}>{error}</Text> : null}
  </View>;
  return layout ? layout(content, status === 'needs_setup'
    ? <ActionReviewButtons busy={busy} canAdd={reminderReady} onAdd={() => void submit('activate')} onSkip={() => void submit('reject')} />
    : undefined) : content;
}
