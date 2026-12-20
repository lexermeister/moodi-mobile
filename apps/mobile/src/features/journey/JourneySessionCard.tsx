import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { TimelineMarker } from './TimelineMarker';

type JourneySessionCardProps = {
  variant: 'upcoming' | 'recent' | 'past';
  title: string;
  subtitle?: string;
  action?: string;
  status?: string;
  accessibilityLabel: string;
  disabled?: boolean;
  last?: boolean;
  onPress: () => void;
};

const calendar = { ios: 'calendar', android: 'calendar_today', web: 'calendar_today' } as const;
const document = { ios: 'doc.text', android: 'description', web: 'description' } as const;

export function JourneySessionCard({ variant, title, subtitle, action, status, accessibilityLabel,
  disabled, last, onPress }: JourneySessionCardProps) {
  const upcoming = variant === 'upcoming';
  const recent = variant === 'recent';
  const past = variant === 'past';

  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.session, pressed && styles.pressed]}>
    <TimelineMarker first={upcoming} last={last} past={past}>
      <View style={[styles.icon, upcoming && styles.upcomingIcon, recent && styles.recentIcon]}>
        <SymbolView name={upcoming ? calendar : document} size={past ? 20 : 23}
          tintColor={upcoming ? theme.colors.accent : recent ? '#287453' : theme.colors.muted} />
      </View>
    </TimelineMarker>
    <View style={[styles.card, upcoming && styles.upcomingCard]}>
      <View style={styles.copy}>
        <Text style={[typography.card, !past && styles.emphasis]}>{title}</Text>
        {subtitle ? <Text style={typography.secondary}>{subtitle}</Text> : null}
        {action ? <Text style={styles.action}>{action}</Text> : null}
        {status ? <Text style={styles.status}>{status}</Text> : null}
      </View>
      {disabled ? null : <Text aria-hidden style={[styles.arrow, upcoming && styles.upcomingArrow]}>›</Text>}
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  session: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact },
  pressed: { opacity: 0.65 },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F0EFF4',
    alignItems: 'center', justifyContent: 'center' },
  upcomingIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.colors.lavender },
  recentIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.colors.successSurface },
  card: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small,
    marginVertical: theme.spacing.small, paddingHorizontal: theme.spacing.medium, paddingVertical: 12,
    borderRadius: theme.radius.card, borderWidth: 1, borderColor: theme.colors.line, backgroundColor: theme.colors.surface },
  upcomingCard: { marginTop: 0, borderColor: theme.colors.lavender, backgroundColor: theme.colors.soft },
  copy: { flex: 1, minWidth: 0, gap: theme.spacing.tiny },
  emphasis: { fontWeight: '700' },
  action: { ...theme.type.label, marginTop: theme.spacing.tiny, color: theme.colors.accent },
  status: { ...theme.type.caption, fontWeight: '600', alignSelf: 'flex-start', color: theme.colors.accent,
    backgroundColor: theme.colors.soft, borderRadius: theme.radius.small, overflow: 'hidden',
    paddingHorizontal: theme.spacing.small, paddingVertical: theme.spacing.tiny, marginTop: theme.spacing.tiny },
  arrow: { fontSize: 22, lineHeight: 26, color: theme.colors.muted },
  upcomingArrow: { color: theme.colors.accent },
});
