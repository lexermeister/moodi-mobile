import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';

type JourneySessionCardProps = {
  variant: 'upcoming' | 'recent' | 'past';
  title: string;
  label: string;
  time?: string;
  status?: string;
  accessibilityLabel: string;
  disabled?: boolean;
  onPress: () => void;
};

const calendar = { ios: 'calendar', android: 'calendar_today', web: 'calendar_today' } as const;
const document = { ios: 'doc.text', android: 'description', web: 'description' } as const;

export function JourneySessionCard({ variant, title, label, time, status, accessibilityLabel,
  disabled, onPress }: JourneySessionCardProps) {
  const upcoming = variant === 'upcoming';
  const recent = variant === 'recent';

  return <View style={styles.session}>
    {upcoming ? <View style={styles.lineCover} /> : null}
    <View style={[styles.dot, upcoming && styles.upcomingDot, recent && styles.activeDot]} />
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.row, upcoming && styles.upcomingRow, pressed && styles.pressed]}>
      <View style={[styles.iconBox, upcoming && styles.upcomingIcon, recent && styles.recentIcon]}>
        <SymbolView name={upcoming ? calendar : document} size={22}
          tintColor={upcoming ? theme.colors.accent : recent ? '#287453' : theme.colors.muted} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.date}>{title}</Text>
        <Text style={styles.subtitle}>
          <Text style={[styles.sessionLabel, upcoming && styles.upcomingLabel]}>{label}</Text>
          {time ? ` · ${time}` : ''}
        </Text>
        {status ? <Text style={styles.status}>{status}</Text> : null}
      </View>
      <Text style={styles.arrow}>›</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  session: { paddingLeft: 12 },
  lineCover: { position: 'absolute', left: -1, top: 0, width: 2, height: '50%', backgroundColor: theme.colors.background },
  dot: { position: 'absolute', left: -6, top: '50%', transform: [{ translateY: -6 }], width: 12,
    height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#ACA0C7', backgroundColor: theme.colors.background },
  upcomingDot: { borderColor: theme.colors.accent },
  activeDot: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accent },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14,
    borderWidth: 1, borderColor: theme.colors.line, backgroundColor: theme.colors.surface, minHeight: 64 },
  upcomingRow: { borderColor: theme.colors.lavender, backgroundColor: theme.colors.soft },
  pressed: { opacity: 0.6 },
  iconBox: { width: 34, height: 36, borderRadius: 10, backgroundColor: '#F0EFF4',
    alignItems: 'center', justifyContent: 'center' },
  upcomingIcon: { backgroundColor: theme.colors.lavender },
  recentIcon: { backgroundColor: '#E5F4ED' },
  copy: { flex: 1, gap: 3 },
  date: { fontSize: 15, fontWeight: '700', color: theme.colors.ink },
  subtitle: { fontSize: 12, lineHeight: 18, color: theme.colors.muted },
  sessionLabel: { fontWeight: '600' },
  upcomingLabel: { color: theme.colors.accent },
  status: { color: theme.colors.accent, fontSize: 13, fontWeight: '600' },
  arrow: { fontSize: 28, color: theme.colors.muted },
});
