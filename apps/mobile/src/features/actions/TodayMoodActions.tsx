import { useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Text } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { TodoRow } from '@/ui/TodoRow';
import { listRatingEntries } from './actionsApi';
import type { RatingAction } from './actionTypes';
import { latestMoodDraft } from './moodWizardDomain';
import { hasConfirmedMoodForToday, moodDayKey } from './moodSchedule';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { useFocusedActionData } from './useFocusedActionData';
import { useMoodReminders } from './useMoodReminders';
import { MoodReminderCard } from './MoodReminderCard';
import { formatMoodOpening } from './moodPreparationDomain';
import type { MoodReminder } from './moodReminderDomain';
import { loadTodayMoodActions } from './loadTodayMoodActions';

export function useTodayMoodActions(refreshKey: number) {
  return useFocusedActionData(loadTodayMoodActions, refreshKey);
}

export function TodayMoodActions({ result, refreshKey }: {
  result: ReturnType<typeof useTodayMoodActions>;
  refreshKey: number;
}) {
  const router = useRouter();
  const { openMoodCheckIn } = useMoodiPanel();
  const { data, loading, error, retry } = result;
  const feed = useMoodReminders(refreshKey);
  const [openError, setOpenError] = useState<string | null>(null);
  const opening = useRef(false);
  const message = openError ?? (error instanceof Error ? error.message : error ? 'Could not load your actions.' : null);

  async function open(action: RatingAction, reminder?: MoodReminder) {
    if (opening.current) return;
    if (action.settings.configuration.input_kind !== 'numeric_0_10') {
      router.push({ pathname: '/actions/[actionId]', params: { actionId: action.id } }); return;
    }
    opening.current = true;
    setOpenError(null);
    try {
      if (reminder) {
        await openMoodCheckIn({ action, reminder });
        return;
      }
      const entries = await listRatingEntries(action.id);
      if (hasConfirmedMoodForToday(action, entries)) { retry(); return; }
      const draft = latestMoodDraft(entries, action);
      await openMoodCheckIn({ action, draft });
    } catch (cause) { setOpenError(cause instanceof Error ? cause.message : 'Could not open this check-in.'); }
    finally { opening.current = false; }
  }
  return <>
    {loading ? <ActivityIndicator accessibilityLabel="Loading active actions" /> : null}
    {message ? <Card><Text accessibilityRole="alert" style={typography.error}>{message}</Text><Button label="Retry actions" secondary onPress={() => { setOpenError(null); retry(); }} /></Card> : null}
    {data?.items.map(({ action, draft }) => {
      const reminder = action.reminders_enabled ? feed?.reminders.find(item =>
        item.action_id === action.id && item.local_date === moodDayKey(action)) : undefined;
      return reminder
        ? <MoodReminderCard key={action.id} resume={draft?.id === reminder.entry_id}
            text={formatMoodOpening(reminder.text, reminder.time_zone)}
            onOpen={() => void open(action, reminder)} />
        : <TodoRow key={action.id} kind="mood"
            title={draft ? 'Resume today’s check-in' : 'Record mood'}
            subtitle={draft ? draft.values.mood_value !== null ? `Mood saved · ${draft.values.mood_value}/10` : 'Continue your check-in' : 'Check in with your mood'}
            onPress={() => void open(action)} />;
    })}
  </>;
}
