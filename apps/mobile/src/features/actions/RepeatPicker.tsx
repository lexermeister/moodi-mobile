import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import type { ActionSchedule } from './actionSchedule';
import { Choice } from './Choice';
import { chooseRepeat, EVERY_DAYS, repeatDays, toggleDay, WEEK, weekdayOf, type Weekday } from './repeatSchedule';

function dayName(day: Weekday) { return day[0].toUpperCase() + day.slice(1); }

export function RepeatPicker({ value, disabled, onChange }: {
  value: ActionSchedule; disabled: boolean; onChange: (value: ActionSchedule) => void;
}) {
  const days = repeatDays(value);
  const every = value.every_days;

  function onDays() {
    if (!every) return;
    onChange(chooseRepeat(value, { days: value.date ? [weekdayOf(value.date)] : WEEK }));
  }

  function step(change: number) {
    if (every) onChange(chooseRepeat(value, { every_days: every + change }));
  }

  return <View style={styles.picker}>
    <View style={styles.modes}>
      <Choice label="On days" selected={!every} disabled={disabled} onPress={onDays} />
      <Choice label="Every few days" selected={Boolean(every)} disabled={disabled}
        onPress={() => { if (!every) onChange(chooseRepeat(value, { every_days: EVERY_DAYS.min })); }} />
    </View>
    {every ? <View style={styles.stepper}>
      <Step label="Fewer days" sign="−" disabled={disabled || every <= EVERY_DAYS.min} onPress={() => step(-1)} />
      <Text accessibilityLiveRegion="polite" style={styles.every}>Every {every} days</Text>
      <Step label="More days" sign="+" disabled={disabled || every >= EVERY_DAYS.max} onPress={() => step(1)} />
    </View> : <View role="group" accessibilityLabel="Repeat on" style={styles.days}>
      {WEEK.map(day => {
        const checked = days.includes(day);
        return <Pressable key={day} accessibilityRole="checkbox" accessibilityLabel={dayName(day)}
          aria-checked={checked} disabled={disabled} onPress={() => onChange(toggleDay(value, day))}
          style={({ pressed }) => [styles.day, (checked || pressed) && styles.selected, disabled && styles.disabled]}>
          <Text style={[styles.label, checked && styles.selectedLabel]}>{day[0].toUpperCase()}</Text>
        </Pressable>;
      })}
    </View>}
  </View>;
}

function Step({ label, sign, disabled, onPress }: { label: string; sign: string; disabled: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.step, pressed && styles.selected, disabled && styles.disabled]}>
    <Text style={styles.sign}>{sign}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  picker: { gap: theme.spacing.small, paddingHorizontal: theme.spacing.compact, paddingBottom: theme.spacing.compact },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small },
  days: { flexDirection: 'row', gap: theme.spacing.tiny },
  day: { flex: 1, minHeight: theme.control.target, alignItems: 'center', justifyContent: 'center',
    borderRadius: theme.radius.small, borderWidth: 1, borderColor: theme.colors.line },
  label: { ...theme.type.label, color: theme.colors.muted },
  selected: { backgroundColor: theme.colors.selected, borderColor: theme.colors.lavender },
  selectedLabel: { color: theme.colors.accent },
  disabled: { opacity: 0.5 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact },
  step: { width: theme.control.target, height: theme.control.target, alignItems: 'center', justifyContent: 'center',
    borderRadius: theme.radius.small, borderWidth: 1, borderColor: theme.colors.line },
  sign: { ...theme.type.section, color: theme.colors.accent },
  every: { ...theme.type.label, color: theme.colors.ink, minWidth: 104, textAlign: 'center' },
});
