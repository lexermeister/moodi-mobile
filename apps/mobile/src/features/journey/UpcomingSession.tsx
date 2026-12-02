import { useRef, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { JourneySessionCard } from './JourneySessionCard';
import { SessionDateTimeFields } from './SessionDateTimeFields';
import { sessionDateLabel } from './sessionPresentation';
import {
  isCalendarDate, isUpcomingSessionSchedule, localCalendarDate, sessionTimeLabel,
  type SessionDateTimeFieldsHandle, type UpcomingSessionDraft, type UpcomingSessionSchedule,
} from './upcomingSessionDateTime';
import { saveUpcomingSession } from './upcomingSessionStorage';
import { useUpcomingSessionSchedule } from './useUpcomingSessionSchedule';

export function UpcomingSession({ onPrepare }: { onPrepare: () => void }) {
  const { schedule, setSchedule, loadError, retry } = useUpcomingSessionSchedule();
  const [open, setOpen] = useState(false);

  const date = schedule ? localCalendarDate(schedule.date) : null;
  const time = schedule?.time ? sessionTimeLabel(schedule.time) : date ? 'Set time' : undefined;
  const ready = !loadError && isUpcomingSessionSchedule(schedule);
  const loading = schedule === undefined && !loadError;
  const title = loadError ? 'Retry loading date' : date ? sessionDateLabel(date) : loading ? 'Loading date…' : 'Set date';
  const accessibilityLabel = date && !loadError
    ? `${ready ? 'Open pre-session insights' : 'Edit next session'}, ${date.toLocaleDateString(undefined, { dateStyle: 'full' })}${time ? `, ${time}` : ''}`
    : `${title}, next session`;

  function openCard() {
    if (loadError) retry();
    else if (ready) onPrepare();
    else setOpen(true);
  }

  return <>
    <JourneySessionCard variant="upcoming" title={title} label="Next session" time={loadError ? undefined : time}
      accessibilityLabel={accessibilityLabel} onPress={openCard} disabled={loading} />
    {open ? <UpcomingSessionEditor schedule={schedule ?? null} onClose={() => setOpen(false)}
      onSave={value => { setSchedule(value); setOpen(false); }} /> : null}
  </>;
}

export function UpcomingSessionEditor({ schedule, onClose, onSave }: {
  schedule: UpcomingSessionDraft | null;
  onClose: () => void;
  onSave: (schedule: UpcomingSessionSchedule) => void;
}) {
  const [draft, setDraft] = useState<UpcomingSessionDraft>(schedule ?? { date: '', time: null });
  const fields = useRef<SessionDateTimeFieldsHandle>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const dateMessage = Platform.OS === 'web'
    ? 'Enter a full date, for example 09.12.2026.'
    : 'Choose a date for your next session.';
  const validationMessage = submitted && !isUpcomingSessionSchedule(draft)
    ? isCalendarDate(draft.date) ? 'Choose a time for your next session.' : dateMessage
    : null;

  async function save() {
    if (saving) return;
    const selected = fields.current?.read() ?? draft;
    setDraft(selected);
    setSubmitted(true);
    setSaveError(false);
    if (!isUpcomingSessionSchedule(selected)) return;
    setSaving(true);
    try {
      await saveUpcomingSession(selected);
      onSave(selected);
    } catch {
      setSaveError(true);
      setSaving(false);
    }
  }

  function cancel() {
    if (!saving) onClose();
  }

  return <Modal visible transparent animationType="fade" onRequestClose={cancel}>
    <SafeAreaView style={styles.overlay}>
      <View accessibilityViewIsModal style={styles.dialog}>
        <Text accessibilityRole="header" style={typography.heading}>Next session</Text>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.fields} keyboardShouldPersistTaps="handled">
          <SessionDateTimeFields ref={fields} schedule={draft} onChange={setDraft} disabled={saving} />
          {validationMessage ? <Text accessibilityRole="alert" style={typography.error}>{validationMessage}</Text> : null}
          {saveError ? <Text accessibilityRole="alert" style={typography.error}>Could not save the next session. Try again.</Text> : null}
        </ScrollView>
        <View style={styles.buttons}>
          <View style={styles.button}><Button secondary label="Cancel" onPress={cancel} disabled={saving} /></View>
          <View style={styles.button}><Button label={saving ? 'Saving…' : 'Save'} onPress={save} disabled={saving} /></View>
        </View>
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 12, backgroundColor: '#24222B66' },
  dialog: { width: '100%', maxWidth: 360, maxHeight: '100%', gap: 16, padding: 16,
    borderRadius: theme.radius.card, borderWidth: 1, borderColor: theme.colors.lavender, backgroundColor: theme.colors.surface },
  scroll: { flexGrow: 0, flexShrink: 1, marginHorizontal: -16 },
  fields: { paddingHorizontal: 16, gap: 8 },
  buttons: { flexDirection: 'row', gap: 8 },
  button: { flex: 1 },
});
