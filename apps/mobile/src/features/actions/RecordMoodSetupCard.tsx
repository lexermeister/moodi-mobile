import { theme } from '@/ui/theme';
import { ActionReviewButtons, actionSetupLight as light, type ActionSetupLayout } from './ActionSetupLayout';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getRatingCandidateResolution, reviewRatingCandidate } from './actionsApi';
import type { MoodMeasurement, RatingAction, RecordRatingCandidate } from './actionTypes';
import { measurementLabels, MOOD_MEASUREMENTS, moodSettingsForLink, toggleMeasurement } from './moodSetup';
import { agreedScheduleDetails } from './actionPresentation';
import { AgreedDetails } from './AgreedDetails';
import { isMoodActionEditable } from './moodSchedule';
import { ActionScheduleCard } from './ActionScheduleCard';
import { initialMoodSchedule, needsTime, schedulePayload, scheduleReady, scheduleSummary, withAskedReminder } from './actionSchedule';

export type RecordMoodSessionState =
  | 'loading' | 'needs_setup' | 'active' | 'already_active' | 'linked_existing'
  | 'conflict' | 'not_added' | 'error';

type Props = {
  candidate: RecordRatingCandidate;
  recordingId?: string;
  draftId?: string;
  sourceVersion?: string;
  onSessionStateChange?: (status: RecordMoodSessionState) => void;
  layout?: ActionSetupLayout;
  onResolved?: () => void;
  onViewSource?: () => void;
  asksForReminder?: boolean;
};

export function RecordMoodSetupCard(props: Props) {
  return <RecordMoodSetupForm key={`${props.recordingId}:${props.draftId}:${props.sourceVersion}:${props.candidate.id}`} {...props} />;
}

function RecordMoodSetupForm({ candidate, recordingId, draftId, sourceVersion, onSessionStateChange, onResolved, onViewSource, layout, asksForReminder }: Props) {
  const router = useRouter();
  const hasSource = Boolean(recordingId && draftId && sourceVersion);
  const [editedMeasurements, setEditedMeasurements] = useState<MoodMeasurement[]>();
  const [schedule, setSchedule] = useState(() => withAskedReminder(initialMoodSchedule(candidate), asksForReminder));
  const [demoReminder] = useState(asksForReminder && schedule.alert === 'at');
  const [status, setStatus] = useState<RecordMoodSessionState>(hasSource ? 'loading' : 'error');
  const [existing, setExisting] = useState<RatingAction | null>(null);
  const [error, setError] = useState<string | null>(hasSource ? null : 'Refresh this session summary before setting up the action.');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [retry, setRetry] = useState(0);
  const submitting = useRef(false);
  useEffect(() => { onSessionStateChange?.(status); }, [status, onSessionStateChange]);
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    if (!recordingId || !draftId || !sourceVersion) {
      return;
    }
    if (retry > 0) setError(null);
    void getRatingCandidateResolution(recordingId, candidate.id).then(result => {
      if (cancelled) return;
      if (result.draft_id !== draftId || result.source_version !== sourceVersion) {
        throw new Error('The session summary changed. Reopen the session to review it.');
      }
      setExisting(result.action);
      setStatus(result.status === 'activated' ? 'active' : result.status === 'rejected' ? 'not_added' : result.status);
    }).catch(cause => {
      if (cancelled) return;
      setError(cause instanceof Error ? cause.message : 'Could not load this action.');
      setStatus('error');
    });
    return () => { cancelled = true; };
  }, [recordingId, candidate.id, draftId, sourceVersion, retry]));

  const linked = status === 'already_active' && existing !== null;
  const saved = status === 'active' || status === 'linked_existing';
  const suggested = candidate.source_ids.length === 0;
  const initialMeasurements =
    (suggested && linked ? existing.settings.what_to_record : candidate.what_to_record) ?? ['mood'];
  const measurements = editedMeasurements ?? initialMeasurements;
  const settings = linked && existing ? moodSettingsForLink(candidate, measurements, existing.settings) :
    candidate.configuration && candidate.frequency && candidate.reference_period ? {
      what_to_record: measurements, exact_task: candidate.exact_task, frequency: candidate.frequency,
      timing: candidate.timing, reference_period: candidate.reference_period, configuration: candidate.configuration,
      start_date: null, end_date: null, duration_kind: 'unscheduled' as const, duration_days: null,
      preferred_check_in_time: null, preferred_time_zone: null, schedule_origin: 'user_selected' as const,
    } : null;
  const timeRequired = needsTime(candidate);
  const planned = linked || scheduleReady(schedule, 'record_mood', timeRequired);
  function openSchedule() {
    if (existing) router.push({ pathname: '/actions/[actionId]/schedule', params: { actionId: existing.id } });
  }

  async function submit(disposition: 'activate' | 'reject') {
    if (submitting.current || !recordingId || !draftId || !sourceVersion) return;
    if (disposition === 'activate' && (!settings || !planned)) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await reviewRatingCandidate({ recordingId, candidateId: candidate.id, draftId,
        sourceVersion, disposition, settings: disposition === 'activate' ? settings : null,
        schedule: disposition === 'activate' && !linked ? schedulePayload(schedule) : undefined });
      setExisting(result.action);
      const nextStatus = result.disposition === 'rejected' ? 'not_added' : result.disposition === 'linked_existing' ? 'linked_existing' : 'active';
      setStatus(nextStatus);
      onSessionStateChange?.(nextStatus);
      onResolved?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this action.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (status === 'loading') {
    const indicator = <ActivityIndicator accessibilityLabel="Loading Record mood" />;
    return layout ? layout(indicator) : indicator;
  }
  const rejected = status === 'not_added';
  const canSave = status !== 'error' && Boolean(settings) && planned;

  const content = <View style={styles.card}>
    <Text accessibilityRole="header" style={[styles.title, layout && light.title]}>Record mood</Text>
    {!layout ? <Text style={styles.intro}>{suggested ? 'Moodi suggests a mood check-in. Does this plan look right?' :
      'You agreed to check in about your mood. Does this plan look right?'}</Text> :
      suggested && !linked && !saved && !rejected ? <Text style={[styles.body, light.muted]}>Suggested by Moodi</Text> : null}
    {saved ? <>
      <Text style={[styles.success, layout && light.link]}>Action activated</Text>
      <View style={[styles.plan, layout && light.card]}>
        <AgreedDetails dark={!layout} details={[
          ['What to record', measurementLabels(existing?.settings.what_to_record ?? measurements)],
          ...(existing?.schedule ? [['Schedule', scheduleSummary(existing.schedule)] as const] : []),
        ]} />
        {existing && isMoodActionEditable(existing) ? <Pressable accessibilityRole="button" onPress={openSchedule} style={styles.editButton}>
          <Text style={[styles.editText, layout && light.link]}>Edit schedule</Text></Pressable> : null}
      </View>
    </> : rejected ? <Text style={[styles.body, layout && light.muted]}>This action was not added.</Text> : <>
      <View style={[styles.plan, layout && light.card]}>
        {!suggested ? <>
          <Text style={[styles.badge, layout && light.link]}>Agreed in session</Text>
          <Text style={[styles.task, layout && light.text]}>{candidate.exact_task}</Text>
        </> : null}
        <AgreedDetails dark={!layout} details={[['What to record', measurementLabels(measurements)], ...(!suggested ? agreedScheduleDetails(candidate, schedule) : [])]} />
        <View style={styles.planLinks}>
        {onViewSource ? <Pressable accessibilityRole="button" onPress={onViewSource} style={styles.editButton}>
          <Text style={[styles.editText, layout && light.link]}>View transcript</Text>
        </Pressable> : null}
        <Pressable accessibilityRole="button" onPress={() => setEditing(value => !value)} style={styles.editButton}>
          <Text style={[styles.editText, layout && light.link]}>{editing ? 'Done editing' : 'Edit measurements'}</Text>
        </Pressable>
        {linked ? <Pressable accessibilityRole="button" disabled={busy} onPress={openSchedule} style={styles.editButton}>
          <Text style={[styles.editText, layout && light.link]}>Edit schedule</Text></Pressable> : null}
        </View>
      </View>
      {editing ? <View style={styles.editor}>
        <Text style={[styles.editorLabel, layout && light.muted]}>What to record</Text>
        <View style={styles.choices}>
        {MOOD_MEASUREMENTS.map(item => {
          const checked = measurements.includes(item.id);
          return <Pressable key={item.id} accessibilityRole="checkbox" accessibilityLabel={item.label}
            accessibilityState={{ checked, disabled: item.id === 'mood' || busy || status === 'error' }}
            disabled={item.id === 'mood' || busy || status === 'error'}
            onPress={() => setEditedMeasurements(current => toggleMeasurement(current ?? initialMeasurements, item.id))}
            style={[styles.choice, checked && styles.selected, layout && (checked ? light.chosen : light.choice)]}>
            <Text style={[styles.choiceText, checked && styles.selectedText, layout && light.text]}>{checked ? '✓ ' : ''}{item.label}{item.id === 'mood' ? ' · Required' : ''}</Text>
          </Pressable>;
        })}
        </View>
      </View> : null}
      {!linked && status === 'needs_setup' ? <ActionScheduleCard kind="record_mood" value={schedule} timeRequired={timeRequired}
        disabled={busy} alertsAvailable={candidate.configuration?.input_kind === 'numeric_0_10'}
        onChange={value => { setSchedule(value); setError(null); }} demoReminder={demoReminder} /> : null}
      {!layout && status !== 'error' ? <View style={styles.buttons}>
        <Pressable accessibilityRole="button" accessibilityLabel="Activate Record mood action"
          disabled={busy || !canSave} onPress={() => void submit('activate')}
          style={[styles.primary, (busy || !canSave) && styles.disabled]}>
          <Text style={styles.selectedText}>{busy ? 'Saving…' : 'Activate'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Reject Record mood action"
          disabled={busy} onPress={() => void submit('reject')}
          style={[styles.rejectButton, busy && styles.disabled]}>
          <Text style={styles.rejectText}>Reject</Text>
        </Pressable>
      </View> : null}
    </>}
    {error ? <Text accessibilityRole="alert" style={[styles.error, layout && light.error]}>{error}</Text> : null}
    {status === 'error' && hasSource ? <Pressable accessibilityRole="button" onPress={() => {
      setStatus('loading');
      setError(null);
      setRetry(value => value + 1);
    }} style={[styles.secondary, layout && light.choice]}>
      <Text style={[styles.choiceText, layout && light.text]}>Retry</Text>
    </Pressable> : null}
  </View>;
  return layout ? layout(content, !saved && !rejected && status !== 'error'
    ? <ActionReviewButtons busy={busy} canAdd={canSave} onAdd={() => void submit('activate')} onSkip={() => void submit('reject')} />
    : undefined) : content;
}

const styles = StyleSheet.create({
  card: { gap: 16 }, title: { ...theme.type.detail, color: theme.colors.panelText },
  intro: { ...theme.type.body, color: theme.colors.panelMuted },
  body: { fontSize: 14, lineHeight: 21, color: theme.colors.panelMuted },
  hint: { ...theme.type.caption, color: '#BDB7CB' },
  plan: { borderWidth: 1, borderColor: theme.colors.panelLine, backgroundColor: theme.colors.panelSurface, borderRadius: theme.radius.card, padding: theme.spacing.medium, gap: theme.spacing.tiny },
  planLinks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.spacing.large },
  badge: { ...theme.type.label, color: theme.colors.panelSuccess },
  task: { ...theme.type.body, color: theme.colors.panelText, marginBottom: theme.spacing.small },
  editButton: { paddingVertical: 12, minHeight: 44, justifyContent: 'center' }, editText: { color: theme.colors.panelAccent, fontWeight: '700' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  editor: { gap: 10 }, editorLabel: { color: theme.colors.panelMuted, fontSize: 13, fontWeight: '700' },
  timeInput: { minHeight: 48, borderWidth: 1, borderColor: '#746C82', borderRadius: 12, backgroundColor: theme.colors.panelSurface, color: theme.colors.panelText, fontSize: 16, paddingHorizontal: 14 },
  choice: { minHeight: 44, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#403B4B' },
  selected: { backgroundColor: '#6C55B2' }, choiceText: { color: theme.colors.panelText, fontWeight: '600' },
  selectedText: { color: theme.colors.panelInk, fontWeight: '700' },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 12 },
  primary: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12,
    paddingVertical: 10, borderRadius: 12, backgroundColor: theme.colors.panelAccent },
  rejectButton: { minWidth: 84, minHeight: 48, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: '#55515F', backgroundColor: theme.colors.panelSurface },
  rejectText: { color: theme.colors.panelMuted, fontSize: 13, fontWeight: '700' },
  secondary: { padding: 14, borderRadius: 12, backgroundColor: '#403B4B' },
  disabled: { opacity: 0.5 }, success: { color: '#BFE8CB', fontWeight: '600' }, error: { color: theme.colors.panelError },
});
