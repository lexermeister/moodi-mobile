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
import { isUpcomingSessionSchedule, localCalendarDate, sessionTimeLabel } from './upcomingSessionDateTime';
import { useUpcomingSessionSchedule } from './useUpcomingSessionSchedule';

const dateLabel = (day: string) => localCalendarDate(day).toLocaleDateString(undefined, { dateStyle: 'medium' });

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
        <Text style={typography.body}>Next session · {dateLabel(schedule.date)} · {sessionTimeLabel(schedule.time)}</Text>
        <BriefContent key={`${latest?.id ?? 'new'}:${latest?.backendRecordingId ?? ''}`} noteKey={latest?.id ?? 'new'}
          recordingId={latest?.backendRecordingId ?? null} startedAt={latest?.createdAt ?? null} />
      </> : <Text style={typography.body}>Set your next session’s date and time in Journey to open the brief.</Text>}
    {editing && scheduled ? <UpcomingSessionEditor schedule={schedule} onClose={() => setEditing(false)}
      onSave={value => { setSchedule(value); setEditing(false); }} /> : null}
  </Page>;
}

function BriefContent({ noteKey, recordingId, startedAt }: {
  noteKey: string; recordingId: string | null; startedAt: string | null;
}) {
  const [brief, setBrief] = useState<PreSessionBrief | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [loadNoteAttempt, setLoadNoteAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 180_000);
    void generatePreSessionBrief(recordingId, startedAt, controller.signal)
      .then(result => { if (active) setBrief(result); })
      .catch(cause => {
        if (active) setError(controller.signal.aborted ? 'The brief took too long to generate.' :
          cause instanceof Error ? cause.message : 'Could not generate your brief.');
      })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [recordingId, startedAt, retry]);

  useEffect(() => {
    let active = true;
    void loadPreSessionNote(noteKey)
      .then(value => { if (active) setNote(value); })
      .catch(() => { if (active) setNoteError('Could not load your note.'); });
    return () => { active = false; };
  }, [noteKey, loadNoteAttempt]);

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
      <Button secondary label="Try again" onPress={() => { setError(null); setRetry(value => value + 1); }} />
    </Card> : !brief ? <View style={styles.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={theme.colors.accent} />
      <Text style={typography.body}>Preparing your brief…</Text>
    </View> : <>
      <Text style={typography.body}>{brief.period_start === brief.period_end
        ? dateLabel(brief.period_start)
        : `${dateLabel(brief.period_start)} – ${dateLabel(brief.period_end)}`}</Text>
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
