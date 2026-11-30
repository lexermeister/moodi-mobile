import { useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Text } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { TodoRow } from '@/ui/TodoRow';
import { listRatingActions, listRatingEntries } from './actionsApi';
import type { RatingAction } from './actionTypes';
import { formatClockTime } from './scheduleFormatting';
import { latestMoodDraft } from './moodWizardDomain';
import { hasConfirmedMoodForToday, isMoodActionDue } from './moodSchedule';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { useFocusedActionData } from './useFocusedActionData';

async function loadActions() {
  const actions = (await listRatingActions(undefined, { reuseRecent: true }))
    .filter(action => action.state === 'active' && isMoodActionDue(action));
  const rows = await Promise.all(actions.map(async action => {
    const entries = await listRatingEntries(action.id, { reuseRecent: true });
    return { action, draft: latestMoodDraft(entries, action), completedToday: hasConfirmedMoodForToday(action, entries) };
  }));
  return rows.filter(row => !row.completedToday);
}

export function TodayMoodActions({ refreshKey }: { refreshKey: number }) {
  const router = useRouter();
  const { openMoodCheckIn } = useMoodiPanel();
  const { data: items = [], loading, error, retry } = useFocusedActionData(loadActions, refreshKey);
  const [openError, setOpenError] = useState<string | null>(null);
  const opening = useRef(false);
  const message = openError ?? (error instanceof Error ? error.message : error ? 'Could not load your actions.' : null);

  async function open(action: RatingAction) {
    if (opening.current) return;
    if (action.settings.configuration.input_kind !== 'numeric_0_10') {
      router.push({ pathname: '/actions/[actionId]', params: { actionId: action.id } }); return;
    }
    opening.current = true;
    setOpenError(null);
    try {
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
    {items.map(({ action, draft }) => <TodoRow key={action.id} kind="mood"
      title={draft ? 'Resume today’s check-in' : 'Record mood'}
      subtitle={draft ? draft.values.mood_value !== null ? `Mood saved · ${draft.values.mood_value}/10` : 'Continue your check-in'
        : action.settings.preferred_check_in_time ? `Reminder at ${formatClockTime(action.settings.preferred_check_in_time)}` : 'Check in with your mood'}
      onPress={() => void open(action)} />)}
  </>;
}
