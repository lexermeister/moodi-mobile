import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import { MoodiWave } from './MoodiWave';
import { theme } from './theme';

const { colors } = theme;
const symbols = {
  activity: { name: { ios: 'heart', android: 'favorite', web: 'favorite' }, color: colors.activity, background: colors.activitySurface },
  practice: { name: { ios: 'wind', android: 'air', web: 'air' }, color: colors.practice, background: colors.practiceSurface },
  todo: { name: { ios: 'checklist', android: 'checklist', web: 'checklist' }, color: colors.accent, background: colors.selected },
  note: { name: { ios: 'note.text', android: 'sticky_note_2', web: 'sticky_note_2' }, color: colors.accent, background: colors.selected },
} as const;

export type ActionKind = Exclude<keyof typeof symbols, 'note'> | 'mood';

/** The one icon for each kind of action, and for a note. `round` sits on the Journey rail, `agent` on a dark sheet. */
export function ActionIcon({ kind, round = false, agent = false }: { kind: ActionKind | 'note'; round?: boolean; agent?: boolean }) {
  const symbol = kind === 'mood' ? null : symbols[kind];
  const color = agent ? colors.panelAccent : symbol?.color ?? colors.accent;
  const backgroundColor = agent ? colors.panelSelected : symbol?.background ?? colors.selected;
  return <View aria-hidden style={[styles.icon, round && styles.round, { backgroundColor }]}>
    {symbol ? <SymbolView name={symbol.name} size={round ? 18 : 22} tintColor={color} /> :
      <MoodiWave color={color} width={round ? 18 : 21} />}
  </View>;
}

const styles = StyleSheet.create({
  icon: { width: 36, height: 36, borderRadius: theme.radius.small, alignItems: 'center', justifyContent: 'center' },
  round: { width: 30, height: 30, borderRadius: 15 },
});
