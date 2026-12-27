import { TodoRow } from '@/ui/TodoRow';
import { ActionLoadState } from './ActionLoadState';
import { listActivityActions, listActivityAttempts } from './actionsApi';
import { activityTitle, agreedRhythm } from './actionPresentation';
import type { ActivityAction, ActivityAttempt } from './activityTypes';
import { plannedNow } from './actionSchedule';
import { todayRead } from './homeRows';
import { isAttemptPending } from './pendingAttempts';
import { useScheduledCheckInOpeners } from './useCheckInOpeners';
import { useFocusedActionData } from './useFocusedActionData';

function subtitle(action: ActivityAction, latest?: ActivityAttempt): string | undefined {
  if (latest?.status === 'draft') return action.settings.agreed_activity ? 'Resume activity' : `Resume activity · ${latest.selection.label}`;
  if (action.schedule?.date) return plannedNow(action.schedule);
  if (action.settings.agreed_activity) return agreedRhythm(action.settings) || undefined;
  const period = action.settings.reference_period ?? action.settings.frequency;
  return period ? `Choose an activity · ${period}` : 'Choose an activity when you’re ready';
}

async function loadActions() {
  const actions = await listActivityActions();
  const rows = await Promise.all(actions.filter(action => action.state === 'active').map(async action => {
    const attempts: ActivityAttempt[] = await listActivityAttempts(action.id, { reuseRecent: true }).catch(() => []);
    return { action, pending: isAttemptPending(action.settings, attempts, undefined, action.schedule), latest: attempts.find(item => item.status === 'draft') };
  }));
  return todayRead(rows.filter(row => row.pending), actions);
}

export function useTodayActivityActions(refreshKey: number | string) {
  return useFocusedActionData(loadActions, refreshKey);
}

export function TodayActivityActions({ result, shown }: { result: ReturnType<typeof useTodayActivityActions>; shown: ReadonlySet<string> }) {
  const { openActivity } = useScheduledCheckInOpeners();
  const { data, loading, error, retry } = result;
  const message = error instanceof Error ? error.message : error ? 'Could not load your activities.' : null;

  return <>
    <ActionLoadState loading={loading} loadingLabel="Loading activity actions" message={message}
      retryLabel="Retry activities" onRetry={retry} />
    {data?.items.filter(({ action }) => shown.has(action.id)).map(({ action, latest }) => <TodoRow key={action.id} kind="activity"
      title={activityTitle(action.settings)} subtitle={subtitle(action, latest)}
      onPress={() => openActivity(action)} />)}
  </>;
}
