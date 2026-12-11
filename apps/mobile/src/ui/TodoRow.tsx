import { MoodiWave } from './MoodiWave';
import { PracticeIcon } from './PracticeIcon';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from './theme';

const icons = {
  session: { name: { ios: 'doc.text', android: 'description', web: 'description' }, color: '#287453', background: '#E5F4ED' },
  mood: { name: { ios: 'bell', android: 'notifications', web: 'notifications' }, color: '#2F7382', background: '#E3F4F7' },
  activity: { name: { ios: 'heart', android: 'favorite', web: 'favorite' }, color: '#7B4D73', background: '#F6E9F1' },
  recording: { name: { ios: 'mic', android: 'mic', web: 'mic' }, color: '#6045B7', background: '#EEE8FF' },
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
  row: { minHeight: 56, padding: 8, borderWidth: 1, borderColor: theme.colors.line, borderRadius: 14,
    backgroundColor: theme.colors.surface, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pressed: { opacity: 0.65 },
  icon: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 2 }, title: { color: theme.colors.ink, fontSize: 14, fontWeight: '700' },
  subtitle: { color: theme.colors.muted, fontSize: 12 }, arrow: { color: theme.colors.muted, fontSize: 24 },
});
