import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from 'react-native';
import { Page, typography } from '@/ui/components';
import { RatingHistoryScreen } from '@/features/actions/RatingHistoryScreen';

export default function ActionHistoryRoute() {
  const router = useRouter();
  const { actionId } = useLocalSearchParams<{ actionId: string }>();

  return (
    <Page back={{ label: '‹ Check-in', accessibilityLabel: 'Back to check-in', onPress: () => router.back() }}>
      {typeof actionId === 'string' ? (
        <RatingHistoryScreen actionId={actionId} />
      ) : (
        <Text style={typography.error}>Rating history could not be opened.</Text>
      )}
    </Page>
  );
}
