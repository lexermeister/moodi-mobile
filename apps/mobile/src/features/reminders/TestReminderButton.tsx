import { Pressable, StyleSheet, Text } from 'react-native';
import { theme } from '@/ui/theme';
import { useInAppReminders } from './InAppReminderProvider';

export function TestReminderButton() {
  const { testing, test } = useInAppReminders();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: testing }}
    disabled={testing} onPress={test} style={[styles.button, testing && styles.testing]}>
    <Text style={styles.label}>{testing ? 'Testing…' : 'Test reminder'}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  button: { alignSelf: 'flex-start', borderColor: theme.colors.lavender, borderWidth: 1,
    borderRadius: theme.radius.small, paddingHorizontal: theme.spacing.compact, minHeight: theme.control.target, justifyContent: 'center' },
  testing: { opacity: 0.55 },
  label: { ...theme.type.label, color: theme.colors.accent },
});
