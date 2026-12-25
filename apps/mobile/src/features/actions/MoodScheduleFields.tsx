import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { theme } from '@/ui/theme';
import { ReminderField, reminderStyles } from '../reminders/ReminderControls';
import { MoodTimeField } from './MoodTimeField';
import { WEEKDAYS, type MoodSchedule } from './moodSetup';

const frequencies = [{ value: 'daily', label: 'Daily' }, { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Weekly' }] as const;

export function MoodScheduleFields({ schedule, onChange, disabled, dark, deviceZone, timeLabel = 'Check-in time',
  frequencyLabel = 'Frequency', editableZone, compact }: {
  schedule: MoodSchedule; onChange: (schedule: MoodSchedule) => void; disabled?: boolean; dark?: boolean; deviceZone: string; timeLabel?: string; editableZone?: boolean;
  frequencyLabel?: string; compact?: boolean;
}) {
  const text = { color: dark ? theme.colors.panelText : theme.colors.ink };
  const selected = (active: boolean) => [styles.choice, {
    backgroundColor: active ? theme.colors.lavender : dark ? theme.colors.panelSelected : theme.colors.soft,
    opacity: disabled ? 0.5 : 1,
  }];
  const choiceText = (active: boolean) => [styles.label, active ? { color: theme.colors.ink } : text];
  return <View style={compact ? reminderStyles.editor : styles.fields}>
    <Text style={[styles.label, text]}>{frequencyLabel}</Text>
    <View style={styles.choices}>{frequencies.map(({ value, label }) => <Pressable key={value}
      accessibilityRole="button" accessibilityState={{ selected: schedule.cadence === value, disabled }} disabled={disabled}
      onPress={() => onChange({ ...schedule, cadence: value, weeklyWeekday: value === 'weekly' ? schedule.weeklyWeekday : null })}
      style={selected(schedule.cadence === value)}><Text style={choiceText(schedule.cadence === value)}>{label}</Text></Pressable>)}</View>
    {schedule.cadence === 'weekly' ? <>
      <Text style={[styles.label, text]}>Day of the week</Text>
      <View style={styles.choices}>{WEEKDAYS.map((day, index) => <Pressable key={day} accessibilityRole="button"
        accessibilityState={{ selected: schedule.weeklyWeekday === index, disabled }} disabled={disabled}
        onPress={() => onChange({ ...schedule, weeklyWeekday: index })} style={selected(schedule.weeklyWeekday === index)}>
        <Text style={choiceText(schedule.weeklyWeekday === index)}>{day}</Text></Pressable>)}</View>
    </> : null}
    {compact ? <>
      <ReminderField label={timeLabel}>
        <MoodTimeField label={timeLabel} value={schedule.time}
          onChange={time => onChange({ ...schedule, time })} disabled={disabled} />
      </ReminderField>
      <ReminderField label="Timezone">
        {editableZone ? <TextInput accessibilityLabel="Timezone" autoCapitalize="none" autoCorrect={false}
          value={schedule.timeZone} editable={!disabled} onChangeText={timeZone => onChange({ ...schedule, timeZone })}
          style={reminderStyles.input} /> : <Text style={[styles.compactZone, text]}>{schedule.timeZone}</Text>}
      </ReminderField>
    </> : <>
      <Text style={[styles.label, text]}>{timeLabel}</Text>
      <MoodTimeField label={timeLabel} value={schedule.time} onChange={time => onChange({ ...schedule, time })} disabled={disabled} dark={dark} />
      <Text style={[styles.label, text]}>Timezone</Text>
      {editableZone ? <TextInput accessibilityLabel="Timezone" autoCapitalize="none" autoCorrect={false}
        value={schedule.timeZone} editable={!disabled} onChangeText={timeZone => onChange({ ...schedule, timeZone })}
        style={[styles.zone, text]} /> : <Text style={text}>{schedule.timeZone}</Text>}
    </>}
    {schedule.timeZone !== deviceZone ? <Pressable accessibilityRole="button" disabled={disabled}
      onPress={() => onChange({ ...schedule, timeZone: deviceZone })} style={selected(false)}>
      <Text style={choiceText(false)}>Use device timezone ({deviceZone})</Text></Pressable> : null}
  </View>;
}
const styles = StyleSheet.create({
  fields: { gap: theme.spacing.compact }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small },
  choice: { minHeight: theme.control.target, justifyContent: 'center', borderRadius: theme.radius.small, paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.small },
  label: theme.type.label,
  compactZone: { ...theme.type.secondary, paddingVertical: theme.spacing.small },
  zone: { minHeight: theme.control.target, borderWidth: 1, borderColor: theme.colors.line,
    borderRadius: theme.radius.button, paddingHorizontal: theme.spacing.compact },
});
