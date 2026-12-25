import { StyleSheet, Text, TextInput, View } from 'react-native';
import { typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { MoodTimeField } from '../actions/MoodTimeField';
import { SessionDateTimeFields } from '../journey/SessionDateTimeFields';
import type { TodoReminderRule } from './reminderTypes';

export function TodoReminderFields({ rule, disabled = false, onChange }: {
  rule: TodoReminderRule; disabled?: boolean; onChange: (changes: Partial<TodoReminderRule>) => void;
}) {
  return <View style={styles.fields}>
    <SessionDateTimeFields dateOnly dateOptional dateLabel="Reminder date"
      schedule={{ date: rule.date, time: null }} disabled={disabled}
      onChange={({ date }) => onChange({ date })} />
    <Text style={typography.caption}>Reminder time</Text>
    <MoodTimeField label="Reminder time" value={rule.time} disabled={disabled}
      onChange={time => onChange({ time })} />
    <Text style={typography.caption}>Timezone</Text>
    <TextInput accessibilityLabel="Timezone" autoCapitalize="none" autoCorrect={false}
      value={rule.time_zone} onChangeText={time_zone => onChange({ time_zone })}
      style={styles.input} editable={!disabled} />
  </View>;
}

const styles = StyleSheet.create({
  fields: { gap: theme.spacing.small },
  input: { minHeight: theme.control.target, borderWidth: 1, borderColor: theme.colors.line,
    borderRadius: theme.radius.button, paddingHorizontal: theme.spacing.compact, color: theme.colors.ink },
});
