import { SymbolView } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { recurringRule, reminderDeviceZone, scheduleFromRule, validRecurringReminder, validTodoReminder } from '../reminders/actionReminderRules';
import { TodoReminderFields } from '../reminders/TodoReminderFields';
import type { RecurringReminderRule, TodoReminderRule } from '../reminders/reminderTypes';
import { MoodScheduleFields } from './MoodScheduleFields';
import { formatClockTime } from './scheduleFormatting';

export function ActionReminderRow({ summary, disabled, children }: {
  summary?: string; disabled?: boolean; children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel="Reminder" accessibilityHint={summary}
      accessibilityState={{ expanded, disabled }}
      disabled={disabled} onPress={() => setExpanded(value => !value)} style={styles.row}>
      <Text style={styles.label}>Reminder</Text>
      {summary ? <Text style={typography.caption}>{summary}</Text> : null}
      <View aria-hidden>
        <SymbolView name={expanded ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }
          : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={20} tintColor={theme.colors.muted} />
      </View>
    </Pressable>
    {expanded ? <View style={styles.content}>{children}</View> : null}
  </View>;
}

type DraftProps = { disabled: boolean } & (
  { kind: 'todo'; rule: TodoReminderRule; onChange: (rule: TodoReminderRule) => void } |
  { kind: 'recurring'; rule: RecurringReminderRule; onChange: (rule: RecurringReminderRule) => void }
);

export function ActionReviewReminder(props: DraftProps) {
  const { disabled, rule } = props;
  const enabled = rule.state === 'enabled';
  const complete = props.kind === 'todo' ? validTodoReminder(props.rule) : validRecurringReminder(props.rule);
  return <ActionReminderRow disabled={disabled} summary={enabled ? complete ? formatClockTime(rule.time) : 'Set time' : 'Off'}>
    <View style={styles.toggle}>
      <Text style={typography.body}>Remind me</Text>
      <Switch accessibilityLabel="Remind me" value={enabled} disabled={disabled} onValueChange={value => {
        const state = value ? 'enabled' : 'disabled';
        if (props.kind === 'todo') props.onChange({ ...props.rule, state });
        else props.onChange({ ...props.rule, state });
      }} />
    </View>
    {enabled ? <>
      {props.kind === 'todo' ? <TodoReminderFields rule={props.rule} disabled={disabled}
        onChange={changes => props.onChange({ ...props.rule, ...changes })} /> :
        <MoodScheduleFields schedule={scheduleFromRule(props.rule)} onChange={schedule => props.onChange(recurringRule(schedule, 'enabled'))}
          timeLabel="Reminder time" frequencyLabel="Reminder frequency" deviceZone={reminderDeviceZone()} disabled={disabled} editableZone />}
      <Text style={typography.caption}>You can change this in Reminders after confirming your actions.</Text>
      {!complete ? <Text style={typography.caption}>{props.kind === 'todo' ? 'Choose a valid date, time and timezone.' :
        'Choose a valid time and timezone, and a day for weekly reminders.'}</Text> : null}
    </> : null}
  </ActionReminderRow>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.surface, borderColor: theme.colors.line, borderWidth: 1, borderRadius: theme.radius.card },
  row: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: theme.spacing.compact, gap: theme.spacing.small },
  label: { ...theme.type.label, color: theme.colors.ink, flex: 1 },
  content: { padding: theme.spacing.compact, gap: theme.spacing.compact },
  toggle: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.small },
});
