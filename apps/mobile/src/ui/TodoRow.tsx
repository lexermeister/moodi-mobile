import { ActionIcon, type ActionKind } from './ActionIcon';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from './theme';

const icons = {
  session: { name: { ios: 'doc.text', android: 'description', web: 'description' }, color: '#287453', background: theme.colors.successSurface },
  recording: { name: { ios: 'mic', android: 'mic', web: 'mic' }, color: theme.colors.accent, background: theme.colors.selected },
} as const;

type TodoKind = keyof typeof icons | ActionKind | 'moodi';

/** `when` is one quiet word for a row that is not simply due today, such as Tomorrow or Overdue. */
export function TodoRow({ kind, title, subtitle, when, onPress }: {
  kind: TodoKind; title: string; subtitle?: string; when?: string; onPress: () => void;
}) {
  const icon = kind === 'session' || kind === 'recording' ? icons[kind] : null;
  return <Pressable accessibilityRole="button" accessibilityLabel={[title, when, subtitle].filter(Boolean).join('. ')}
    onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
    {icon ? <View aria-hidden style={[styles.icon, { backgroundColor: icon.background }]}>
      <SymbolView name={icon.name} size={22} tintColor={icon.color} />
    </View> : <ActionIcon kind={kind === 'moodi' ? 'mood' : kind as ActionKind} />}
    <View style={styles.copy}><Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
    {when ? <Text style={styles.subtitle}>{when}</Text> : null}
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
