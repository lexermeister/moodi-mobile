import { useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { saveUpcomingSession } from './sharedUpcomingSessionStorage';
import { useUpcomingSessionSchedule } from './useUpcomingSessionSchedule';

export function UpcomingSession({ onPrepare, last }: { onPrepare: () => void; last: boolean }) {
  const { schedule, setSchedule, loadError, retry } = useUpcomingSessionSchedule();
  const [open, setOpen] = useState(false);

  const date = schedule && !loadError ? localCalendarDate(schedule.date) : null;
  const ready = !loadError && isUpcomingSessionSchedule(schedule);
  const loading = schedule === undefined && !loadError;
  const time = ready ? sessionTimeLabel(schedule.time) : undefined;
  const action = loadError ? 'Retry loading date' : loading ? 'Loading date…' :
    ready ? 'Prepare for session' : date ? 'Set time' : 'Set date & time';
  const subtitle = date ? [sessionDateLabel(date), time].filter(Boolean).join(' · ') : undefined;
  const accessibilityLabel = ['Next session', date?.toLocaleDateString(undefined, { dateStyle: 'full' }), time, action]
    .filter(Boolean).join(', ');

  function openCard() {
    if (loadError) retry();
    else if (ready) onPrepare();
    else setOpen(true);
  }

  return <>
    <JourneySessionCard variant="upcoming" last={last} title="Next session" subtitle={subtitle} action={action}
      accessibilityLabel={accessibilityLabel} onPress={openCard} disabled={loading} />
    {open ? <UpcomingSessionEditor schedule={schedule ?? null} onClose={() => setOpen(false)}
      onSave={value => { setSchedule(value); setOpen(false); }} /> : null}
  </>;
}

export function UpcomingSessionEditor({ schedule, onClose, onSave, save: store = saveUpcomingSession }: {
  schedule: UpcomingSessionDraft | null;
  onClose: () => void;
  onSave?: (schedule: UpcomingSessionSchedule) => void;
  /** Saves in place of the default. A failure keeps the editor open. */
  save?: (schedule: UpcomingSessionSchedule) => Promise<void>;
}) {
  const [draft, setDraft] = useState<UpcomingSessionDraft>(schedule ?? { date: '', time: null });
  const fields = useRef<SessionDateTimeFieldsHandle>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const validationMessage = submitted && !isUpcomingSessionSchedule(draft)
    ? isCalendarDate(draft.date) ? 'Choose a time for your next session.' : 'Choose a date for your next session.'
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
      await store(selected);
      onSave?.(selected);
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
        <Text accessibilityRole="header" style={typography.detail}>Next session</Text>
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
