import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { ReminderToggle } from '../reminders/ReminderControls';
import { Choice } from './Choice';
import { SchedulePickerRow } from './SchedulePickerRow';
import { RepeatPicker } from './RepeatPicker';
import { chooseDate, chooseRepeat, WEEK } from './repeatSchedule';
import { foreignScheduleZoneLabel, formatClockTime } from './scheduleFormatting';
import {
  alertLabel, alertOptions, scheduleProblem,
  type ActionSchedule, type AlertChoice, type ScheduleKind,
} from './actionSchedule';
import { scheduleDateLabel } from './compactSchedule';

type Panel = 'alert';

const REQUIRED = 'Required';

export function ActionScheduleCard({ value, kind, timeRequired = false, disabled = false, alertsAvailable = true,
  legacyDetail, dateLabel = 'Date', onChange, footer }: {
  value: ActionSchedule; kind: ScheduleKind; timeRequired?: boolean; disabled?: boolean; alertsAvailable?: boolean;
  legacyDetail?: string; dateLabel?: string;
  onChange: (value: ActionSchedule) => void; footer?: ReactNode;
}) {
  const [panel, setPanel] = useState<Panel>();
  const issue = scheduleProblem(value, kind);
  const dateRequired = timeRequired || value.repeat !== null;
  const dateOnlyAlert = value.alert !== 'off' && value.alert !== 'custom' && value.alert !== 'legacy' && !value.time;
  const custom = value.custom ?? { date: '', time: '', time_zone: value.time_zone.trim() };
  const scheduleZone = foreignScheduleZoneLabel(value.time_zone);
  const customZone = foreignScheduleZoneLabel(custom.time_zone);
  const withZone = (text: string, zone: string | null) => [text, zone].filter(Boolean).join(' · ');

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

  function picker(kind: 'date' | 'time', title: string, label: string, selected: string | null, detail: string,
    update: (selected: string | null) => void, required = false) {
    return <View style={styles.divider}><SchedulePickerRow kind={kind} title={title} inputLabel={label}
      value={selected} detail={detail} disabled={disabled} required={required} onChange={update} /></View>;
  }

  function selectAlert(alert: AlertChoice) {
    change({ alert, ...(alert === 'custom' && !value.custom ? { custom } : {}) });
    if (alert !== 'custom' && (alert === 'off' || value.time)) setPanel(undefined);
  }

  const alertDetail = value.alert === 'custom' && custom.date && custom.time
    ? withZone(`${scheduleDateLabel(custom.date)} · ${formatClockTime(custom.time)}`, customZone)
    : dateOnlyAlert && value.date_only_time
      ? `${alertLabel(value.alert, value)} · ${formatClockTime(value.date_only_time)}`
      : alertLabel(value.alert, value);

  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>Schedule</Text>
    {picker('date', dateLabel, 'Scheduled date', value.date,
      value.date ? withZone(scheduleDateLabel(value.date), !value.time ? scheduleZone : null) : dateRequired ? REQUIRED : 'Optional',
      date => onChange(chooseDate(value, date)), dateRequired)}
    {picker('time', 'Time', 'Scheduled time', value.time,
      value.time ? withZone(formatClockTime(value.time), scheduleZone) : timeRequired ? REQUIRED : 'Optional',
      time => change({ time }), timeRequired)}
    {<>
      <View style={[styles.divider, styles.repeat]}>
        <ReminderToggle label="Repeat" value={value.repeat !== null} disabled={disabled}
          onValueChange={repeat => onChange(chooseRepeat(value, repeat ? { days: WEEK } : null))} />
      </View>
      {value.repeat ? <>
        <RepeatPicker value={value} disabled={disabled} onChange={onChange} />
        {picker('date', 'End repeat', 'End date', value.end_date, value.end_date ? scheduleDateLabel(value.end_date) : 'Never',
          end_date => change({ end_date }))}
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
        {picker('time', 'Reminder time', 'Date-only reminder time', value.date_only_time,
          value.date_only_time ? formatClockTime(value.date_only_time) : REQUIRED, date_only_time => change({ date_only_time }), true)}
      </> : null}
      {value.alert === 'custom' ? <>
        {picker('date', 'Date', 'Custom reminder date', custom.date || null,
          custom.date ? scheduleDateLabel(custom.date) : REQUIRED,
          date => change({ custom: { ...custom, date: date ?? '' } }), true)}
        {picker('time', 'Time', 'Custom reminder time', custom.time || null,
          custom.time ? withZone(formatClockTime(custom.time), customZone) : REQUIRED,
          time => change({ custom: { ...custom, time: time ?? '' } }), true)}
      </> : null}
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
  label: { ...theme.type.label, color: theme.colors.ink, flexShrink: 1 },
  value: { ...theme.type.secondary, color: theme.colors.muted, flex: 1, flexShrink: 1, textAlign: 'right' },
  required: { color: theme.colors.accent },
  chevron: { color: theme.colors.accent, fontSize: 18, lineHeight: 20 },
  open: { backgroundColor: theme.colors.background },
  editor: { backgroundColor: theme.colors.background, padding: theme.spacing.compact, gap: theme.spacing.small },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small },
  feedback: { borderTopWidth: 1, borderTopColor: theme.colors.line, padding: theme.spacing.compact,
    gap: theme.spacing.small },
});
