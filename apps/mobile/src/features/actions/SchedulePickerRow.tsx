import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { appNow } from '../demo/appClock';
import { calendarDateValue, clockTimeValue, localCalendarDate, localClockTime } from '../journey/upcomingSessionDateTime';

export type SchedulePickerRowProps = {
  kind: 'date' | 'time';
  title: string;
  inputLabel: string;
  value: string | null;
  detail: string;
  required?: boolean;
  disabled?: boolean;
  onChange: (value: string | null) => void;
};

/** Opens the system control from the schedule row; no intermediate expand-and-tap field. */
export function SchedulePickerRow({ kind, title, inputLabel, value, detail, required, disabled, onChange }: SchedulePickerRowProps) {
  const [draft, setDraft] = useState<Date | null>(null);
  function commit(picked: Date) {
    onChange(kind === 'date' ? calendarDateValue(picked) : clockTimeValue(picked));
  }
  function open() {
    const selected = kind === 'date' ? value ? localCalendarDate(value) : appNow() : localClockTime(value || '20:00');
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ mode: kind, value: selected, onValueChange: (_, picked) => { if (picked) commit(picked); } });
    } else setDraft(selected);
  }
  return <View style={styles.group}>
    <Pressable accessibilityRole="button" accessibilityLabel={inputLabel} accessibilityValue={{ text: detail }}
      accessibilityState={{ disabled }} disabled={disabled} onPress={open}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={styles.label}>{title}</Text>
      <Text style={[styles.value, !value && required && styles.required]}>{detail}</Text>
      <Text aria-hidden style={styles.chevron}>›</Text>
    </Pressable>
    {value && !required ? <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${inputLabel.toLowerCase()}`}
      disabled={disabled} onPress={() => onChange(null)} style={styles.clear}>
      <Text style={styles.clearText}>×</Text>
    </Pressable> : null}
    {draft ? <Modal transparent animationType="fade" onRequestClose={() => setDraft(null)}>
      <View style={styles.scrim}>
        <View accessibilityViewIsModal style={styles.sheet}>
          <Text accessibilityRole="header" style={typography.card}>{title}</Text>
          <DateTimePicker accessibilityLabel={inputLabel} mode={kind} display="spinner" themeVariant="light"
            value={draft} onValueChange={(_, picked) => { if (picked) setDraft(picked); }} />
          <Button label="Done" onPress={() => { commit(draft); setDraft(null); }} />
          <Button label="Cancel" variant="tertiary" onPress={() => setDraft(null)} />
        </View>
      </View>
    </Modal> : null}
  </View>;
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', alignItems: 'center' },
  row: { flex: 1, minHeight: theme.control.target, paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.small,
    flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small },
  label: { ...theme.type.label, color: theme.colors.ink, flexShrink: 1 },
  value: { ...theme.type.secondary, color: theme.colors.muted, flex: 1, flexShrink: 1, textAlign: 'right' },
  required: { color: theme.colors.accent },
  chevron: { color: theme.colors.accent, fontSize: 18, lineHeight: 20 },
  pressed: { backgroundColor: theme.colors.background },
  clear: { width: theme.control.target, minHeight: theme.control.target, alignItems: 'center', justifyContent: 'center' },
  clearText: { ...theme.type.section, color: theme.colors.muted },
  scrim: { flex: 1, backgroundColor: theme.colors.scrim, justifyContent: 'center', padding: theme.spacing.medium },
  sheet: { alignSelf: 'center', width: '100%', maxWidth: 420, backgroundColor: theme.colors.surface,
    padding: theme.spacing.medium, gap: theme.spacing.small, borderRadius: theme.radius.sheet },
});
