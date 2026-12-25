import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Button } from '@/ui/components';
import { fieldStyles } from '@/ui/fields';
import { theme } from '@/ui/theme';
import { clockTimeValue, localClockTime } from '../journey/upcomingSessionDateTime';
import { formatClockTime } from './scheduleFormatting';

export type MoodTimeFieldProps = { value: string; onChange: (time: string) => void; disabled?: boolean; dark?: boolean; compact?: boolean; label?: string; optional?: boolean };

export function MoodTimeField({ value, onChange, disabled, dark, compact, optional, label = 'Check-in time' }: MoodTimeFieldProps) {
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
      disabled={disabled} onPress={select} style={[fieldStyles.control, compact && fieldStyles.compact, dark && fieldStyles.dark, { justifyContent: 'center' }]}>
      <Text style={{ color: dark ? theme.colors.panelText : theme.colors.ink, ...theme.type.label }}>{value ? formatClockTime(value) : 'Choose time'}</Text>
    </Pressable>
    {open && Platform.OS === 'ios' ? <>
      <DateTimePicker accessibilityLabel={label} mode="time" display="spinner"
      value={selected} disabled={disabled} themeVariant={dark ? 'dark' : 'light'}
      onValueChange={(_, picked) => { if (picked) onChange(clockTimeValue(picked)); }} />
      {optional ? <Button label="Done" accessibilityLabel={`Done choosing ${label.toLowerCase()}`}
        variant="tertiary" disabled={disabled}
        onPress={() => { if (!value) onChange(clockTimeValue(selected)); setOpen(false); }} /> : null}
    </> : null}
  </View>;
}
