import { theme } from '@/ui/theme';
import { ActionReviewButtons, actionSetupLight as light, type ActionSetupLayout } from './ActionSetupLayout';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getRatingCandidateResolution, reviewRatingCandidate } from './actionsApi';
import type { MoodMeasurement, RatingAction, RecordRatingCandidate } from './actionTypes';
import { measurementLabels, MOOD_MEASUREMENTS, moodSettingsForLink, moodSettingsFromCandidate, scheduleFromCandidate, toggleMeasurement, validMoodSchedule, WEEKDAYS, type MoodSchedule } from './moodSetup';
import { formatActionDuration, formatClockTime } from './scheduleFormatting';
import { MoodScheduleFields } from './MoodScheduleFields';
import { isMoodActionEditable } from './moodSchedule';
import { appointmentDateLabel, localCalendarDate } from '../journey/upcomingSessionDateTime';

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
};

export function RecordMoodSetupCard(props: Props) {
  return <RecordMoodSetupForm key={`${props.recordingId}:${props.draftId}:${props.sourceVersion}:${props.candidate.id}`} {...props} />;
}

function RecordMoodSetupForm({ candidate, recordingId, draftId, sourceVersion, onSessionStateChange, onResolved, layout }: Props) {
  const router = useRouter();
  const hasSource = Boolean(recordingId && draftId && sourceVersion);
  const [editedMeasurements, setEditedMeasurements] = useState<MoodMeasurement[]>();
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [schedule, setSchedule] = useState<MoodSchedule>(() => scheduleFromCandidate(candidate, deviceZone));
  const [scheduleOrigin, setScheduleOrigin] = useState<'moodi_default' | 'user_selected'>('moodi_default');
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
    moodSettingsFromCandidate(candidate, measurements, schedule, scheduleOrigin);
  function openSchedule() {
    if (existing) router.push({ pathname: '/actions/[actionId]/schedule', params: { actionId: existing.id } });
  }

  async function submit(disposition: 'activate' | 'reject') {
    if (submitting.current || !recordingId || !draftId || !sourceVersion) return;
    if (disposition === 'activate' && !settings) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await reviewRatingCandidate({ recordingId, candidateId: candidate.id, draftId,
        sourceVersion, disposition, settings: disposition === 'activate' ? settings : null });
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
  const canSave = status !== 'error' && Boolean(settings);
  const displayed = (linked || saved) && existing ? existing.settings : null;
  const cadence = displayed ? displayed.cadence : schedule.cadence;
  const weekday = displayed ? displayed.weekly_weekday : schedule.weeklyWeekday;
  const reminderTime = displayed ? displayed.preferred_check_in_time : schedule.time;
  const timeZone = displayed ? displayed.preferred_time_zone : schedule.timeZone;
  const plan = displayed ?? settings;
  const durationLabel = plan?.duration_kind === 'fixed' ? formatActionDuration(plan) : null;
  const datesLabel = plan?.duration_kind === 'fixed' && plan.start_date && plan.end_date
    ? [plan.start_date, plan.end_date].map(date => appointmentDateLabel(localCalendarDate(date), { includeYear: false })).join(' – ')
    : null;
  const frequencyLabel = cadence === 'weekly' ? `Weekly · ${weekday == null ? 'Choose day' : WEEKDAYS[weekday]}` :
    cadence === 'weekdays' ? 'Weekdays' : cadence === 'daily' ? 'Daily' : 'Not set';

  const content = <View style={styles.card}>
    <Text accessibilityRole="header" style={[styles.title, layout && light.title]}>Record mood</Text>
    {!layout ? <Text style={styles.intro}>{suggested ? 'Moodi suggests a mood check-in. Does this plan look right?' :
      'You agreed to check in about your mood. Does this plan look right?'}</Text> :
      suggested && !linked && !saved && !rejected ? <Text style={[styles.body, light.muted]}>Suggested by Moodi</Text> : null}
    {saved ? <>
      <Text style={[styles.success, layout && light.link]}>Action activated</Text>
      <View style={[styles.plan, layout && light.card]}>
        <Text style={[styles.planRow, layout && light.text]}>Frequency  ·  {frequencyLabel}</Text>
        <Text style={[styles.planRow, layout && light.text]}>Check-in time  ·  {reminderTime ? formatClockTime(reminderTime) : 'Not set'}</Text>
        {timeZone ? <Text style={[styles.planRow, layout && light.text]}>Timezone  ·  {timeZone}</Text> : null}
        {durationLabel ? <Text style={[styles.planRow, layout && light.text]}>Duration  ·  {durationLabel}</Text> : null}
        {datesLabel ? <Text style={[styles.planRow, layout && light.text]}>Dates  ·  {datesLabel}</Text> : null}
        <Text style={[styles.planRow, layout && light.text]}>What to record  ·  {measurementLabels(existing?.settings.what_to_record ?? measurements)}</Text>
        {existing && isMoodActionEditable(existing) ? <Pressable accessibilityRole="button" onPress={openSchedule} style={styles.editButton}>
          <Text style={[styles.editText, layout && light.link]}>Edit schedule</Text></Pressable> : null}
      </View>
    </> : rejected ? <Text style={[styles.body, layout && light.muted]}>This action was not added.</Text> : <>
      <View style={[styles.plan, layout && light.card]}>
        {!linked && scheduleOrigin === 'moodi_default' ? <Text style={[styles.hint, layout && light.muted]}>Suggested schedule</Text> : null}
        <View style={[styles.planLine, layout && light.line]}><Text style={[styles.planLabel, layout && light.muted]}>Frequency</Text><Text style={[styles.planValue, layout && light.text]}>{frequencyLabel}</Text></View>
        <View style={[styles.planLine, layout && light.line]}><Text style={[styles.planLabel, layout && light.muted]}>Check-in time</Text><Text style={[styles.planValue, layout && light.text]}>{reminderTime ? formatClockTime(reminderTime) : 'Not set'}</Text></View>
        {timeZone ? <View style={[styles.planLine, layout && light.line]}><Text style={[styles.planLabel, layout && light.muted]}>Timezone</Text><Text style={[styles.planValue, layout && light.text]}>{timeZone}</Text></View> : null}
        {durationLabel ? <View style={[styles.planLine, layout && light.line]}><Text style={[styles.planLabel, layout && light.muted]}>Duration</Text><Text style={[styles.planValue, layout && light.text]}>{durationLabel}</Text></View> : null}
        {datesLabel ? <View style={[styles.planLine, layout && light.line]}><Text style={[styles.planLabel, layout && light.muted]}>Dates</Text><Text style={[styles.planValue, layout && light.text]}>{datesLabel}</Text></View> : null}
        <View style={[styles.planLine, layout && light.line]}><Text style={[styles.planLabel, layout && light.muted]}>What to record</Text><Text style={[styles.planValue, layout && light.text]}>{measurementLabels(measurements)}</Text></View>
        <Pressable accessibilityRole="button" onPress={() => setEditing(value => !value)} style={styles.editButton}>
          <Text style={[styles.editText, layout && light.link]}>{editing ? 'Done editing' : linked ? 'Edit measurements' : '✎  Edit'}</Text>
        </Pressable>
        {linked ? <Pressable accessibilityRole="button" disabled={busy} onPress={openSchedule} style={styles.editButton}>
          <Text style={[styles.editText, layout && light.link]}>Edit schedule</Text></Pressable> : null}
      </View>
      {editing ? <View style={styles.editor}>
        {!linked ? <MoodScheduleFields schedule={schedule} disabled={busy} dark={!layout} deviceZone={deviceZone}
          onChange={value => {
            if (value.cadence !== schedule.cadence || value.time !== schedule.time || value.weeklyWeekday !== schedule.weeklyWeekday || value.timeZone !== schedule.timeZone) setScheduleOrigin('user_selected');
            setSchedule(value);
          }} /> : null}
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
      {!linked && !validMoodSchedule(schedule) ? <Text style={[styles.hint, layout && light.muted]}>Choose an exact check-in time{cadence === 'weekly' ? ' and weekday' : ''} to activate this action.</Text> : null}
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
  plan: { borderWidth: 1, borderColor: theme.colors.panelLine, backgroundColor: theme.colors.panelSurface, borderRadius: 15, padding: 14, gap: 4 },
  planLine: { borderTopWidth: 1, borderTopColor: '#514D5A', paddingVertical: 11, flexDirection: 'row', gap: 12 },
  planLabel: { flex: 1, fontSize: 13, color: '#C7C2D0' },
  planValue: { flex: 1, fontSize: 13, color: theme.colors.panelText, fontWeight: '700', textAlign: 'right' },
  planRow: { color: theme.colors.panelText, fontSize: 13, fontWeight: '700' },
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
