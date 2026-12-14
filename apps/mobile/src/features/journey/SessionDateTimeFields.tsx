import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import {
  appointmentDateLabel, calendarDateValue, clockTimeValue, localCalendarDate, localClockTime, sessionTimeLabel,
  type SessionDateTimeFieldsProps,
} from './upcomingSessionDateTime';

type PickerMode = 'date' | 'time';

export function SessionDateTimeFields({ schedule, onChange, disabled, dateOnly, dateLabel = 'Date',
  dateOptional, maximumDate }: SessionDateTimeFieldsProps) {
  const [picker, setPicker] = useState<{ mode: PickerMode; initialValue: Date } | null>(null);
  const selectedDate = schedule.date ? localCalendarDate(schedule.date) : null;
  const selectedTime = schedule.time ? localClockTime(schedule.time) : null;
  const dateValue = selectedDate && (dateOnly
    ? selectedDate.toLocaleDateString(undefined, { dateStyle: 'medium' })
    : appointmentDateLabel(selectedDate, { raisedOrdinal: true }));

  function update(mode: PickerMode, value?: Date) {
    if (!value) return;
    if (mode === 'date') onChange({ ...schedule, date: calendarDateValue(value) });
    else onChange({ ...schedule, time: clockTimeValue(value) });
  }

  function togglePicker(mode: PickerMode, selected: Date | null) {
    const initialValue = selected ?? new Date();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ mode, value: initialValue, maximumDate: mode === 'date' ? maximumDate : undefined,
        onValueChange: (_, picked) => update(mode, picked) });
    } else if (picker?.mode === mode) {
      setPicker(null);
    } else {
      if (!selected && !dateOnly) update(mode, initialValue);
      setPicker({ mode, initialValue });
    }
  }

  function renderField(mode: PickerMode, label: string, displayValue: string, value: Date | null) {
    const activePicker = picker?.mode === mode ? picker : null;
    const pickerValue = activePicker ? value ?? activePicker.initialValue : null;
    return <View>
      <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled, expanded: !!activePicker }}
        accessibilityLabel={mode === 'date' && value && !dateOnly ? `${label}, ${appointmentDateLabel(value)}` : undefined}
        onPress={() => togglePicker(mode, value)} style={styles.field}>
        <Text style={[styles.fieldText, styles.label]}>{label}</Text>
        <Text style={[styles.fieldText, styles.value, styles.fieldValue]}>{displayValue}</Text>
      </Pressable>
      {pickerValue ? <View style={styles.picker}>
        <DateTimePicker accessibilityLabel={dateOptional && mode === 'date' ? dateLabel : `Session ${mode}`} mode={mode} display="spinner"
          maximumDate={mode === 'date' ? maximumDate : undefined}
          disabled={disabled} themeVariant="light" value={pickerValue} onValueChange={(_, picked) => update(mode, picked)} />
        {dateOnly ? <Pressable accessibilityRole="button" disabled={disabled} style={styles.confirm}
          onPress={() => { if (!value) update(mode, pickerValue); setPicker(null); }}>
          <Text style={styles.value}>Done</Text>
        </Pressable> : null}
      </View> : null}
    </View>;
  }

  return <View style={styles.fields}>
    {renderField('date', dateLabel, dateValue ?? 'Set date', selectedDate)}
    {dateOnly ? null : renderField('time', 'Time', schedule.time ? sessionTimeLabel(schedule.time) : 'Set time', selectedTime)}
  </View>;
}

const styles = StyleSheet.create({
  fields: { gap: 8 },
  field: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    columnGap: 8, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12,
    borderWidth: 1, borderColor: theme.colors.line, backgroundColor: theme.colors.background },
  fieldText: { lineHeight: 20, includeFontPadding: false, textAlignVertical: 'center' },
  fieldValue: { flexShrink: 1, textAlign: 'right' },
  picker: { alignItems: 'center', marginHorizontal: -12 },
  confirm: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end', paddingHorizontal: 12 },
  label: { color: theme.colors.ink, fontSize: 15, fontWeight: '600' },
  value: { color: theme.colors.accent, fontSize: 15, fontWeight: '600' },
});
