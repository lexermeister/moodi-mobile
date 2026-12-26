import { ActivityIndicator, Text } from 'react-native';
import { Button, Card, typography } from '@/ui/components';

/** Loading and retry for one kind of action, so the other kinds stay usable. */
export function ActionLoadState({ loading, loadingLabel, message, retryLabel, onRetry }: {
  loading: boolean; loadingLabel: string; message: string | null;
  retryLabel: string; onRetry: () => void;
}) {
  return <>
    {loading ? <ActivityIndicator accessibilityLabel={loadingLabel} /> : null}
    {message ? <Card>
      <Text accessibilityRole="alert" style={typography.error}>{message}</Text>
      <Button secondary label={retryLabel} onPress={onRetry} />
    </Card> : null}
  </>;
}
