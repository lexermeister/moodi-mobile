import { useBriefTrace } from '../agent/inspectSession';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, Page, typography } from '@/ui/components';
import { fieldStyles } from '@/ui/fields';
import { theme } from '@/ui/theme';
import { generatePreSessionBrief, loadPreSessionBrief, MoodiApiError, savePreSessionReview } from '../recordings/recordingApi';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import type { PreSessionBrief } from './preSessionBrief';
import { useDemoCycle } from '../demo/demoCycle';
import { DemoReportShare } from './DemoReportShare';
import { PreSessionReport } from './PreSessionReport';
import { PreSessionSamplePreview } from './PreSessionSamplePreview';
import { isPrivateSession, workspacesEnabled } from '../demo/workspaceSession';
import { PreSessionInsightsEditor } from './PreSessionInsightsEditor';
import { loadPreSessionNote, savePreSessionNote } from './preSessionNoteStorage';
import { SessionNotes } from './SessionNotes';
import { sessionDate, sortedSessions } from './sessionPresentation';
import { UpcomingSessionEditor } from './UpcomingSession';
import { appointmentDateLabel, calendarDateValue, isUpcomingSessionSchedule, localCalendarDate, sessionTimeLabel,
  type UpcomingSessionSchedule } from './upcomingSessionDateTime';
import { useUpcomingSessionSchedule } from './useUpcomingSessionSchedule';
import { briefPeriodLabel } from './preSessionPeriod';

const appointmentWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' });

export function PreSessionInsightsScreen() {
  const router = useRouter();
  const { fromWave } = useLocalSearchParams<{ fromWave?: string }>();
  const { recordings, isLoading } = useSharedRecordingLibrary();
  const { schedule, setSchedule, loadError, retry } = useUpcomingSessionSchedule();
  const [editing, setEditing] = useState(false);
  const [dismissedSchedule, setDismissedSchedule] = useState(false);
  const [viewingSample, setViewingSample] = useState(false);
  const scheduled = !loadError && isUpcomingSessionSchedule(schedule);
  const latest = sortedSessions(recordings)[0];
  const needsWaveSchedule = fromWave === '1' && schedule !== undefined && !loadError &&
    !scheduled && !dismissedSchedule;
  const sampleRecordingId = !isPrivateSession() && workspacesEnabled() && latest?.demoCase
    ? latest.backendRecordingId : undefined;
  // Maya's finished week has a report of its own to share, so the canned one steps aside, unless hers has to stay private.
  const demoCycle = useDemoCycle();
  const demoWeek = !!sampleRecordingId && demoCycle?.stage === 'week_done' && demoCycle.recording_id === sampleRecordingId;
  const [demoReportPrivate, setDemoReportPrivate] = useState(false);
  const offersSample = !!sampleRecordingId && (!demoWeek || demoReportPrivate);
  const showingSample = scheduled && viewingSample && offersSample;
  return <Page>
    {!showingSample ? <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Journey"
        style={({ pressed }) => [styles.back, pressed && styles.pressed]} onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/journey');
      }}>
        <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }}
          size={16} tintColor={theme.colors.accent} fallback={<Text style={styles.backText}>←</Text>} />
        <Text style={styles.backText}>Back to Journey</Text>
      </Pressable>
      <Text accessibilityRole="header" style={typography.detail}>Pre-session insights</Text>
      {scheduled ? <NextSessionDate schedule={schedule} onEdit={() => setEditing(true)} /> : null}
    </View> : null}
    {loadError ? <Card>
      <Text accessibilityRole="alert" style={typography.error}>Could not load your next session.</Text>
      <Button secondary label="Try again" onPress={retry} />
    </Card> : schedule === undefined || isLoading
      ? <ActivityIndicator accessibilityLabel="Loading sessions" color={theme.colors.accent} />
      : scheduled ? <>
        {!showingSample ? <BriefContent key={`${latest?.id ?? 'new'}:${latest?.backendRecordingId ?? ''}`} noteKey={latest?.id ?? 'new'}
          recordingId={latest?.backendRecordingId ?? null} startedAt={latest?.createdAt ?? null} autoGenerate={fromWave === '1'}
          onDemoReportPrivate={demoWeek ? setDemoReportPrivate : undefined} /> : null}
        {!showingSample ? <SessionNotes since={latest ? calendarDateValue(sessionDate(latest)) : null} /> : null}
        {sampleRecordingId && offersSample ? <PreSessionSamplePreview key={sampleRecordingId} recordingId={sampleRecordingId}
          open={viewingSample} onOpenChange={setViewingSample} /> : null}
      </> : <Card>
        <Text accessibilityRole="header" style={typography.heading}>No upcoming session</Text>
        <Text style={typography.secondary}>Set your next session’s date and time in Journey to prepare your brief.</Text>
      </Card>}
    {(editing && scheduled) || needsWaveSchedule ? <UpcomingSessionEditor schedule={schedule ?? null}
      onClose={() => { setEditing(false); setDismissedSchedule(true); }}
      onSave={value => { setSchedule(value); setEditing(false); }} /> : null}
  </Page>;
}

function NextSessionDate({ schedule, onEdit }: { schedule: UpcomingSessionSchedule; onEdit: () => void }) {
  const day = localCalendarDate(schedule.date);
  return <View style={styles.appointment}>
    <View style={styles.appointmentIcon} aria-hidden>
      <SymbolView name={{ ios: 'calendar', android: 'calendar_today', web: 'calendar_today' }}
        size={20} tintColor={theme.colors.accent} />
    </View>
    <View style={styles.appointmentCopy}>
      <Text style={styles.appointmentLabel}>Next session</Text>
      <Text style={styles.appointmentDate} accessibilityLabel={appointmentDateLabel(day)}>
        {appointmentDateLabel(day, { raisedOrdinal: true })}
      </Text>
      <Text style={styles.appointmentTime}>{appointmentWeekday.format(day)} · {sessionTimeLabel(schedule.time)}</Text>
    </View>
    <Button variant="tertiary" label="Edit" accessibilityLabel="Edit date & time" onPress={onEdit} />
  </View>;
}

function BriefContent({ noteKey, recordingId, startedAt, autoGenerate, onDemoReportPrivate }: {
  noteKey: string; recordingId: string | null; startedAt: string | null; autoGenerate: boolean;
  /** Set once Maya's week is over. Told whether her report has to stay in Moodi. */
  onDemoReportPrivate?: (value: boolean) => void;
}) {
  const [brief, setBrief] = useState<PreSessionBrief | null>(null);
  const briefId = brief?.brief_id;
  const revision = brief?.revision;
  const [error, setError] = useState<{ message: string; source: 'load' | 'generate' } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [generating, setGenerating] = useState(false);
  useBriefTrace(recordingId, generating, briefId);
  const [editingBrief, setEditingBrief] = useState(false);
  const [briefConflict, setBriefConflict] = useState(false);
  const generation = useRef<{ controller: AbortController; timeout: ReturnType<typeof setTimeout> } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [loadNoteAttempt, setLoadNoteAttempt] = useState(0);

  useEffect(() => () => {
    const pending = generation.current;
    if (!pending) return;
    generation.current = null;
    clearTimeout(pending.timeout);
    pending.controller.abort();
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    void loadPreSessionBrief(recordingId, startedAt, controller.signal).then(value => {
      if (active) setBrief(value);
    }).catch(cause => {
      if (active) setError({ source: 'load', message: controller.signal.aborted
        ? 'Loading your brief took too long.' : cause instanceof MoodiApiError ? cause.message : 'Could not load your brief.' });
    }).finally(() => {
      clearTimeout(timeout);
      if (active) setLoading(false);
    });
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [recordingId, startedAt, loadAttempt]);

  useEffect(() => {
    let active = true;
    void loadPreSessionNote(noteKey)
      .then(value => { if (active) setNote(value); })
      .catch(() => { if (active) setNoteError('Could not load your note.'); });
    return () => { active = false; };
  }, [noteKey, loadNoteAttempt]);

  const generateBrief = useCallback(async () => {
    if (generation.current) return;
    const controller = new AbortController();
    const pending = { controller, timeout: setTimeout(() => controller.abort(), 180_000) };
    generation.current = pending;
    setError(null);
    setGenerating(true);
    try {
      const result = await generatePreSessionBrief(recordingId, startedAt, controller.signal);
      if (generation.current === pending) setBrief(result);
    } catch (cause) {
      if (generation.current === pending) {
        setError({ source: 'generate', message: controller.signal.aborted ? 'The brief took too long to generate.' :
          cause instanceof MoodiApiError ? cause.message : 'Could not generate your brief.' });
      }
    } finally {
      clearTimeout(pending.timeout);
      if (generation.current === pending) {
        generation.current = null;
        setGenerating(false);
      }
    }
  }, [recordingId, startedAt]);

  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoGenerate || autoStarted.current || loading || error || brief) return;
    autoStarted.current = true;
    void generateBrief();
  }, [autoGenerate, loading, error, brief, generateBrief]);

  function reloadBrief() {
    setError(null);
    setLoading(true);
    setLoadAttempt(value => value + 1);
  }

  async function saveNote() {
    if (draft === null || savingRef.current) return;
    const value = draft.trim();
    savingRef.current = true;
    setSaving(true);
    setNoteError(null);
    try {
      await savePreSessionNote(noteKey, value);
      setNote(value);
      setDraft(null);
    } catch {
      setNoteError('Could not save your note. Try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return <>
    {error ? <Card>
      <Text accessibilityRole="alert" style={typography.error}>{error.message}</Text>
      <Button secondary label="Try again" onPress={error.source === 'load' ? reloadBrief : () => void generateBrief()} />
    </Card> : loading ? <ActivityIndicator accessibilityLabel="Loading your brief" color={theme.colors.accent} />
      : generating ? <View style={styles.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={theme.colors.accent} />
      <Text style={typography.body}>Preparing your brief…</Text>
    </View> : !brief ? <Card>
      <Text accessibilityRole="header" style={typography.heading}>Session brief</Text>
      <Text style={typography.secondary}>Bring your mood check-ins, action outcomes and discussion points together.</Text>
      <Button label="Generate insights" onPress={() => void generateBrief()} />
    </Card> : <>
      <PreSessionReport brief={brief} title="Session brief" editLabel="Edit summary"
        onEdit={briefId && revision ? () => setEditingBrief(true) : undefined} />
      {editingBrief && briefId && revision ? <PreSessionInsightsEditor brief={brief} periodLabel={briefPeriodLabel(brief.period_start, brief.period_end)}
        onCancel={() => {
          setEditingBrief(false);
          if (briefConflict) { setBriefConflict(false); reloadBrief(); }
        }} onSave={async (edits, signal) => {
          try {
            const updated = await savePreSessionReview(recordingId, startedAt, {
              brief_id: briefId, expected_revision: revision, reviewed_sections: edits,
            }, signal);
            if (signal.aborted) return;
            setBrief(updated);
            setBriefConflict(false);
            setEditingBrief(false);
          } catch (cause) {
            if (!signal.aborted && cause instanceof MoodiApiError && cause.status === 409) {
              setBriefConflict(true);
              throw new Error('The brief changed. Close the editor to reload it before making more edits.');
            }
            throw cause;
          }
        }} /> : null}
      {onDemoReportPrivate && recordingId && startedAt && briefId && revision ? <DemoReportShare key={`${briefId}:${revision}`}
        onPrivate={onDemoReportPrivate}
        report={{ recording_id: recordingId, session_started_at: startedAt, brief_id: briefId, expected_revision: revision }} /> : null}
    </>}
    {noteError ? <Text accessibilityRole="alert" style={typography.error}>{noteError}</Text> : null}
    {note === null ? noteError ? <Button secondary label="Retry loading note"
      onPress={() => { setNoteError(null); setLoadNoteAttempt(value => value + 1); }} /> : null : draft !== null ? <Card>
        <Text style={typography.heading}>Anything you’d like to add?</Text>
        <TextInput multiline autoFocus maxLength={600} editable={!saving}
          accessibilityLabel="Anything you’d like to add?" value={draft}
          onChangeText={setDraft} style={styles.input} />
        <Button label={saving ? 'Saving…' : draft.trim() || !note ? 'Save note' : 'Remove note'}
          disabled={saving || draft.trim() === note} onPress={() => void saveNote()} />
        <Button secondary label="Cancel" disabled={saving} onPress={() => { setDraft(null); setNoteError(null); }} />
      </Card> : note ? <Card>
        <View style={styles.noteHeading}>
          <Text accessibilityRole="header" style={typography.heading}>Personal note</Text>
          <Button variant="tertiary" label="Edit note" onPress={() => setDraft(note)} />
        </View>
        <Text selectable style={typography.body}>{note}</Text>
      </Card> : <Button secondary label="Add something of your own" onPress={() => setDraft('')} />}
  </>;
}

const styles = StyleSheet.create({
  header: { gap: theme.spacing.small },
  back: { alignSelf: 'flex-start', minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small, paddingRight: theme.spacing.tiny },
  backText: { ...theme.type.label, color: theme.colors.accent },
  pressed: { opacity: 0.6 },
  appointment: { flexDirection: 'row', alignItems: 'center', padding: theme.spacing.compact, gap: theme.spacing.small,
    borderWidth: 1, borderColor: theme.colors.lavender, borderRadius: theme.radius.card, backgroundColor: theme.colors.soft },
  appointmentIcon: { width: 34, height: 34, borderRadius: theme.radius.small, alignItems: 'center',
    justifyContent: 'center', backgroundColor: theme.colors.lavender },
  appointmentCopy: { flex: 1 },
  appointmentLabel: { ...theme.type.caption, fontWeight: '600', color: theme.colors.accent },
  appointmentDate: typography.card,
  appointmentTime: typography.caption,
  noteHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' },
  loading: { flexDirection: 'row', gap: theme.spacing.small, alignItems: 'center' },
  input: { ...fieldStyles.control, minHeight: 100, textAlignVertical: 'top' },
});
