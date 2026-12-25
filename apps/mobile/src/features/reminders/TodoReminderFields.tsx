import { FieldRow, fieldStyles } from '@/ui/fields';
import { TextInput, View } from 'react-native';
import { MoodTimeField } from '../actions/MoodTimeField';
import { SessionDateTimeFields } from '../journey/SessionDateTimeFields';
import { reminderStyles } from './ReminderControls';
import type { TodoReminderRule } from './reminderTypes';

export function TodoReminderFields({ rule, disabled = false, onChange }: {
  rule: TodoReminderRule; disabled?: boolean; onChange: (changes: Partial<TodoReminderRule>) => void;
}) {
  return <View style={reminderStyles.editor}>
    <SessionDateTimeFields dateOnly dateOptional compactDate dateLabel="Reminder date"
      schedule={{ date: rule.date, time: null }} disabled={disabled}
      onChange={({ date }) => onChange({ date })} />
    <FieldRow label="Reminder time">
      <MoodTimeField compact label="Reminder time" value={rule.time} disabled={disabled}
        onChange={time => onChange({ time })} />
    </FieldRow>
    <FieldRow label="Timezone">
      <TextInput accessibilityLabel="Timezone" autoCapitalize="none" autoCorrect={false}
        value={rule.time_zone} onChangeText={time_zone => onChange({ time_zone })}
        style={[fieldStyles.control, fieldStyles.compact]} editable={!disabled} />
    </FieldRow>
  </View>;
}
