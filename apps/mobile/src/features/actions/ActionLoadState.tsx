import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';

/** Loading and retry for one kind of action, so the other kinds stay usable. */
export function ActionLoadState({ loading, loadingLabel, message, retryLabel, onRetry, agent = false }: {
  loading: boolean; loadingLabel: string; message: string | null;
  retryLabel: string; onRetry: () => void; agent?: boolean;
}) {
  const failure = message ? <>
    <Text accessibilityRole="alert" style={agent ? styles.agentError : typography.error}>{message}</Text>
    <Button agent={agent} secondary label={retryLabel} onPress={onRetry} />
  </> : null;
  return <>
    {loading ? <ActivityIndicator accessibilityLabel={loadingLabel} color={agent ? theme.colors.panelAccent : undefined} /> : null}
    {failure ? agent ? <View style={styles.agent}>{failure}</View> : <Card>{failure}</Card> : null}
  </>;
}

const styles = StyleSheet.create({
  agent: { gap: theme.spacing.small },
  agentError: { ...typography.error, color: theme.colors.panelError },
});
