import { TodoRow } from '@/ui/TodoRow';
import { ActionLoadState } from './ActionLoadState';
import { listActivityActions, listActivityAttempts } from './actionsApi';
import { activityTitle, agreedRhythm } from './actionPresentation';
import type { ActivityAction, ActivityAttempt } from './activityTypes';
import { scheduleSummary } from './actionSchedule';
import { dayInZone } from './moodSchedule';
import { isAttemptPending } from './pendingAttempts';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { useFocusedActionData } from './useFocusedActionData';

function subtitle(action: ActivityAction, latest?: ActivityAttempt): string | undefined {
  if (latest?.status === 'draft') return action.settings.agreed_activity ? 'Resume activity' : `Resume activity · ${latest.selection.label}`;
  if (action.schedule?.date) return scheduleSummary({ ...action.schedule, alert: 'off' });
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
  return rows.filter(row => row.pending);
}

export function useTodayActivityActions(refreshKey: number | string) {
  return useFocusedActionData(loadActions, refreshKey);
}

export function TodayActivityActions({ result, agent }: { result: ReturnType<typeof useTodayActivityActions>; agent?: boolean }) {
  const { openActivityConversation } = useMoodiPanel();
  const { data: items = [], loading, error, retry } = result;
  const message = error instanceof Error ? error.message : error ? 'Could not load your activities.' : null;

  function open(action: ActivityAction) {
    const zone = action.schedule?.time_zone;
    const day = zone ? { local_date: dayInZone(new Date(), zone).key, time_zone: zone } : undefined;
    openActivityConversation(action.id, day);
  }

  return <>
    <ActionLoadState agent={agent} loading={loading} loadingLabel="Loading activity actions" message={message}
      retryLabel="Retry activities" onRetry={retry} />
    {items.map(({ action, latest }) => <TodoRow key={action.id} agent={agent} kind="activity"
      title={activityTitle(action.settings)} subtitle={subtitle(action, latest)}
      onPress={() => open(action)} />)}
  </>;
}
