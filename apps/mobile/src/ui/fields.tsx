import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { theme } from './theme';

export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return <View style={fieldStyles.row}>
    <Text style={[fieldStyles.label, fieldStyles.rowLabel]}>{label}</Text>
    <View style={fieldStyles.rowValue}>{children}</View>
  </View>;
}

export const fieldStyles = StyleSheet.create({
  control: {
    ...theme.type.body, color: theme.colors.ink, backgroundColor: theme.colors.surface,
    minHeight: theme.control.button, borderWidth: 1, borderColor: theme.colors.line,
    borderRadius: theme.radius.button, paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.small,
  },
  compact: { ...theme.type.secondary, minHeight: theme.control.target },
  dark: { color: theme.colors.panelText, backgroundColor: theme.colors.panelSurface, borderColor: theme.colors.panelLine },
  label: { ...theme.type.label, color: theme.colors.ink },
  row: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    columnGap: theme.spacing.compact, rowGap: theme.spacing.tiny,
  },
  rowLabel: { flexBasis: '40%', flexGrow: 1, flexShrink: 1 },
  rowValue: { flexBasis: '52%', flexGrow: 1, flexShrink: 1, minWidth: 132 },
});
