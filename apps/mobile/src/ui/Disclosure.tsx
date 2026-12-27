import { useState, type PropsWithChildren, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from './theme';

const { colors, control, radius, spacing, type } = theme;

/** Detail that stays closed until someone asks for it. */
export function Disclosure({ label, accessibilityLabel, summary, children }: PropsWithChildren<{
  label: string; accessibilityLabel?: string; summary?: ReactNode;
}>) {
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ expanded }}
      aria-expanded={expanded} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onPress={() => setExpanded(value => !value)}
      style={({ pressed }) => [styles.toggle, (pressed || focused) && styles.toggleActive]}>
      {summary ? <View style={styles.summary}>{summary}</View> : <Text style={styles.toggleLabel}>{label}</Text>}
      <Text aria-hidden style={styles.toggleSymbol}>{expanded ? '−' : '+'}</Text>
    </Pressable>
    {expanded ? <View style={styles.details}>{children}</View> : null}
  </View>;
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.small,
    minHeight: control.target, alignItems: 'center' },
  summary: { flex: 1, minWidth: 0 },
  toggleActive: { backgroundColor: colors.selected, borderRadius: radius.small },
  toggleLabel: { ...type.label, color: colors.accent, flexShrink: 1 },
  toggleSymbol: { ...type.section, color: colors.accent, minWidth: 28, textAlign: 'center' },
  details: { gap: spacing.tiny },
});
