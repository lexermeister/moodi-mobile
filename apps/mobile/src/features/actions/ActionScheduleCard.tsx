import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { fieldStyles } from '@/ui/fields';
import { theme } from '@/ui/theme';
import { SessionDateTimeFields } from '../journey/SessionDateTimeFields';
import { ReminderToggle } from '../reminders/ReminderControls';
import { Choice } from './Choice';
import { MoodTimeField } from './MoodTimeField';
import { RepeatPicker } from './RepeatPicker';
import { chooseDate, chooseRepeat, WEEK } from './repeatSchedule';
import { formatClockTime } from './scheduleFormatting';
import {
  alertLabel, alertOptions, scheduleDateLabel, scheduleProblem,
  type ActionSchedule, type AlertChoice, type ScheduleKind,
} from './actionSchedule';

type Panel = 'date' | 'time' | 'end' | 'alert' | 'zone';

const REQUIRED = 'Required';

export function ActionScheduleCard({ value, kind, timeRequired = false, disabled = false, alertsAvailable = true,
  legacyDetail, demoReminder = false, onChange, footer }: {
  value: ActionSchedule; kind: ScheduleKind; timeRequired?: boolean; disabled?: boolean; alertsAvailable?: boolean;
  legacyDetail?: string;
  /** The demo chose this reminder, not the summary or the person, so the card says so. */
  demoReminder?: boolean; onChange: (value: ActionSchedule) => void; footer?: ReactNode;
}) {
  const [panel, setPanel] = useState<Panel>();
  const issue = scheduleProblem(value, kind);
  const dateRequired = timeRequired || value.repeat !== null;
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
        <Text style={[styles.value, detail === REQUIRED && styles.required]}>{detail}</Text>
        <Text aria-hidden style={styles.chevron}>{open ? '⌄' : '›'}</Text>
      </Pressable>
      {open ? <View style={styles.editor}>{editor}</View> : null}
    </View>;
  }

  function dateEditor(label: string, date: string | null, update: (date: string | null) => void, required = false) {
    return <>
      <SessionDateTimeFields dateOnly dateOptional compactDate dateLabel={label} disabled={disabled}
        schedule={{ date: date ?? '', time: null }} onChange={next => update(next.date || null)} />
      {date && !required ? <Button label={`Clear ${label.toLowerCase()}`} variant="tertiary" disabled={disabled}
        onPress={() => update(null)} /> : null}
    </>;
  }

  function timeEditor(label: string, clock: string | null, update: (clock: string | null) => void, required = false) {
    return <>
      <MoodTimeField label={label} compact optional value={clock ?? ''} disabled={disabled}
        onChange={next => update(next || null)} />
      {clock && !required ? <Button label={`Clear ${label.toLowerCase()}`} variant="tertiary" disabled={disabled}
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
    {row('date', 'Date', value.date ? scheduleDateLabel(value.date) : dateRequired ? REQUIRED : 'Optional',
      dateEditor('Scheduled date', value.date, date => onChange(chooseDate(value, date)), dateRequired))}
    {row('time', 'Time', value.time ? formatClockTime(value.time) : timeRequired ? REQUIRED : 'Optional',
      timeEditor('Scheduled time', value.time, time => change({ time }), timeRequired))}
    {<>
      <View style={[styles.divider, styles.repeat]}>
        <ReminderToggle label="Repeat" value={value.repeat !== null} disabled={disabled}
          onValueChange={repeat => onChange(chooseRepeat(value, repeat ? { days: WEEK } : null))} />
      </View>
      {value.repeat ? <>
        <RepeatPicker value={value} disabled={disabled} onChange={onChange} />
        {row('end', 'End repeat', value.end_date ? scheduleDateLabel(value.end_date) : 'Never',
          dateEditor('End date', value.end_date, end_date => change({ end_date })))}
      </> : null}
    </>}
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
    {demoReminder && value.alert === 'at'
      ? <Text style={[typography.caption, styles.demoNote]}>The demo turned this reminder on. You can change it.</Text> : null}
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

const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.card,
    borderWidth: 1, borderColor: theme.colors.line, overflow: 'hidden' },
  heading: { ...typography.card, paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.small },
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.line },
  row: { minHeight: theme.control.target, paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.small,
    flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small },
  repeat: { paddingHorizontal: theme.spacing.compact },
  demoNote: { paddingHorizontal: theme.spacing.compact, paddingBottom: theme.spacing.small },
  label: { ...theme.type.label, color: theme.colors.ink, flexShrink: 1 },
  value: { ...theme.type.secondary, color: theme.colors.muted, flex: 1, flexShrink: 1, textAlign: 'right' },
  required: { color: theme.colors.accent },
  chevron: { color: theme.colors.accent, fontSize: 18, lineHeight: 20 },
  open: { backgroundColor: theme.colors.background },
  editor: { backgroundColor: theme.colors.background, padding: theme.spacing.compact, gap: theme.spacing.small },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small },
  zone: { color: theme.colors.ink, fontSize: 16 },
  feedback: { borderTopWidth: 1, borderTopColor: theme.colors.line, padding: theme.spacing.compact,
    gap: theme.spacing.small },
});
