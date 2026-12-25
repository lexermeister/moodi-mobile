import { ActionIcon, type ActionKind } from './ActionIcon';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from './theme';

const icons = {
  session: { name: { ios: 'doc.text', android: 'description', web: 'description' }, color: '#287453', background: theme.colors.successSurface },
  recording: { name: { ios: 'mic', android: 'mic', web: 'mic' }, color: theme.colors.accent, background: theme.colors.selected },
} as const;

type TodoKind = keyof typeof icons | ActionKind | 'moodi';

export function TodoRow({ kind, title, subtitle, onPress, agent = false }: {
  kind: TodoKind; title: string; subtitle?: string; onPress: () => void; agent?: boolean;
}) {
  const icon = kind === 'session' || kind === 'recording' ? icons[kind] : null;
  return <Pressable accessibilityRole="button" accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
    onPress={onPress} style={({ pressed }) => [styles.row, agent && styles.agentRow, pressed && styles.pressed]}>
    {icon ? <View aria-hidden style={[styles.icon, { backgroundColor: icon.background }]}>
      <SymbolView name={icon.name} size={22} tintColor={icon.color} />
    </View> : <ActionIcon agent={agent} kind={kind === 'moodi' ? 'mood' : kind as ActionKind} />}
    <View style={styles.copy}><Text style={[styles.title, agent && styles.agentTitle]}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, agent && styles.agentMuted]}>{subtitle}</Text> : null}
    </View>
    <Text style={[styles.arrow, agent && styles.agentMuted]}>›</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { minHeight: 64, padding: theme.spacing.compact, borderWidth: 1, borderColor: theme.colors.line, borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surface, flexDirection: 'row', alignItems: 'center', gap: 10 },
  agentRow: { backgroundColor: theme.colors.panelSurface, borderColor: theme.colors.panelLine },
  agentTitle: { color: theme.colors.panelText }, agentMuted: { color: theme.colors.panelMuted },
  pressed: { opacity: 0.65 },
  icon: { width: 36, height: 36, borderRadius: theme.radius.small, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 2 }, title: { color: theme.colors.ink, ...theme.type.card },
  subtitle: { color: theme.colors.muted, ...theme.type.caption }, arrow: { color: theme.colors.muted, fontSize: 24 },
});
