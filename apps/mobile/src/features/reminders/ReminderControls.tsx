import type { ComponentProps } from 'react';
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
      accessibilityLabel={accessibilityLabel} hitSlop={8} style={reminderStyles.switch}
      thumbColor={theme.colors.surface} trackColor={{ false: theme.colors.muted, true: theme.colors.accent }} />
  </View>;
}

export const reminderStyles = StyleSheet.create({
  editor: { gap: theme.spacing.small },
  label: { flex: 1, minWidth: 0, gap: theme.spacing.tiny },
  controlLabel: { ...theme.type.label, color: theme.colors.ink },
  // React Native pins the iOS switch to the top of its row unless told otherwise.
  switch: { alignSelf: 'center' },
  toggleRow: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact },
});
