import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, Page, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { generatePreSessionBrief } from '../recordings/recordingApi';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { briefHeadings, type PreSessionBrief } from './preSessionBrief';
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
      {scheduled ? <Button secondary label="Edit date & time" onPress={() => setEditing(true)} /> : null}
    </View>
    <Text accessibilityRole="header" style={styles.title}>Pre-session insights</Text>
    {loadError ? <Card>
      <Text accessibilityRole="alert" style={typography.error}>Could not load your next session.</Text>
      <Button secondary label="Try again" onPress={retry} />
    </Card> : schedule === undefined || isLoading
      ? <ActivityIndicator accessibilityLabel="Loading sessions" color={theme.colors.accent} />
      : scheduled ? <>
        <NextSessionDate schedule={schedule} />
        <BriefContent key={`${latest?.id ?? 'new'}:${latest?.backendRecordingId ?? ''}`} noteKey={latest?.id ?? 'new'}
          recordingId={latest?.backendRecordingId ?? null} startedAt={latest?.createdAt ?? null} />
      </> : <Text style={typography.body}>Set your next session’s date and time in Journey to open the brief.</Text>}
    {editing && scheduled ? <UpcomingSessionEditor schedule={schedule} onClose={() => setEditing(false)}
      onSave={value => { setSchedule(value); setEditing(false); }} /> : null}
  </Page>;
}

function NextSessionDate({ schedule }: { schedule: UpcomingSessionSchedule }) {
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
  </View>;
}

function BriefContent({ noteKey, recordingId, startedAt }: {
  noteKey: string; recordingId: string | null; startedAt: string | null;
}) {
  const [brief, setBrief] = useState<PreSessionBrief | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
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
        setError(controller.signal.aborted ? 'The brief took too long to generate.' :
          cause instanceof Error ? cause.message : 'Could not generate your brief.');
      }
    } finally {
      clearTimeout(pending.timeout);
      if (generation.current === pending) {
        generation.current = null;
        setGenerating(false);
      }
    }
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
      <Text accessibilityRole="alert" style={typography.error}>{error}</Text>
      <Button secondary label="Try again" onPress={() => void generateBrief()} />
    </Card> : generating ? <View style={styles.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={theme.colors.accent} />
      <Text style={typography.body}>Preparing your brief…</Text>
    </View> : !brief ? <Button label="Generate insights" onPress={() => void generateBrief()} /> : <>
      <Text style={typography.body} accessibilityLabel={`Brief covers ${briefPeriodLabel(brief.period_start, brief.period_end)}`}>
        Brief covers · {briefPeriodLabel(brief.period_start, brief.period_end, true)}
      </Text>
      {brief.sections.map(section => <View key={section.key}
        style={[styles.section, section.key === 'carry_forward' && styles.followUp]}>
        <Text accessibilityRole="header" style={typography.heading}>{briefHeadings[section.key]}</Text>
        {section.key === 'last_session' && !!section.bullets?.length
          ? <View role="list" style={styles.recapList}>
            {section.bullets.map(point => <View key={point} role="listitem" style={styles.recapItem}>
              <Text aria-hidden style={styles.bullet}>•</Text>
              <Text style={[styles.prose, styles.recapText]}>{point}</Text>
            </View>)}
          </View>
          : <Text style={styles.prose}>{section.text}</Text>}
      </View>)}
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
        <Text style={styles.prose}>{note}</Text>
        <Button secondary label="Edit note" onPress={() => setDraft(note)} />
      </Card> : <Button secondary label="Add something of your own" onPress={() => setDraft('')} />}
  </>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 4 },
  backText: { fontSize: 14, fontWeight: '600', color: theme.colors.accent },
  pressed: { opacity: 0.6 },
  title: { fontSize: 24, fontWeight: '700', color: theme.colors.ink },
  appointment: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14,
    borderWidth: 1, borderColor: theme.colors.lavender, borderRadius: theme.radius.card,
    backgroundColor: theme.colors.soft },
  appointmentIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center',
    justifyContent: 'center', backgroundColor: theme.colors.lavender },
  appointmentCopy: { flex: 1, gap: 2 },
  appointmentLabel: { fontSize: 13, fontWeight: '600', color: theme.colors.accent },
  appointmentDate: { fontSize: 20, fontWeight: '700', color: theme.colors.ink },
  appointmentTime: { fontSize: 14, color: theme.colors.muted },
  section: { borderTopWidth: 1, borderColor: theme.colors.line, paddingTop: 16, gap: 8 },
  followUp: { borderTopWidth: 0, borderRadius: theme.radius.card, padding: 16, backgroundColor: theme.colors.soft },
  prose: { fontSize: 16, lineHeight: 25, color: theme.colors.ink },
  recapList: { gap: 8 },
  recapItem: { flexDirection: 'row', gap: 10 },
  bullet: { color: theme.colors.accent, fontSize: 16, lineHeight: 25 },
  recapText: { flex: 1 },
  loading: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: { minHeight: 100, padding: 12, fontSize: 16, borderWidth: 1, borderRadius: 12,
    textAlignVertical: 'top', borderColor: theme.colors.line, color: theme.colors.ink },
});
