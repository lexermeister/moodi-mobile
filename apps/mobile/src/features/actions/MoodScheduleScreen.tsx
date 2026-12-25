import { useRouter } from 'expo-router';
import { Page } from '@/ui/components';
import { SavedActionSchedule } from './SavedActionSchedule';

export function MoodScheduleScreen({ actionId, embedded = false, onSummaryChange }: {
  actionId: string; embedded?: boolean; onSummaryChange?: (summary: string) => void;
}) {
  const router = useRouter();
  const content = <SavedActionSchedule key={actionId} id={actionId} onSummaryChange={onSummaryChange} />;
  if (embedded) return content;
  return <Page title="Record mood" back={{ label: 'Back', onPress: () => router.back() }}>
    {content}
  </Page>;
}
