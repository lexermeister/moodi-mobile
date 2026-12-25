import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { fieldStyles } from '@/ui/fields';
import { theme } from '@/ui/theme';
import { SessionDateTimeFields } from '../journey/SessionDateTimeFields';
import { ReminderToggle } from '../reminders/ReminderControls';
import { MoodTimeField } from './MoodTimeField';
import { formatClockTime } from './scheduleFormatting';
import {
  alertLabel, alertOptions, frequencyLabels, scheduleDateLabel, scheduleProblem,
  type ActionSchedule, type AlertChoice, type ScheduleKind,
} from './actionSchedule';

type Panel = 'date' | 'time' | 'frequency' | 'end' | 'alert' | 'zone';

export function ActionScheduleCard({ value, kind, disabled = false, alertsAvailable = true, legacyDetail,
  onChange, footer }: {
  value: ActionSchedule; kind: ScheduleKind; disabled?: boolean; alertsAvailable?: boolean;
  legacyDetail?: string; onChange: (value: ActionSchedule) => void; footer?: ReactNode;
}) {
  const [panel, setPanel] = useState<Panel>();
  const issue = scheduleProblem(value, kind);
  const dateOnlyAlert = value.alert !== 'off' && value.alert !== 'custom' && value.alert !== 'legacy' && !value.time;
  const custom = value.custom ?? { date: '', time: '', time_zone: value.time_zone.trim() };

  function change(changes: Partial<ActionSchedule>) { onChange({ ...value, ...changes }); }

  function row(id: Panel, title: string, detail: string, editor: ReactNode) {
    const open = panel === id;
    return <View style={styles.divider}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityValue={{ text: detail }}
        accessibilityState={{ expanded: open }} disabled={disabled}
        onPress={() => setPanel(open ? undefined : id)}
        style={({ pressed }) => [styles.row, (pressed || open) && styles.open]}>
        <Text style={styles.label}>{title}</Text>
        <Text style={styles.value}>{detail}</Text>
        <Text aria-hidden style={styles.chevron}>{open ? '⌄' : '›'}</Text>
      </Pressable>
      {open ? <View style={styles.editor}>{editor}</View> : null}
    </View>;
  }

  function dateEditor(label: string, date: string | null, update: (date: string | null) => void) {
    return <>
      <SessionDateTimeFields dateOnly dateOptional compactDate dateLabel={label} disabled={disabled}
        schedule={{ date: date ?? '', time: null }} onChange={next => update(next.date || null)} />
      {date ? <Button label={`Clear ${label.toLowerCase()}`} variant="tertiary" disabled={disabled}
        onPress={() => update(null)} /> : null}
    </>;
  }

  function timeEditor(label: string, clock: string | null, update: (clock: string | null) => void) {
    return <>
      <MoodTimeField label={label} compact optional value={clock ?? ''} disabled={disabled}
        onChange={next => update(next || null)} />
      {clock ? <Button label={`Clear ${label.toLowerCase()}`} variant="tertiary" disabled={disabled}
        onPress={() => update(null)} /> : null}
    </>;
  }

  function selectAlert(alert: AlertChoice) {
    change({ alert, ...(alert === 'custom' && !value.custom ? { custom } : {}) });
    if (alert !== 'custom' && (alert === 'off' || value.time)) setPanel(undefined);
  }

  const alertDetail = value.alert === 'custom' && custom.date && custom.time
    ? `${scheduleDateLabel(custom.date)} · ${formatClockTime(custom.time)}`
    : dateOnlyAlert && value.date_only_time
      ? `${alertLabel(value.alert, value)} · ${formatClockTime(value.date_only_time)}`
      : alertLabel(value.alert, value);

  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>Schedule</Text>
    {row('date', 'Date', value.date ? scheduleDateLabel(value.date) : 'Optional',
      dateEditor('Scheduled date', value.date, date => change({ date })))}
    {row('time', 'Time', value.time ? formatClockTime(value.time) : 'Optional',
      timeEditor('Scheduled time', value.time, time => change({ time })))}
    {kind !== 'todo' ? <>
      <View style={[styles.divider, styles.repeat]}>
        <ReminderToggle label="Repeat" value={value.repeat !== null} disabled={disabled}
          onValueChange={repeat => change({ repeat: repeat ? 'daily' : null, end_date: null })} />
      </View>
      {value.repeat ? <>
        {row('frequency', 'Frequency', frequencyLabels[value.repeat], <View style={styles.choices}>
          {(Object.keys(frequencyLabels) as (keyof typeof frequencyLabels)[]).map(frequency =>
            <Choice key={frequency} label={frequencyLabels[frequency]} selected={value.repeat === frequency}
              disabled={disabled} onPress={() => { change({ repeat: frequency }); setPanel(undefined); }} />)}
        </View>)}
        {row('end', 'End repeat', value.end_date ? scheduleDateLabel(value.end_date) : 'Never',
          dateEditor('End date', value.end_date, end_date => change({ end_date })))}
      </> : null}
    </> : null}
    {row('alert', 'Remind me', alertDetail, <>
      <View style={styles.choices}>
        {alertOptions(kind, value, Boolean(legacyDetail)).map(alert => <Choice key={alert}
          label={alertLabel(alert, value)} selected={value.alert === alert}
          disabled={disabled || (!alertsAvailable && alert !== 'off' && alert !== value.alert)}
          onPress={() => selectAlert(alert)} />)}
      </View>
      {!alertsAvailable ? <Text style={typography.caption}>Reminders are currently unavailable.</Text> : null}
      {value.alert === 'legacy' && legacyDetail ? <Text style={typography.caption}>{legacyDetail}</Text> : null}
      {dateOnlyAlert ? <>
        <Text style={styles.label}>Reminder time for date-only actions</Text>
        {timeEditor('Date-only reminder time', value.date_only_time,
          date_only_time => change({ date_only_time }))}
      </> : null}
      {value.alert === 'custom' ? <>
        {dateEditor('Custom reminder date', custom.date, date => change({ custom: { ...custom, date: date ?? '' } }))}
        {timeEditor('Custom reminder time', custom.time, time => change({ custom: { ...custom, time: time ?? '' } }))}
        <Text style={typography.caption}>{custom.time_zone}</Text>
      </> : null}
    </>)}
    {row('zone', 'Advanced', panel === 'zone' ? '' : 'Timezone', <>
      <Text style={styles.label}>Timezone</Text>
      <TextInput accessibilityLabel="Timezone" value={value.time_zone} editable={!disabled}
        autoCapitalize="none" autoCorrect={false} spellCheck={false} maxLength={120}
        onChangeText={time_zone => change({ time_zone })} style={[fieldStyles.control, styles.zone]} />
    </>)}
    {issue ? <Text accessibilityRole="alert" style={[typography.error, styles.feedback]}>{issue}</Text> : null}
    {footer ? <View style={styles.feedback}>{footer}</View> : null}
  </View>;
}

function Choice({ label, selected, disabled, onPress }: {
  label: string; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [styles.choice, (pressed || selected) && styles.selected,
      disabled && styles.disabled]}>
    <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.card,
    borderWidth: 1, borderColor: theme.colors.line, overflow: 'hidden' },
  heading: { ...typography.card, paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.small },
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.line },
  row: { minHeight: theme.control.target, paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.small,
    flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small },
  repeat: { paddingHorizontal: theme.spacing.compact },
  label: { ...theme.type.label, color: theme.colors.ink, flexShrink: 1 },
  value: { ...theme.type.secondary, color: theme.colors.muted, flex: 1, flexShrink: 1, textAlign: 'right' },
  chevron: { color: theme.colors.accent, fontSize: 18, lineHeight: 20 },
  open: { backgroundColor: theme.colors.background },
  editor: { backgroundColor: theme.colors.background, padding: theme.spacing.compact, gap: theme.spacing.small },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small },
  choice: { justifyContent: 'center', minHeight: theme.control.target, paddingHorizontal: theme.spacing.compact,
    borderRadius: theme.radius.small, borderWidth: 1, borderColor: theme.colors.line, maxWidth: '100%' },
  selected: { backgroundColor: theme.colors.selected, borderColor: theme.colors.lavender },
  selectedLabel: { color: theme.colors.accent },
  disabled: { opacity: 0.5 },
  zone: { color: theme.colors.ink, fontSize: 16 },
  feedback: { borderTopWidth: 1, borderTopColor: theme.colors.line, padding: theme.spacing.compact,
    gap: theme.spacing.small },
});
