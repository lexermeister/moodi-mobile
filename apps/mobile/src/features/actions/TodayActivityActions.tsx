import { ActivityIndicator, Text } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { TodoRow } from '@/ui/TodoRow';
import { listActivityActions, listActivityAttempts } from './actionsApi';
import { activityTitle, agreedRhythm } from './actionPresentation';
import type { ActivityAction, ActivityAttempt } from './activityTypes';
import { isAttemptPending } from './pendingAttempts';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { useFocusedActionData } from './useFocusedActionData';

function subtitle(action: ActivityAction, latest?: ActivityAttempt): string | undefined {
  if (latest?.status === 'draft') return action.settings.agreed_activity ? 'Resume activity' : `Resume activity · ${latest.selection.label}`;
  if (action.settings.agreed_activity) return agreedRhythm(action.settings) || undefined;
  const period = action.settings.reference_period ?? action.settings.frequency;
  return period ? `Choose an activity · ${period}` : 'Choose an activity when you’re ready';
}

async function loadActions() {
  const actions = await listActivityActions();
  const rows = await Promise.all(actions.filter(action => action.state === 'active').map(async action => {
    const attempts: ActivityAttempt[] = await listActivityAttempts(action.id, { reuseRecent: true }).catch(() => []);
    return { action, pending: isAttemptPending(action.settings, attempts), latest: attempts.find(item => item.status === 'draft') };
  }));
  return rows.filter(row => row.pending);
}

export function useTodayActivityActions(refreshKey: number) {
  return useFocusedActionData(loadActions, refreshKey);
}

export function TodayActivityActions({ result }: { result: ReturnType<typeof useTodayActivityActions> }) {
  const { openActivityCheckIn } = useMoodiPanel();
  const { data: items = [], loading, error, retry } = result;
  const message = error instanceof Error ? error.message : error ? 'Could not load your activities.' : null;

  function open(action: ActivityAction) {
    openActivityCheckIn(action.id);
  }

  return <>
    {loading ? <ActivityIndicator accessibilityLabel="Loading activity actions" /> : null}
    {message ? <Card><Text accessibilityRole="alert" style={typography.error}>{message}</Text>
      <Button label="Retry activities" secondary onPress={retry} /></Card> : null}
    {items.map(({ action, latest }) => <TodoRow key={action.id} kind="activity"
      title={activityTitle(action.settings)} subtitle={subtitle(action, latest)}
      onPress={() => open(action)} />)}
  </>;
}
