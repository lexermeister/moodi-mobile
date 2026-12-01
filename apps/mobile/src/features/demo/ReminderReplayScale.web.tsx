import { StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { SCORE_MAX, SCORE_MIN } from '../actions/ratingDomain';
import type { ReminderReplayScaleProps } from './ReminderReplayScale';

const midpoint = (SCORE_MIN + SCORE_MAX) / 2;

export function ReminderReplayScale({ value, onChange }: ReminderReplayScaleProps) {
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.label}>Mood</Text>
        <Text style={styles.score}>{value === null ? 'Not rated' : `${value} / ${SCORE_MAX}`}</Text>
      </View>
      <input
        aria-label="Mood"
        aria-description={`${SCORE_MIN} is very low. ${SCORE_MAX} is very good.`}
        aria-valuetext={value === null ? 'Not rated' : `${value} out of ${SCORE_MAX}`}
        type="range"
        min={SCORE_MIN}
        max={SCORE_MAX}
        value={value ?? midpoint}
        onChange={event => onChange(event.currentTarget.valueAsNumber)}
        onPointerUp={event => {
          if (value === null) onChange(event.currentTarget.valueAsNumber);
        }}
        onKeyDown={event => {
          if (value === null && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            onChange(midpoint);
          }
        }}
        style={{ accentColor: theme.colors.accent, margin: 0, minHeight: 44, width: '100%' }}
      />
      <View style={styles.row} aria-hidden>
        <Text style={styles.anchor}>{SCORE_MIN} · Very low</Text>
        <Text style={styles.anchor}>{SCORE_MAX} · Very good</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.soft, borderRadius: 14, padding: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 16, fontWeight: '700', color: theme.colors.ink },
  score: { fontSize: 15, fontWeight: '700', color: theme.colors.accent },
  anchor: { fontSize: 13, color: theme.colors.muted },
});
