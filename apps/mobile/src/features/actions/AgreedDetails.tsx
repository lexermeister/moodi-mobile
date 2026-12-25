import { StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import type { AgreedDetail } from './actionPresentation';

/** Label and value rows for what was agreed. Used by every action review and by the agent's check-ins. */
export function AgreedDetails({ details, dark = false }: { details: readonly AgreedDetail[]; dark?: boolean }) {
  if (!details.length) return null;
  return <View>
    {details.map(([label, value]) => <View key={label} style={[styles.row, dark && styles.darkRow]}>
      <Text style={[styles.label, dark && styles.darkLabel]}>{label}</Text>
      <Text style={[styles.value, dark && styles.darkValue]}>{value}</Text>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: theme.spacing.compact, paddingVertical: theme.spacing.small,
    borderTopWidth: 1, borderTopColor: theme.colors.line },
  darkRow: { borderTopColor: theme.colors.panelLine },
  label: { ...theme.type.secondary, flex: 2, color: theme.colors.muted },
  darkLabel: { color: theme.colors.panelMuted },
  value: { ...theme.type.secondary, flex: 3, fontWeight: '600', textAlign: 'right', color: theme.colors.ink },
  darkValue: { color: theme.colors.panelText },
});
