import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from 'react-native';
import { Page, typography } from '@/ui/components';
import { RatingTodayScreen } from '@/features/actions/RatingTodayScreen';

export default function ActionTodayRoute() {
  const router = useRouter();
  const { actionId, entryId } = useLocalSearchParams<{
    actionId: string;
    entryId?: string;
  }>();

  return (
    <Page title={entryId ? undefined : 'Today'}
      back={{ label: '‹ Back', accessibilityLabel: 'Back', onPress: () => router.back() }}>
      {typeof actionId === 'string' ? (
        <RatingTodayScreen
          actionId={actionId}
          entryId={typeof entryId === 'string' ? entryId : undefined}
        />
      ) : (
        <Text style={typography.error}>This rating check-in could not be opened.</Text>
      )}
    </Page>
  );
}
