import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { clockTimeValue, localClockTime } from '../journey/upcomingSessionDateTime';
import { formatClockTime } from './scheduleFormatting';

export type MoodTimeFieldProps = { value: string; onChange: (time: string) => void; disabled?: boolean; dark?: boolean; label?: string };

export function MoodTimeField({ value, onChange, disabled, dark, label = 'Check-in time' }: MoodTimeFieldProps) {
  const [open, setOpen] = useState(false);
  const selected = localClockTime(value || '20:00');
  function select() {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ mode: 'time', value: selected,
        onValueChange: (_, picked) => { if (picked) onChange(clockTimeValue(picked)); } });
    } else setOpen(current => !current);
  }
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open, disabled }}
      disabled={disabled} onPress={select} style={{ minHeight: theme.control.button, justifyContent: 'center', paddingHorizontal: theme.spacing.compact,
        borderRadius: theme.radius.button, borderWidth: 1, borderColor: dark ? theme.colors.panelLine : theme.colors.line }}>
      <Text style={{ color: dark ? theme.colors.panelText : theme.colors.ink, ...theme.type.label }}>{value ? formatClockTime(value) : 'Choose time'}</Text>
    </Pressable>
    {open && Platform.OS === 'ios' ? <DateTimePicker accessibilityLabel={label} mode="time" display="spinner"
      value={selected} disabled={disabled} themeVariant={dark ? 'dark' : 'light'}
      onValueChange={(_, picked) => { if (picked) onChange(clockTimeValue(picked)); }} /> : null}
  </View>;
}
