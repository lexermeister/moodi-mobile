import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { loadMoodEntries } from '../actions/loadMoodEntries';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { recentMoodDays } from './recentMood';

export function RecentMoodChart({ refreshKey }: { refreshKey: number }) {
  const { data: entries, loading, error, retry } = useFocusedActionData(loadMoodEntries, refreshKey);
  const days = recentMoodDays(entries ?? []);
  const hasMoods = days.some(day => day.value !== null);
  return <View style={styles.card}>
    <Text style={styles.title}>Recent mood</Text>
    <Text style={styles.caption}>Last 7 days</Text>
    {loading ? <ActivityIndicator accessibilityLabel="Loading recent moods" color={theme.colors.accent} /> : null}
    {error ? <View>
      <Text style={styles.message}>Couldn’t load recent moods.</Text>
      <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable>
    </View> : null}
    {entries && !hasMoods ? <Text style={styles.message}>No moods recorded in the last 7 days.</Text> : null}
    {entries && hasMoods ? <>
      <View style={styles.chart}>
        <View accessible={false} style={styles.axis}><Text style={styles.tick}>10</Text><Text style={styles.tick}>5</Text><Text style={styles.tick}>0</Text></View>
        <View style={styles.plot}>
          <View pointerEvents="none" style={styles.grid}><View style={styles.line} /><View style={styles.line} /><View style={styles.line} /></View>
          <View style={styles.columns}>{days.map(day => <View key={day.key} style={styles.column} accessible
            accessibilityLabel={`${day.date.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}: ${day.value === null ? 'No mood recorded' : `${day.value} out of 10`}`}>
            <View style={styles.slot}>{day.value !== null ? <>
              <Text style={styles.value}>{day.value}</Text>
              <View style={[styles.bar, { height: day.value * 8.4, minHeight: 3 }]} />
            </> : null}</View>
            <Text style={[styles.day, day.value !== null && styles.rated]}>{day.date.toLocaleDateString('en', { weekday: 'narrow' })}</Text>
          </View>)}</View>
        </View>
      </View>
      <Text style={styles.message}>Latest saved mood each day. Blank days have no rating.</Text>
    </> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.line, borderRadius: theme.radius.card, padding: theme.spacing.medium, gap: theme.spacing.tiny },
  title: { color: theme.colors.ink, ...theme.type.section },
  caption: { color: theme.colors.muted, ...theme.type.caption },
  // The plot is 84 high (8.4 per point) with room above it for the value on a 10.
  chart: { flexDirection: 'row', marginTop: 24, gap: 8 },
  axis: { width: 22, height: 84, justifyContent: 'space-between', alignItems: 'flex-end' },
  tick: { ...theme.type.caption, color: theme.colors.muted },
  plot: { flex: 1 },
  grid: { position: 'absolute', left: 0, right: 0, top: 0, height: 84, justifyContent: 'space-between' },
  line: { height: 1, backgroundColor: theme.colors.line },
  columns: { flexDirection: 'row', justifyContent: 'space-around', gap: 8 },
  column: { flex: 1, alignItems: 'center', gap: 5 },
  slot: { height: 84, width: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  value: { ...theme.type.caption, color: theme.colors.ink, fontWeight: '600', fontVariant: ['tabular-nums'] },
  bar: { width: 24, maxWidth: '100%', borderRadius: 7, backgroundColor: '#AD96EA' },
  day: { ...theme.type.caption, color: theme.colors.muted },
  rated: { color: theme.colors.ink },
  message: { color: theme.colors.muted, ...theme.type.caption, marginTop: 4 },
  retry: { minHeight: 44, justifyContent: 'center' },
  retryText: { color: theme.colors.accent, fontWeight: '600' },
});
