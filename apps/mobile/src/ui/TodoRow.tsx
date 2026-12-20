import { MoodiWave } from './MoodiWave';
import { PracticeIcon } from './PracticeIcon';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from './theme';

const icons = {
  session: { name: { ios: 'doc.text', android: 'description', web: 'description' }, color: '#287453', background: theme.colors.successSurface },
  mood: { name: { ios: 'bell', android: 'notifications', web: 'notifications' }, color: theme.colors.practice, background: theme.colors.practiceSurface },
  activity: { name: { ios: 'heart', android: 'favorite', web: 'favorite' }, color: theme.colors.activity, background: theme.colors.activitySurface },
  recording: { name: { ios: 'mic', android: 'mic', web: 'mic' }, color: theme.colors.accent, background: '#EEE8FF' },
  todo: { name: { ios: 'checklist', android: 'checklist', web: 'checklist' }, color: '#5B4C80', background: '#EEE8FF' },
} as const;

type TodoKind = keyof typeof icons | 'practice' | 'moodi';

export function TodoRow({ kind, title, subtitle, onPress }: {
  kind: TodoKind; title: string; subtitle?: string; onPress: () => void;
}) {
  const icon = kind === 'practice' || kind === 'moodi' ? null : icons[kind];
  return <Pressable accessibilityRole="button" accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
    onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
    {kind === 'practice' ? <PracticeIcon /> : <View style={[styles.icon, { backgroundColor: icon?.background ?? icons.recording.background }]}>
      {icon ? <SymbolView name={icon.name} size={22} tintColor={icon.color} /> :
        <MoodiWave color={theme.colors.accent} width={21} />}
    </View>}
    <View style={styles.copy}><Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
    <Text style={styles.arrow}>›</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { minHeight: 64, padding: theme.spacing.compact, borderWidth: 1, borderColor: theme.colors.line, borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surface, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pressed: { opacity: 0.65 },
  icon: { width: 36, height: 36, borderRadius: theme.radius.small, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 2 }, title: { color: theme.colors.ink, ...theme.type.card },
  subtitle: { color: theme.colors.muted, ...theme.type.caption }, arrow: { color: theme.colors.muted, fontSize: 24 },
});
