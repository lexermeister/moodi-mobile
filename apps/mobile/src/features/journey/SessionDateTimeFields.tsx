import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { fieldStyles } from '@/ui/fields';
import { theme } from '@/ui/theme';
import {
  appointmentDateLabel, calendarDateValue, clockTimeValue, localCalendarDate, localClockTime, sessionTimeLabel,
  type SessionDateTimeFieldsProps,
} from './upcomingSessionDateTime';

import { AppointmentDate } from './AppointmentDate';

type PickerMode = 'date' | 'time';

export function SessionDateTimeFields({ schedule, onChange, disabled, dateOnly, dateLabel = 'Date',
  dateOptional, compactDate, dark, maximumDate }: SessionDateTimeFieldsProps) {
  const [picker, setPicker] = useState<{ mode: PickerMode; initialValue: Date } | null>(null);
  const selectedDate = schedule.date ? localCalendarDate(schedule.date) : null;
  const selectedTime = schedule.time ? localClockTime(schedule.time) : null;
  const dateValue = selectedDate && (dateOnly
    ? selectedDate.toLocaleDateString(undefined, { dateStyle: 'medium' })
    : appointmentDateLabel(selectedDate));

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
        onPress={() => togglePicker(mode, value)} style={[fieldStyles.control, styles.field, compactDate && fieldStyles.compact, dark && fieldStyles.dark]}>
        <Text style={[fieldStyles.label, dark && styles.darkLabel]}>{label}</Text>
        {mode === 'date' && value && !dateOnly
          ? <AppointmentDate date={value} style={[styles.value, dark && styles.darkValue]} alignEnd />
          : <Text style={[styles.value, styles.fieldValue, dark && styles.darkValue]}>{displayValue}</Text>}
      </Pressable>
      {pickerValue ? <View style={styles.picker}>
        <DateTimePicker accessibilityLabel={dateOptional && mode === 'date' ? dateLabel : `Session ${mode}`} mode={mode} display="spinner"
          maximumDate={mode === 'date' ? maximumDate : undefined}
          disabled={disabled} themeVariant={dark ? 'dark' : 'light'} value={pickerValue} onValueChange={(_, picked) => update(mode, picked)} />
        {dateOnly ? <Pressable accessibilityRole="button" disabled={disabled} style={styles.confirm}
          onPress={() => { if (!value) update(mode, pickerValue); setPicker(null); }}>
          <Text style={[styles.value, dark && styles.darkValue]}>Done</Text>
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
  fields: { gap: theme.spacing.small },
  field: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.small },
  fieldValue: { flexShrink: 1, textAlign: 'right' },
  picker: { alignItems: 'center', marginHorizontal: -theme.spacing.compact },
  confirm: { minHeight: theme.control.target, justifyContent: 'center', alignSelf: 'flex-end', paddingHorizontal: theme.spacing.compact },
  value: { ...theme.type.label, color: theme.colors.accent },
  darkLabel: { color: theme.colors.panelText },
  darkValue: { color: theme.colors.panelAccent },
});
