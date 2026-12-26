import { Pressable, StyleSheet, Text } from 'react-native';
import { theme } from '@/ui/theme';

export function Choice({ label, selected, disabled, onPress }: {
  label: string; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [styles.choice, (pressed || selected) && styles.selected,
      disabled && styles.disabled]}>
    <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  choice: { justifyContent: 'center', minHeight: theme.control.target, paddingHorizontal: theme.spacing.compact,
    borderRadius: theme.radius.small, borderWidth: 1, borderColor: theme.colors.line, maxWidth: '100%' },
  label: { ...theme.type.label, color: theme.colors.ink, flexShrink: 1 },
  selected: { backgroundColor: theme.colors.selected, borderColor: theme.colors.lavender },
  selectedLabel: { color: theme.colors.accent },
  disabled: { opacity: 0.5 },
});
