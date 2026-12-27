import { useState, type PropsWithChildren, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from './theme';

const { colors, control, radius, spacing, type } = theme;

/** Detail that stays closed until someone asks for it. */
export function Disclosure({ label, accessibilityLabel, accessibilityHint, summary, compact, children }: PropsWithChildren<{
  label: string; accessibilityLabel?: string; accessibilityHint?: string; summary?: ReactNode; compact?: boolean;
}>) {
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} accessibilityState={{ expanded }}
      aria-expanded={expanded} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onPress={() => setExpanded(value => !value)}
      style={({ pressed }) => [styles.toggle, compact && styles.compactToggle, (pressed || focused) && styles.toggleActive]}>
      {summary ? <View style={styles.summary}>{summary}</View> : <Text style={styles.toggleLabel}>{label}</Text>}
      <Text aria-hidden style={[styles.toggleSymbol, compact && styles.compactSymbol]}>{expanded ? '−' : '+'}</Text>
    </Pressable>
    {expanded ? <View style={styles.details}>{children}</View> : null}
  </View>;
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.small,
    minHeight: control.target, alignItems: 'center' },
  compactToggle: { gap: spacing.tiny },
  compactSymbol: { minWidth: 18 },
  summary: { flex: 1, minWidth: 0 },
  toggleActive: { backgroundColor: colors.selected, borderRadius: radius.small },
  toggleLabel: { ...type.label, color: colors.accent, flexShrink: 1 },
  toggleSymbol: { ...type.section, color: colors.accent, minWidth: 28, textAlign: 'center' },
  details: { gap: spacing.tiny },
});
