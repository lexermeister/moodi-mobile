import { StyleSheet, Text, View } from 'react-native';
import { Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';

export function IosPushSettings() {
  return <Card>
    <Text accessibilityRole="header" style={typography.card}>Notification privacy</Text>
    <View style={styles.setting}>
      <Text style={styles.label}>Show reminder details</Text>
      <Text style={styles.status}>Off by default</Text>
    </View>
    <Text style={typography.secondary}>
      Change lock-screen details in the iOS app. In-app reminders can include context.
    </Text>
  </Card>;
}

const styles = StyleSheet.create({
  setting: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between',
    columnGap: theme.spacing.small, rowGap: theme.spacing.tiny },
  label: { ...theme.type.label, color: theme.colors.ink },
  status: { ...theme.type.caption, color: theme.colors.accent, fontWeight: '600' },
});
