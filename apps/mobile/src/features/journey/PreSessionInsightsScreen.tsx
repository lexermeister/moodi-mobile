import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, Page, typography } from '@/ui/components';
import { fieldStyles } from '@/ui/fields';
import { theme } from '@/ui/theme';
import { generatePreSessionBrief, loadPreSessionBrief, MoodiApiError, savePreSessionReview } from '../recordings/recordingApi';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { briefHeadings, briefSectionPoints, type PreSessionBrief } from './preSessionBrief';
import { PreSessionInsightsEditor } from './PreSessionInsightsEditor';
import { loadPreSessionNote, savePreSessionNote } from './preSessionNoteStorage';
import { sortedSessions } from './sessionPresentation';
import { UpcomingSessionEditor } from './UpcomingSession';
import { appointmentDateLabel, isUpcomingSessionSchedule, localCalendarDate, sessionTimeLabel,
  type UpcomingSessionSchedule } from './upcomingSessionDateTime';
import { useUpcomingSessionSchedule } from './useUpcomingSessionSchedule';

function briefPeriodLabel(start: string, end: string, raisedOrdinal = false) {
  const startDay = localCalendarDate(start);
  const endDay = localCalendarDate(end);
  const endLabel = appointmentDateLabel(endDay, { raisedOrdinal });
  if (start === end) return endLabel;
  const startLabel = appointmentDateLabel(startDay, {
    includeYear: startDay.getFullYear() !== endDay.getFullYear(), raisedOrdinal,
  });
  return `${startLabel} – ${endLabel}`;
}
const appointmentWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' });

export function PreSessionInsightsScreen() {
  const router = useRouter();
  const { recordings, isLoading } = useSharedRecordingLibrary();
  const { schedule, setSchedule, loadError, retry } = useUpcomingSessionSchedule();
  const [editing, setEditing] = useState(false);
  const scheduled = !loadError && isUpcomingSessionSchedule(schedule);
  const latest = sortedSessions(recordings)[0];
  return <Page>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Journey"
        style={({ pressed }) => [styles.back, pressed && styles.pressed]} onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/journey');
      }}>
        <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }}
          size={16} tintColor={theme.colors.accent} fallback={<Text style={styles.backText}>←</Text>} />
        <Text style={styles.backText}>Back to Journey</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>Pre-session insights</Text>
    </View>
    {loadError ? <Card>
      <Text accessibilityRole="alert" style={typography.error}>Could not load your next session.</Text>
      <Button secondary label="Try again" onPress={retry} />
    </Card> : schedule === undefined || isLoading
      ? <ActivityIndicator accessibilityLabel="Loading sessions" color={theme.colors.accent} />
      : scheduled ? <>
        <NextSessionDate schedule={schedule} onEdit={() => setEditing(true)} />
        <BriefContent key={`${latest?.id ?? 'new'}:${latest?.backendRecordingId ?? ''}`} noteKey={latest?.id ?? 'new'}
          recordingId={latest?.backendRecordingId ?? null} startedAt={latest?.createdAt ?? null} />
      </> : <Text style={typography.body}>Set your next session’s date and time in Journey to open the brief.</Text>}
    {editing && scheduled ? <UpcomingSessionEditor schedule={schedule} onClose={() => setEditing(false)}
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

function BriefContent({ noteKey, recordingId, startedAt }: {
  noteKey: string; recordingId: string | null; startedAt: string | null;
}) {
  const [brief, setBrief] = useState<PreSessionBrief | null>(null);
  const briefId = brief?.brief_id;
  const revision = brief?.revision;
  const [error, setError] = useState<{ message: string; source: 'load' | 'generate' } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [generating, setGenerating] = useState(false);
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

  async function generateBrief() {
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
  }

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
    </View> : !brief ? <Button label="Generate insights" onPress={() => void generateBrief()} /> : <>
      <Card>
        <View style={styles.briefHeader}>
          <View style={styles.briefTitle}>
            <Text accessibilityRole="header" style={typography.heading}>Session brief</Text>
            <Text style={typography.secondary} accessibilityLabel={`Brief covers ${briefPeriodLabel(brief.period_start, brief.period_end)}`}>
              {briefPeriodLabel(brief.period_start, brief.period_end, true)}
            </Text>
          </View>
          {briefId && revision ? <Button variant="tertiary" label="Edit summary" onPress={() => setEditingBrief(true)} /> : null}
        </View>
        {brief.sections.map(section => {
          const points = briefSectionPoints(brief, section);
          if (!points.length) return null;
          return <View key={section.key} style={[styles.section, section.key === 'carry_forward' && styles.followUp]}>
            <Text accessibilityRole="header" style={typography.card}>{briefHeadings[section.key]}</Text>
            {points.length > 1 || !!section.bullets?.length
              ? <View role="list" style={styles.recapList}>
                {points.map((point, index) => <View key={index} role="listitem" style={styles.recapItem}>
                  <Text aria-hidden style={styles.bullet}>•</Text>
                  <Text style={[typography.body, styles.recapText]}>{point}</Text>
                </View>)}
              </View>
              : <Text style={typography.body}>{points[0]}</Text>}
          </View>;
        })}
      </Card>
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
        <Text accessibilityRole="header" style={typography.heading}>Your addition</Text>
        <Text style={typography.body}>{note}</Text>
        <Button secondary label="Edit note" onPress={() => setDraft(note)} />
      </Card> : <Button secondary label="Add something of your own" onPress={() => setDraft('')} />}
  </>;
}

const styles = StyleSheet.create({
  header: { alignItems: 'flex-start', gap: theme.spacing.compact },
  back: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small, paddingRight: theme.spacing.tiny },
  backText: { ...theme.type.label, color: theme.colors.accent },
  pressed: { opacity: 0.6 },
  title: typography.title,
  appointment: { flexDirection: 'row', alignItems: 'center', padding: theme.spacing.medium, gap: theme.spacing.compact,
    borderWidth: 1, borderColor: theme.colors.lavender, borderRadius: theme.radius.card, backgroundColor: theme.colors.soft },
  appointmentIcon: { width: 38, height: 38, borderRadius: theme.radius.small, alignItems: 'center',
    justifyContent: 'center', backgroundColor: theme.colors.lavender },
  appointmentCopy: { flex: 1, gap: theme.spacing.tiny },
  appointmentLabel: { ...theme.type.caption, fontWeight: '600', color: theme.colors.accent },
  appointmentDate: typography.heading,
  appointmentTime: typography.secondary,
  briefHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.small },
  briefTitle: { flexGrow: 1, flexShrink: 1, flexBasis: 148, gap: theme.spacing.tiny },
  section: { borderTopWidth: 1, borderColor: theme.colors.line, paddingTop: theme.spacing.compact, gap: theme.spacing.tiny },
  followUp: { borderTopWidth: 0, borderRadius: theme.radius.button, padding: theme.spacing.compact, backgroundColor: theme.colors.soft },
  recapList: { gap: theme.spacing.tiny },
  recapItem: { flexDirection: 'row', gap: theme.spacing.small },
  bullet: { ...theme.type.body, color: theme.colors.accent },
  recapText: { flex: 1 },
  loading: { flexDirection: 'row', gap: theme.spacing.small, alignItems: 'center' },
  input: { ...fieldStyles.control, minHeight: 100, textAlignVertical: 'top' },
});
