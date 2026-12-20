import { StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { Button, typography } from '@/ui/components';

export function MoodReminderCard({ text, onOpen, resume = false }: {
  text: string;
  onOpen: () => void;
  resume?: boolean;
}) {
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={typography.card}>Record mood</Text>
      <Text style={typography.body}>{text}</Text>
      <Button label={resume ? 'Resume check-in' : 'Open check-in'} onPress={onOpen} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.soft, borderColor: theme.colors.line, borderWidth: 1,
    borderRadius: theme.radius.card, padding: theme.spacing.medium, gap: theme.spacing.compact },
});
