import { ActivityIndicator, Text } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { TodoRow } from '@/ui/TodoRow';
import { listPracticeActions, listPracticeAttempts } from './actionsApi';
import { practiceTitle } from './practiceFlowDomain';
import type { PracticeAction, PracticeAttempt } from './practiceTypes';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { useFocusedActionData } from './useFocusedActionData';

function subtitle(action: PracticeAction, latest?: PracticeAttempt): string {
  if (latest?.status === 'draft') return 'Resume practice';
  return action.settings.duration_minutes === null ? 'Log your practice' : `${action.settings.duration_minutes} min practice`;
}

async function loadActions() {
  const actions = await listPracticeActions();
  return Promise.all(actions.filter(action => action.state === 'active').map(async action => {
    const attempts: PracticeAttempt[] = await listPracticeAttempts(action.id, { reuseRecent: true }).catch(() => []);
    return { action, latest: attempts.find(item => item.status === 'draft') ??
      attempts.find(item => item.status === 'confirmed') };
  }));
}

export function useTodayPracticeActions(refreshKey: number) {
  return useFocusedActionData(loadActions, refreshKey);
}

export function TodayPracticeActions({ result }: { result: ReturnType<typeof useTodayPracticeActions> }) {
  const { openPracticeCheckIn } = useMoodiPanel();
  const { data: items = [], loading, error, retry } = result;
  const message = error instanceof Error ? error.message : error ? 'Could not load your practices.' : null;

  function open(action: PracticeAction) {
    openPracticeCheckIn(action.id);
  }

  return <>
    {loading ? <ActivityIndicator accessibilityLabel="Loading practice actions" /> : null}
    {message ? <Card><Text accessibilityRole="alert" style={typography.error}>{message}</Text>
      <Button label="Retry practices" secondary onPress={retry} /></Card> : null}
    {items.map(({ action, latest }) => <TodoRow key={action.id} kind="practice"
      title={practiceTitle(action.settings)} subtitle={subtitle(action, latest)}
      onPress={() => open(action)} />)}
  </>;
}
