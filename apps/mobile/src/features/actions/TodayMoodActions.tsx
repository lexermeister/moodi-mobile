import { TodoRow } from '@/ui/TodoRow';
import { ActionLoadState } from './ActionLoadState';
import { useFocusedActionData } from './useFocusedActionData';
import { MoodReminderCard } from './MoodReminderCard';
import { formatMoodOpening } from './moodPreparationDomain';
import { loadTodayMoodActions } from './loadTodayMoodActions';
import { useMoodCheckInOpener } from './useCheckInOpeners';

export function useTodayMoodActions(refreshKey: number | string) {
  return useFocusedActionData(loadTodayMoodActions, refreshKey);
}

export function TodayMoodActions({ result, shown, refreshKey }: {
  result: ReturnType<typeof useTodayMoodActions>;
  shown: ReadonlySet<string>;
  refreshKey: number;
}) {
  const { data, loading, error, retry } = result;
  const checkIn = useMoodCheckInOpener(result, refreshKey);
  const message = checkIn.error ?? (error instanceof Error ? error.message : error ? 'Could not load your actions.' : null);

  return <>
    <ActionLoadState loading={loading} loadingLabel="Loading active actions" message={message}
      retryLabel="Retry actions" onRetry={() => { checkIn.clearError(); retry(); }} />
    {data?.items.filter(({ action }) => shown.has(action.id)).map(({ action, draft }) => {
      const reminder = checkIn.reminderFor(action);
      return reminder
        ? <MoodReminderCard key={action.id} resume={draft?.id === reminder.entry_id}
            text={formatMoodOpening(reminder.text, reminder.time_zone)}
            onOpen={() => void checkIn.open(action)} />
        : <TodoRow key={action.id} kind="mood"
            title={draft ? 'Resume today’s check-in' : 'Record mood'}
            subtitle={draft ? draft.values.mood_value !== null ? `Mood saved · ${draft.values.mood_value}/10` : 'Continue your check-in' : 'Check in with your mood'}
            onPress={() => void checkIn.open(action)} />;
    })}
  </>;
}
