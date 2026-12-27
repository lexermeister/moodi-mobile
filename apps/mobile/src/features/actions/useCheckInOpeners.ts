import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useMoodiPanel, type InChat } from '../shell/MoodiPanel';
import type { ActionSchedule } from './actionSchedule';
import { listRatingEntries } from './actionsApi';
import type { RatingAction } from './actionTypes';
import type { ActivityAction } from './activityTypes';
import { dayInZone, hasConfirmedMoodForToday, moodDayKey } from './moodSchedule';
import { latestMoodDraft } from './moodWizardDomain';
import type { PracticeAction } from './practiceTypes';
import type { useTodayMoodActions } from './TodayMoodActions';
import { useMoodReminders } from './useMoodReminders';
import { appNow } from '../demo/appClock';

/** Today's rows, Moodi's suggestions and the tools menu all open a mood check-in here. The last two pass `inChat`. */
export function useMoodCheckInOpener(result: Pick<ReturnType<typeof useTodayMoodActions>, 'retry'>, refreshKey: number) {
  const router = useRouter();
  const { openMoodCheckIn, setOpen } = useMoodiPanel();
  const feed = useMoodReminders(refreshKey);
  const [error, setError] = useState<string | null>(null);
  const opening = useRef(false);

  function reminderFor(action: RatingAction) {
    return action.reminders_enabled ? feed?.reminders.find(item =>
      item.action_id === action.id && item.local_date === moodDayKey(action)) : undefined;
  }

  async function open(action: RatingAction, stillCurrent = () => true, inChat?: InChat) {
    if (opening.current || !stillCurrent()) return;
    if (action.settings.configuration.input_kind !== 'numeric_0_10') {
      setOpen(false);
      router.push({ pathname: '/actions/[actionId]', params: { actionId: action.id } }); return;
    }
    opening.current = true;
    setError(null);
    try {
      const reminder = reminderFor(action);
      if (reminder) {
        await openMoodCheckIn({ action, reminder }, inChat);
        return;
      }
      const entries = await listRatingEntries(action.id);
      if (!stillCurrent()) return;
      if (hasConfirmedMoodForToday(action, entries)) { result.retry(); return; }
      const draft = latestMoodDraft(entries, action);
      await openMoodCheckIn({ action, draft }, inChat);
    } catch (cause) {
      if (stillCurrent()) setError(cause instanceof Error ? cause.message : 'Could not open this check-in.');
    }
    finally { opening.current = false; }
  }
  return { open, reminderFor, error, clearError: () => setError(null) };
}

export function scheduledDay(schedule: ActionSchedule | null | undefined) {
  const zone = schedule?.time_zone;
  return zone ? { local_date: dayInZone(appNow(), zone).key, time_zone: zone } : undefined;
}

export function useScheduledCheckInOpeners() {
  const { openActivityCheckIn, openActivityConversation, openPracticeCheckIn } = useMoodiPanel();
  const recording = useSharedRecordingLibrary().hasActiveSession;
  return {
    /** Pass the words someone tapped to show them in the chat as their own. */
    openActivity(action: ActivityAction, words?: string) {
      const day = scheduledDay(action.schedule);
      // Recording controls take the chat's place, so use the guided check-in then.
      if (recording) openActivityCheckIn(action.id, day);
      else openActivityConversation(action.id, day, words);
    },
    openPractice: (action: PracticeAction, inChat?: InChat) =>
      openPracticeCheckIn(action.id, undefined, scheduledDay(action.schedule), inChat),
  };
}
