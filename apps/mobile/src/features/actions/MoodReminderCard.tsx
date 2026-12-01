import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/components';

export function MoodReminderCard({ text, onOpen, resume = false }: {
  text: string;
  onOpen: () => void;
  resume?: boolean;
}) {
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>Record mood</Text>
      <Text style={styles.message}>{text}</Text>
      <Button label={resume ? 'Resume check-in' : 'Open check-in'} onPress={onOpen} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#F3ECFC', borderColor: '#E4D8F1', borderWidth: 1, borderRadius: 20, padding: 16, gap: 10 },
  title: { color: '#282233', fontSize: 17, fontWeight: '700' },
  message: { color: '#51445F', fontSize: 16, lineHeight: 23 },
});
