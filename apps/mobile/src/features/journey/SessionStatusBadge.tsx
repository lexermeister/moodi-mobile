import { SymbolView } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import type { SessionStage } from './sessionStage';

const tones = {
  neutral: { foreground: theme.colors.muted, background: theme.colors.background,
    icon: { ios: 'doc.text', android: 'description', web: 'description' } },
  active: { foreground: theme.colors.accent, background: theme.colors.soft,
    icon: { ios: 'clock', android: 'schedule', web: 'schedule' } },
  success: { foreground: theme.colors.success, background: theme.colors.successSurface,
    icon: { ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' } },
  error: { foreground: theme.colors.error, background: theme.colors.errorSurface,
    icon: { ios: 'exclamationmark.circle', android: 'error_outline', web: 'error_outline' } },
} as const;

export function SessionStatusBadge({ stage, announce = false }: { stage: SessionStage; announce?: boolean }) {
  const { foreground, background, icon } = tones[stage.tone];
  return <View aria-live={announce ? 'polite' : undefined} accessibilityLiveRegion={announce ? 'polite' : undefined}
    style={[styles.badge, { backgroundColor: background }]}>
    <View aria-hidden><SymbolView name={icon} size={14} tintColor={foreground} /></View>
    <Text style={[styles.label, { color: foreground }]}>{stage.label}</Text>
  </View>;
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center',
    gap: theme.spacing.tiny, paddingHorizontal: theme.spacing.small, paddingVertical: theme.spacing.tiny,
    borderRadius: theme.radius.pill },
  label: { ...theme.type.caption, flexShrink: 1, fontWeight: '600' },
});
