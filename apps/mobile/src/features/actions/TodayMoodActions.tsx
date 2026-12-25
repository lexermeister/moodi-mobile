import { useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { TodoRow } from '@/ui/TodoRow';
import { ActionLoadState } from './ActionLoadState';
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

export function useTodayMoodActions(refreshKey: number | string) {
  return useFocusedActionData(loadTodayMoodActions, refreshKey);
}

export function TodayMoodActions({ result, refreshKey, agent }: {
  result: ReturnType<typeof useTodayMoodActions>;
  refreshKey: number;
  agent?: boolean;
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
    <ActionLoadState agent={agent} loading={loading} loadingLabel="Loading active actions" message={message}
      retryLabel="Retry actions" onRetry={() => { setOpenError(null); retry(); }} />
    {data?.items.map(({ action, draft }) => {
      const reminder = action.reminders_enabled ? feed?.reminders.find(item =>
        item.action_id === action.id && item.local_date === moodDayKey(action)) : undefined;
      return reminder && !agent
        ? <MoodReminderCard key={action.id} resume={draft?.id === reminder.entry_id}
            text={formatMoodOpening(reminder.text, reminder.time_zone)}
            onOpen={() => void open(action, reminder)} />
        : <TodoRow key={action.id} agent={agent} kind="mood"
            title={draft ? 'Resume today’s check-in' : 'Record mood'}
            subtitle={draft ? draft.values.mood_value !== null ? `Mood saved · ${draft.values.mood_value}/10` : 'Continue your check-in' : 'Check in with your mood'}
            onPress={() => void open(action, reminder)} />;
    })}
  </>;
}
