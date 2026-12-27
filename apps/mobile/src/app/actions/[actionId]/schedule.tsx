import { useLocalSearchParams } from 'expo-router';
import { ActionScheduleScreen } from '@/features/actions/ActionScheduleScreen';
import { Page, typography } from '@/ui/components';
import { Text } from 'react-native';

export default function ScheduleRoute() {
  const { actionId } = useLocalSearchParams<{ actionId: string }>();
  return typeof actionId === 'string' ? <ActionScheduleScreen actionId={actionId} /> :
    <Page><Text style={typography.error}>This schedule could not be opened.</Text></Page>;
}
