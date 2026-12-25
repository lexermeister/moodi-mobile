import type { ComponentProps, ReactNode } from 'react';
import { Platform, StyleSheet, Switch, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { typography } from '@/ui/components';

export function ReminderToggle({ label, detail, accessibilityLabel = label, ...props }: ComponentProps<typeof Switch> & {
  label: string; detail?: string;
}) {
  return <View style={reminderStyles.toggleRow}>
    <View style={reminderStyles.label}>
      <Text style={reminderStyles.controlLabel}>{label}</Text>
      {detail ? <Text style={typography.caption}>{detail}</Text> : null}
    </View>
    <Switch {...props} {...Platform.select({ web: { activeThumbColor: theme.colors.surface } })}
      accessibilityLabel={accessibilityLabel} hitSlop={8}
      thumbColor={theme.colors.surface} trackColor={{ false: theme.colors.muted, true: theme.colors.accent }} />
  </View>;
}

export function ReminderField({ label, children }: { label: string; children: ReactNode }) {
  return <View style={reminderStyles.field}>
    <Text style={[reminderStyles.controlLabel, reminderStyles.fieldLabel]}>{label}</Text>
    <View style={reminderStyles.inputValue}>{children}</View>
  </View>;
}

export const reminderStyles = StyleSheet.create({
  editor: { gap: theme.spacing.small },
  label: { flex: 1, minWidth: 0, gap: theme.spacing.tiny },
  controlLabel: { ...theme.type.label, color: theme.colors.ink },
  toggleRow: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact },
  field: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
    columnGap: theme.spacing.compact, rowGap: theme.spacing.tiny, justifyContent: 'space-between' },
  fieldLabel: { flexBasis: '40%', flexGrow: 1, flexShrink: 1 },
  inputValue: { flexGrow: 1, flexShrink: 1, flexBasis: '52%', minWidth: 132 },
  input: { ...theme.type.secondary, minHeight: theme.control.target, borderWidth: 1, borderColor: theme.colors.line,
    backgroundColor: theme.colors.surface, borderRadius: theme.radius.button,
    paddingHorizontal: theme.spacing.compact, color: theme.colors.ink },
});
