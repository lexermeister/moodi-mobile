import { useMemo } from 'react';
import { ActivityIndicator, Text } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { TodoRow } from '@/ui/TodoRow';
import { listActivityActions, listActivityAttempts } from './actionsApi';
import { outcomeLabels } from './activityFlowDomain';
import type { ActivityAction, ActivityAttempt } from './activityTypes';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { useFocusedActionData } from './useFocusedActionData';
import { visibleActivityRows } from './todayActivityRows';

function subtitle(action: ActivityAction, latest?: ActivityAttempt): string {
  if (latest?.status === 'draft') return `Resume activity · ${latest.selection.label}`;
  if (latest?.outcome) return `Last check-in · ${outcomeLabels[latest.outcome]}`;
  const activity = action.settings.agreed_activity;
  if (activity) return activity;
  const period = action.settings.reference_period ?? action.settings.frequency;
  return period ? `Choose an activity · ${period}` : 'Choose an activity when you’re ready';
}

async function loadActions() {
  const actions = await listActivityActions();
  return Promise.all(actions.filter(action => action.state === 'active').map(async action => {
    const attempts = await listActivityAttempts(action.id, { reuseRecent: true });
    return { action, attempts };
  }));
}

export function useTodayActivityActions(refreshKey: number, day: string) {
  const result = useFocusedActionData(loadActions, refreshKey);
  const rows = result.data;
  const data = useMemo(() => rows && visibleActivityRows(rows, day), [rows, day]);
  return { ...result, data };
}

export function TodayActivityActions({ result }: { result: ReturnType<typeof useTodayActivityActions> }) {
  const { openActivityConversation } = useMoodiPanel();
  const { data: items = [], loading, error, retry } = result;
  const message = error instanceof Error ? error.message : error ? 'Could not load your activities.' : null;

  function open(action: ActivityAction) {
    openActivityConversation(action.id);
  }

  return <>
    {loading ? <ActivityIndicator accessibilityLabel="Loading activity actions" /> : null}
    {message ? <Card><Text accessibilityRole="alert" style={typography.error}>{message}</Text>
      <Button label="Retry activities" secondary onPress={retry} /></Card> : null}
    {items.map(({ action, latest }) => <TodoRow key={action.id} kind="activity"
      title="Do an enjoyable or meaningful activity" subtitle={subtitle(action, latest)}
      onPress={() => open(action)} />)}
  </>;
}
