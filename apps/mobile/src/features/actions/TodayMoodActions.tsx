import { useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { TodoRow } from '@/ui/TodoRow';
import { listRatingActions, listRatingEntries, setMoodReminders } from './actionsApi';
import type { RatingAction } from './actionTypes';
import { formatClockTime } from './scheduleFormatting';
import { latestMoodDraft } from './moodWizardDomain';
import { hasConfirmedMoodForToday, isMoodActionDue, moodDayKey } from './moodSchedule';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { useFocusedActionData } from './useFocusedActionData';
import { useMoodReminders } from './useMoodReminders';
import { MoodReminderCard } from './MoodReminderCard';
import { formatMoodOpening } from './moodPreparationDomain';
import type { MoodReminder } from './moodReminderDomain';

async function loadActions() {
  const actions = (await listRatingActions(undefined, { reuseRecent: true }))
    .filter(action => action.state === 'active');
  const rows = await Promise.all(actions.filter(action => isMoodActionDue(action)).map(async action => {
    const entries = await listRatingEntries(action.id, { reuseRecent: true });
    return { action, draft: latestMoodDraft(entries, action), completedToday: hasConfirmedMoodForToday(action, entries) };
  }));
  return { actions, items: rows.filter(row => !row.completedToday) };
}

export function useTodayMoodActions(refreshKey: number) {
  return useFocusedActionData(loadActions, refreshKey);
}

export function TodayMoodActions({ result, refreshKey }: {
  result: ReturnType<typeof useTodayMoodActions>;
  refreshKey: number;
}) {
  const router = useRouter();
  const { openMoodCheckIn } = useMoodiPanel();
  const { data, loading, error, retry } = result;
  const [preferenceVersion, setPreferenceVersion] = useState(0);
  const feed = useMoodReminders(refreshKey + preferenceVersion);
  const [updating, setUpdating] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const opening = useRef(false);
  const message = openError ?? (error instanceof Error ? error.message : error ? 'Could not load your actions.' : null);

  async function changePreference(action: RatingAction) {
    setUpdating(action.id);
    setOpenError(null);
    try {
      await setMoodReminders(action.id, !action.reminders_enabled);
      setPreferenceVersion(version => version + 1);
      retry();
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : 'Could not update reminders.');
    } finally {
      setUpdating(null);
    }
  }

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
    {feed?.enabled ? data?.actions.map(action => {
      const { cadence, configuration, end_date, preferred_check_in_time, preferred_time_zone } = action.settings;
      if (!cadence || !preferred_check_in_time || !preferred_time_zone ||
          configuration.input_kind !== 'numeric_0_10' ||
          (end_date && moodDayKey(action) > end_date)) return null;
      const time = formatClockTime(preferred_check_in_time);
      const label = action.reminders_enabled ? `Turn off mood reminders at ${time}` : `Remind me at ${time}`;
      return <View key={action.id} style={styles.preference}>
        {action.reminders_enabled ? <Text style={typography.body}>Mood reminders at {time}</Text> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={updating !== null}
          onPress={() => void changePreference(action)} style={styles.control}>
          <Text style={styles.controlLabel}>{updating === action.id ? 'Updating…' : action.reminders_enabled ? 'Turn off' : label}</Text>
        </Pressable>
      </View>;
    }) : null}
  </>;
}

const styles = StyleSheet.create({
  preference: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: theme.spacing.compact },
  control: { minHeight: theme.control.target, justifyContent: 'center' },
  controlLabel: { ...theme.type.label, color: theme.colors.accent },
});
